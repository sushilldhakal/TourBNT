//! A seller's own tours: lists, and adding, changing and deleting a tour.

use std::collections::HashMap;

use axum::{
    Router,
    http::StatusCode,
    routing::{get, patch, post},
};
use serde_json::{Value, json};
use sqlx::PgConnection;

use crate::{
    app::{App, AppState},
    auth::User,
    db,
    http::{Page, Reply, Req, contains, created, failed, no_content, ok},
    json::{is_truthy, str},
    reply::{ApiError, FieldError},
    storage, suppliers,
    tour_form::{self, TourForm},
    tours,
};

const LINKS: &str = "tour_itinerary_partners";
const RETRIEVED: &str = "Tours retrieved successfully";
const SELLERS: [&str; 2] = ["admin", "seller"];

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", post(add))
        .route("/me", get(mine))
        .route("/titles", post(titles))
        .route("/user/{user_id}/titles", get(titles_of))
        .route("/{tour_id}", patch(edit).delete(remove))
}

/// `PATCH /api/v2/tours/{id}` does the same as version 1.
pub fn version_2() -> Router<AppState> {
    Router::new().route("/{tour_id}", patch(edit))
}

async fn mine(user: User, req: Req) -> Reply {
    if req.query.text("page").is_some() && req.query.integer("page").is_none_or(|page| page < 1) {
        return Err(refused("Page must be a positive integer", "page"));
    }
    let all = req.query.text("limit") == Some("all");
    if !all
        && req.query.text("limit").is_some()
        && !req
            .query
            .integer("limit")
            .is_some_and(|limit| (1..=100).contains(&limit))
    {
        return Err(refused(
            "Limit must be between 1 and 100, or \"all\"",
            "limit",
        ));
    }
    let page = Page {
        page: req.query.integer("page").unwrap_or(1),
        limit: if all {
            100
        } else {
            req.query.integer("limit").unwrap_or(10)
        },
    };
    let q = req.query.text("q").map(str::trim).unwrap_or_default();
    let (sellers, like) = ((!user.is_admin()).then_some(&user.id), contains(q));
    let wanted = "where ($1::text is null or t.id in (select tour_id from tour_authors where user_id = $1)) \
        and (t.title ilike $2 or t.code ilike $2)";
    let rows = format!(
        "select t.id, t.title, t.cover_image, coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'name', u.name, 'email', u.email, 'roles', u.role)) \
           from tour_authors ta join users u on u.id = ta.user_id where ta.tour_id = t.id), '[]') as author, \
         t.price, t.tour_status, t.code, t.created_at, t.updated_at from tours t {wanted} order by t.created_at desc limit $3 offset $4"
    );
    let rows = sqlx::query(sqlx::AssertSqlSafe(rows))
        .bind(sellers)
        .bind(&like);
    let total = sqlx::query(sqlx::AssertSqlSafe(format!(
        "select count(*) from tours t {wanted}"
    )));
    let (items, total) = tokio::try_join!(
        db::all(&req.app.db, rows.bind(page.limit).bind(page.offset())),
        db::count(&req.app.db, total.bind(sellers).bind(&like)),
    )?;
    page.reply(&items, total, RETRIEVED)
}

fn refused(message: &'static str, field: &'static str) -> ApiError {
    ApiError::Validation {
        message,
        errors: vec![FieldError { field, message }],
    }
}

async fn titles(user: User, req: Req) -> Reply {
    let ids = req.field("ids").as_array().filter(|ids| ids.len() <= 500);
    let ids: Option<Vec<&str>> = ids.and_then(|ids| ids.iter().map(Value::as_str).collect());
    let ids = ids.ok_or_else(|| {
        failed(
            StatusCode::BAD_REQUEST,
            "ids must be a list of up to 500 tour ids",
        )
    })?;
    let query = sqlx::query(
        "select id, title from tours where id = any($1) and ($2 or tour_status = 'Published' \
         or id in (select tour_id from tour_authors where user_id = $3))",
    );
    let query = query.bind(ids).bind(user.is_admin()).bind(&user.id);
    ok(db::all(&req.app.db, query).await?, RETRIEVED)
}

async fn titles_of(user: User, req: Req) -> Reply {
    let id = req.param("user_id");
    if !user.is_admin() && user.id != id {
        return Err(failed(
            StatusCode::FORBIDDEN,
            "Access denied: Cannot access other user's tours",
        ));
    }
    let query = sqlx::query(
        "select id, title, code from tours where id in (select tour_id from tour_authors where user_id = $1) order by created_at desc",
    );
    ok(db::all(&req.app.db, query.bind(id)).await?, RETRIEVED)
}

async fn add(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let (title, description) = (req.field("title"), req.field("description"));
    let mut errors = Vec::new();
    let mut refuse = |field, message| errors.push(FieldError { field, message });
    if !is_truthy(title) || !is_truthy(description) {
        refuse("title", "Title and description are required");
    }
    let short = |value: &Value, least| {
        value
            .as_str()
            .is_some_and(|text| !text.is_empty() && text.encode_utf16().count() < least)
    };
    if short(title, 3) {
        refuse("title", "Title must be at least 3 characters long");
    }
    if short(description, 10) {
        refuse(
            "description",
            "Description must be at least 10 characters long",
        );
    }
    if !errors.is_empty() {
        return Err(ApiError::Validation {
            message: "Validation failed",
            errors,
        });
    }
    let app = &req.app;
    let TourForm {
        mut columns,
        categories,
    } = tour_form::read(&req.body, false)?;
    if !columns.get("code").is_some_and(is_truthy) {
        columns.insert("code".into(), new_code(app).await?.into());
    }
    let mut tx = app.db.begin().await?;
    let tour = db::insert(&mut *tx, "tours", &Value::Object(columns)).await?;
    let id = str(&tour["id"]);
    save_categories(&mut tx, id, categories).await?;
    sqlx::query("insert into tour_authors (tour_id, user_id) values ($1, $2)")
        .bind(id)
        .bind(&user.id)
        .execute(&mut *tx)
        .await?;
    if req.sent("itinerary").is_some() {
        save_links(&mut tx, id, &tour["itinerary"]).await?;
    }
    tx.commit().await?;
    suppliers::reconcile(app, &tour).await;
    let id = id.to_owned();
    app.invalidate_tours(&[id], Some(vec![user.id])).await;
    created(
        with_relations(app, tour).await?,
        "Tour created successfully",
    )
}

async fn edit(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let (app, id) = (&req.app, req.param("tour_id"));
    check_owner(app, &user, id).await?;
    let form = tour_form::read(&req.body, true)?;
    ok(save(app, id, form).await?, "Tour updated successfully")
}

/// Changes only the itinerary, for one of `user`'s tours.
pub async fn set_itinerary(
    app: &App,
    user: &User,
    id: &str,
    itinerary: Value,
) -> Result<(), ApiError> {
    check_owner(app, user, id).await?;
    let form = TourForm {
        columns: [("itinerary".to_owned(), itinerary)].into_iter().collect(),
        categories: None,
    };
    save(app, id, form).await.map(drop)
}

async fn save(app: &App, id: &str, form: TourForm) -> Result<Value, ApiError> {
    let TourForm {
        columns,
        categories,
    } = form;
    let missing = || ApiError::NotFound("Tour not found or unauthorized");
    let mut tx = app.db.begin().await?;
    if let Some(itinerary) = columns.get("itinerary") {
        save_links(&mut tx, id, itinerary).await?;
    }
    let tour = db::update(&mut *tx, "tours", id, &Value::Object(columns)).await?;
    let tour = tour.ok_or_else(missing)?;
    save_categories(&mut tx, id, categories).await?;
    tx.commit().await?;
    suppliers::reconcile(app, &tour).await;
    app.invalidate_tours(&[id.to_owned()], None).await;
    with_relations(app, tour).await
}

async fn remove(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let (app, id) = (&req.app, req.param("tour_id"));
    check_owner(app, &user, id).await?;
    let authors: Vec<String> =
        sqlx::query_scalar("select user_id from tour_authors where tour_id = $1")
            .bind(id)
            .fetch_all(&app.db)
            .await?;
    sqlx::query("delete from tours where id = $1")
        .bind(id)
        .execute(&app.db)
        .await?;
    app.invalidate_tours(&[id.to_owned()], Some(authors)).await;
    no_content()
}

async fn check_owner(app: &App, user: &User, tour: &str) -> Result<(), ApiError> {
    let exists: bool = sqlx::query_scalar(
        "select exists (select 1 from tours where id = $1 and ($2 or id in (select tour_id from tour_authors where user_id = $3)))",
    )
    .bind(tour)
    .bind(user.is_admin())
    .bind(&user.id)
    .fetch_one(&app.db)
    .await?;
    if exists {
        return Ok(());
    }
    Err(ApiError::NotFound("Tour not found or unauthorized"))
}

/// A tour code nobody has yet: 8 letters and digits.
async fn new_code(app: &App) -> Result<String, ApiError> {
    const LETTERS: &[u8; 36] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    loop {
        let code: String = storage::random::<8>()
            .iter()
            .map(|byte| char::from(LETTERS[usize::from(*byte) % LETTERS.len()]))
            .collect();
        let taken: bool = sqlx::query_scalar("select exists (select 1 from tours where code = $1)")
            .bind(&code)
            .fetch_one(&app.db)
            .await?;
        if !taken {
            return Ok(code);
        }
    }
}

/// The tour with its authors and categories.
async fn with_relations(app: &App, mut tour: Value) -> Result<Value, ApiError> {
    let id = str(&tour["id"]).to_owned();
    let relations = tours::relations(&app.db, std::slice::from_ref(&id)).await?;
    let relations = relations.into_values().next().unwrap_or_default();
    if let (Some(tour), Value::Object(relations)) = (tour.as_object_mut(), json!(relations)) {
        tour.extend(relations);
    }
    Ok(tour)
}

async fn save_categories(
    conn: &mut PgConnection,
    tour: &str,
    categories: Option<Vec<String>>,
) -> Result<(), ApiError> {
    let Some(categories) = categories else {
        return Ok(());
    };
    sqlx::query("delete from tour_categories where tour_id = $1")
        .bind(tour)
        .execute(&mut *conn)
        .await?;
    sqlx::query(
        "insert into tour_categories (tour_id, category_id) select distinct $1, unnest($2::text[])",
    )
    .bind(tour)
    .bind(categories)
    .execute(conn)
    .await?;
    Ok(())
}

/// Makes the tour's supplier slots match its itinerary. A slot that stays keeps its row, because
/// requests, answers and applications hang on it.
async fn save_links(
    conn: &mut PgConnection,
    tour: &str,
    itinerary: &Value,
) -> Result<(), ApiError> {
    let mut rows: Vec<Value> = Vec::new();
    for day in itinerary.as_array().into_iter().flatten() {
        for (index, partner) in day["partners"].as_array().into_iter().flatten().enumerate() {
            rows.push(json!({
                "tourId": tour, "dayId": day["id"], "role": partner["role"], "businessPartnerId": partner["businessPartnerId"],
                "name": partner["name"], "notes": partner["notes"], "sortOrder": index, "unitsRequested": partner["unitsRequested"],
                "unitType": partner["unitType"], "unitTypeId": partner["unitTypeId"], "openForAll": partner["openForAll"] == true,
            }));
        }
    }
    let ids = |field: &str| -> Vec<String> {
        rows.iter()
            .filter_map(|row| Some(row[field].as_str()?.to_owned()))
            .collect()
    };
    let partners: Vec<(String, String, bool)> = sqlx::query_as(
        "select id, type::text, approval_status = 'approved' from business_partners where id = any($1)",
    )
    .bind(ids("businessPartnerId"))
    .fetch_all(&mut *conn)
    .await?;
    for row in &rows {
        let Some(id) = row["businessPartnerId"].as_str() else {
            continue;
        };
        let (day, role) = (str(&row["dayId"]), str(&row["role"]));
        let partner = partners
            .iter()
            .find(|(known, _, approved)| known == id && *approved);
        let Some((_, kind, _)) = partner else {
            return Err(ApiError::bad(format!(
                "Itinerary partner \"{}\" references an unapproved or unknown business (day {day}, role {role})",
                str(&row["name"])
            )));
        };
        if !suppliers::fits(role, kind) {
            return Err(ApiError::bad(format!(
                "Business type \"{kind}\" is not valid for itinerary role \"{role}\" (day {day})"
            )));
        }
    }
    let units: HashMap<String, String> = sqlx::query_as(
        "select id, business_partner_id from business_partner_unit_types where id = any($1)",
    )
    .bind(ids("unitTypeId"))
    .fetch_all(&mut *conn)
    .await?
    .into_iter()
    .collect();
    for row in &mut rows {
        let owner = units.get(str(&row["unitTypeId"])).map(String::as_str);
        if owner.is_none() || owner != row["businessPartnerId"].as_str() {
            row["unitTypeId"] = Value::Null;
        }
    }

    let query = sqlx::query("select * from tour_itinerary_partners where tour_id = $1");
    let mut existing = db::all(&mut *conn, query.bind(tour)).await?;
    let mut new = Vec::new();
    for row in rows {
        // A listed business is known by its id (it may have changed its name since); one typed in only by its name.
        let same = |old: &Value| {
            let either = ["dayId", "role", "openForAll"]
                .iter()
                .all(|field| old[field] == row[field]);
            either
                && (row["openForAll"] == true
                    || (old["businessPartnerId"] == row["businessPartnerId"]
                        && (!row["businessPartnerId"].is_null() || old["name"] == row["name"])))
        };
        let Some(at) = existing.iter().position(same) else {
            new.push(row);
            continue;
        };
        let old = existing.remove(at);
        let changed = row
            .as_object()
            .into_iter()
            .flatten()
            .any(|(field, value)| old[field] != *value);
        if changed {
            db::update(&mut *conn, LINKS, str(&old["id"]), &row).await?;
        }
    }
    let gone: Vec<&str> = existing.iter().map(|link| str(&link["id"])).collect();
    sqlx::query("delete from tour_itinerary_partners where id = any($1)")
        .bind(gone)
        .execute(&mut *conn)
        .await?;
    db::insert_all(conn, LINKS, &new).await?;
    Ok(())
}
