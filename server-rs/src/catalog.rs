//! The shared categories and destinations sellers pick from: `/global/categories` and `/global/destinations`.
//! Sellers suggest entries, admins approve them, and each seller keeps a list of their own.

use std::collections::{HashMap, HashSet};

use axum::{
    Router,
    extract::Request,
    http::StatusCode,
    middleware::{self, Next},
    response::Response,
    routing::{get, patch, post, put},
};
use serde_json::{Map, Value, json};
use sqlx::AssertSqlSafe;

use crate::{
    app::{App, AppState},
    auth::User,
    db,
    http::{self, Page, Reply, Req, refuse},
    json::is_truthy,
    notify,
    reply::{self, ApiError},
};

#[derive(Debug, PartialEq)]
struct Kind {
    /// `category`, which is also the key of the seller's list in `users.seller_info`.
    one: &'static str,
    many: &'static str,
    title: &'static str,
    titles: &'static str,
    table: &'static str,
    id_key: &'static str,
    name_key: &'static str,
    preferences: &'static str,
    id_column: &'static str,
    settings: &'static str,
    /// What an entry needs before visitors and other sellers see it.
    live: &'static str,
    search: &'static str,
}

static CATEGORY: Kind = Kind {
    one: "category",
    many: "categories",
    title: "Category",
    titles: "Categories",
    table: "global_categories",
    id_key: "categoryId",
    name_key: "categoryName",
    preferences: "seller_category_preferences",
    id_column: "category_id",
    settings: "category_settings",
    live: "g.is_approved and g.approval_status = 'approved'",
    search: "g.name ilike $1",
};
static DESTINATION: Kind = Kind {
    one: "destination",
    many: "destinations",
    title: "Destination",
    titles: "Destinations",
    table: "global_destinations",
    id_key: "destinationId",
    name_key: "destinationName",
    preferences: "seller_destination_preferences",
    id_column: "destination_id",
    settings: "destination_settings",
    live: "g.is_approved and g.approval_status = 'approved' and g.is_active",
    search: "(g.name ilike $1 or g.city ilike $1 or g.country ilike $1)",
};

type Of = axum::Extension<&'static Kind>;

pub fn routes() -> Router<AppState> {
    let categories = common(&CATEGORY).route("/type/{type}", get(by_type)).route(
        "/{id}",
        get(signed_in_detail)
            .put(edit_category)
            .patch(edit_category)
            .delete(admin_remove),
    );
    let destinations = common(&DESTINATION)
        .route("/country/{country}", get(by_country))
        .route("/{id}", patch(edit_destination).delete(admin_remove))
        .route("/admin/fix-deleted-approved", post(fix_deleted));
    Router::new()
        .nest("/categories", tagged(&CATEGORY, categories))
        .nest("/destinations", tagged(&DESTINATION, destinations))
}

fn tagged(kind: &'static Kind, router: Router<AppState>) -> Router<AppState> {
    router.route_layer(middleware::from_fn(move |request, next| {
        remember(kind, request, next)
    }))
}

async fn remember(kind: &'static Kind, mut request: Request, next: Next) -> Response {
    request.extensions_mut().insert(kind);
    next.run(request).await
}

fn common(kind: &Kind) -> Router<AppState> {
    Router::new()
        .route("/", get(approved).post(submit_as_staff))
        .route("/approved", get(approved))
        .route("/public/{id}", get(detail))
        .route("/available", get(available))
        .route("/bulk-add", post(bulk_add))
        .route(&format!("/user-{}", kind.many), get(own_list))
        .route("/seller/visible", get(visible))
        .route("/seller/search", get(search))
        .route("/seller/enabled", get(enabled))
        .route("/seller/favorites", get(favorites))
        .route("/submit", post(submit))
        .route("/preferences", put(set_preferences))
        .route("/{id}/favorite", put(toggle_favorite))
        .route("/{id}/toggle-active", patch(toggle_active))
        .route("/{id}/add-to-list", post(add_to_list))
        .route("/{id}/remove-from-list", post(remove_from_list))
        .route("/admin/pending", get(pending))
        .route("/admin/all", get(admin_all))
        .route("/admin/change-requests", get(change_requests))
        .route(
            "/admin/change-requests/{id}/approve",
            put(no_change_request),
        )
        .route("/admin/change-requests/{id}/reject", put(no_change_request))
        .route("/admin/{id}/approve", put(approve))
        .route("/admin/{id}/reject", put(reject))
        .route("/admin/{id}/usage", get(usage))
        .route("/admin/{id}", axum::routing::delete(remove))
}

fn answer(body: &Value) -> Reply {
    Ok(reply::value(StatusCode::OK, body))
}

fn missing(kind: &Kind) -> ApiError {
    refuse(StatusCode::NOT_FOUND, format!("{} not found", kind.title))
}

fn admin(user: &User) -> Result<(), ApiError> {
    if user.is_admin() {
        Ok(())
    } else {
        Err(refuse(StatusCode::FORBIDDEN, "Admin access required"))
    }
}

async fn find(app: &App, kind: &Kind, id: &str) -> Result<Value, ApiError> {
    let sql = format!("select * from {} where id = $1", kind.table);
    db::first(&app.db, sqlx::query(AssertSqlSafe(sql)).bind(id))
        .await?
        .ok_or_else(|| missing(kind))
}

/// Entries with who suggested them in place of `createdBy`.
fn with_creator(kind: &Kind) -> String {
    format!(
        "select g.*, u.id as \"created_by.id\", u.name as \"created_by.name\" \
         from {} g left join users u on u.id = g.created_by",
        kind.table
    )
}

fn sent<'a>(req: &'a Req, name: &str) -> Option<&'a str> {
    req.query.text(name).filter(|text| !text.is_empty())
}

// Public pages

async fn approved(kind: Of, req: Req) -> Reply {
    let prefix = if req.uri.path().ends_with("/approved") {
        format!("{}-approved", kind.many)
    } else {
        kind.many.to_owned()
    };
    // Without a limit it fills a dropdown.
    let limit = match req.query.raw("limit") {
        Some(_) => req.query.integer("limit").unwrap_or(0).clamp(0, 100),
        None => 500,
    };
    let page = Page {
        page: req.query.integer("page").unwrap_or(1).max(1),
        limit: if limit == 0 { 10 } else { limit },
    };
    let name = sent(&req, "search")
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(http::contains);
    let (country, region) = (
        sent(&req, "country").map(http::contains),
        sent(&req, "region").map(http::contains),
    );
    let (filter, rows) = if *kind.0 == CATEGORY {
        (
            "($1::text is null or g.name ilike $1) and $2::text is null and $3::text is null",
            format!("{} where", with_creator(&kind)),
        )
    } else {
        (
            "($1::text is null or g.name ilike $1 or g.description ilike $1) \
             and ($2::text is null or g.country ilike $2) and ($3::text is null or g.region ilike $3)",
            format!("select g.* from {} g where", kind.table),
        )
    };
    let (country, region) = if *kind.0 == CATEGORY {
        (None, None)
    } else {
        (country, region)
    };
    let order = if *kind.0 == CATEGORY {
        "g.created_at desc"
    } else {
        "g.popularity desc, g.name"
    };
    req.cached(&prefix, 120, async {
        let rows = format!("{rows} {} and {filter} order by {order} limit $4 offset $5", kind.live);
        let total = format!("select count(*) from {} g where {} and {filter}", kind.table, kind.live);
        let filtered = |sql| sqlx::query(AssertSqlSafe(sql)).bind(&name).bind(&country).bind(&region);
        let (rows, total) = tokio::try_join!(
            db::all(&req.app.db, filtered(rows).bind(page.limit).bind(page.offset())),
            db::count(&req.app.db, filtered(total)),
        )?;
        let message = format!("Approved {} retrieved successfully", kind.many);
        Ok(json!({ "success": true, "message": message, "data": rows, "pagination": page.meta(total) }))
    })
    .await
}

async fn detail(kind: Of, req: Req) -> Reply {
    req.cached(&format!("{}-by-id", kind.one), 60, full(&kind, &req))
        .await
}

async fn signed_in_detail(_user: User, kind: Of, req: Req) -> Reply {
    answer(&full(&kind, &req).await?)
}

/// One entry with its published tours.
async fn full(kind: &Kind, req: &Req) -> Result<Value, ApiError> {
    let id = req.param("id");
    let tours = if *kind == CATEGORY {
        "select t.id, t.title, t.code from tour_categories c join tours t on t.id = c.tour_id \
         where c.category_id = $1 and t.tour_status = 'Published'"
    } else {
        "select id, title, code from tours where destination_id = $1 and tour_status = 'Published'"
    };
    let mut entry = if *kind == CATEGORY {
        let sql = format!("{} where g.id = $1", with_creator(kind));
        db::first(&req.app.db, sqlx::query(AssertSqlSafe(sql)).bind(id))
            .await?
            .ok_or_else(|| missing(kind))?
    } else {
        find(&req.app, kind, id).await?
    };
    entry["tours"] = db::all(&req.app.db, sqlx::query(tours).bind(id))
        .await?
        .into();
    if *kind == CATEGORY {
        let parent = match entry["metadata"]["parentCategory"]
            .as_str()
            .filter(|id| !id.is_empty())
        {
            Some(parent) => {
                let query = sqlx::query("select name, slug from global_categories where id = $1")
                    .bind(parent);
                db::first(&req.app.db, query).await?
            }
            None => None,
        };
        if !entry["metadata"].is_object() {
            entry["metadata"] = json!({});
        }
        entry["metadata"]["parentCategory"] = parent.into();
    }
    Ok(http::success(
        entry,
        &format!("{} retrieved successfully", kind.title),
    ))
}

async fn by_type(req: Req) -> Reply {
    let search = sent(&req, "search").map(http::contains);
    req.cached("categories-by-type", 120, async {
        let query = sqlx::query(
            "select name, description, slug, image_url, popularity, usage_count from global_categories \
             where is_approved and approval_status = 'approved' and ($1::text is null or name ilike $1) \
             order by popularity desc, name",
        );
        let categories = db::all(&req.app.db, query.bind(search)).await?;
        let data = json!({ "count": categories.len(), "categories": categories });
        Ok(http::success(data, "Categories retrieved successfully"))
    })
    .await
}

async fn by_country(req: Req) -> Reply {
    req.cached("destinations-by-country", 120, async {
        let query = sqlx::query(
            "select * from global_destinations where country ilike $1 and is_active and is_approved and approval_status = 'approved'",
        );
        let rows = db::all(&req.app.db, query.bind(http::contains(req.param("country")))).await?;
        Ok(http::success(rows, "Destinations by country retrieved successfully"))
    })
    .await
}

// The seller's own list, kept in users.seller_info

struct Seller {
    id: String,
    role: String,
    info: Option<Map<String, Value>>,
    list: Vec<Value>,
}

impl Seller {
    async fn load(app: &App, kind: &Kind, id: &str) -> Result<Option<Self>, ApiError> {
        let query = sqlx::query("select id, role, seller_info from users where id = $1").bind(id);
        let Some(mut row) = db::first(&app.db, query).await? else {
            return Ok(None);
        };
        let info = row["sellerInfo"].as_object_mut().map(std::mem::take);
        let list = info
            .as_ref()
            .and_then(|info| info.get(kind.one)?.as_array().cloned())
            .unwrap_or_default();
        Ok(Some(Self {
            id: id.to_owned(),
            role: http::text(&row["role"]),
            info,
            list,
        }))
    }

    async fn save(self, app: &App, kind: &Kind) -> Result<(), ApiError> {
        let mut info = self.info.unwrap_or_default();
        info.insert(kind.one.to_owned(), self.list.into());
        db::update(&app.db, "users", &self.id, &json!({ "sellerInfo": info })).await?;
        app.invalidate_user(&self.id, false).await;
        Ok(())
    }

    fn entry(&mut self, kind: &Kind, id: &str) -> Option<&mut Value> {
        self.list.iter_mut().find(|entry| entry[kind.id_key] == id)
    }

    fn add(&mut self, kind: &Kind, entry: &Value, active: bool) {
        self.list.push(json!({
            kind.id_key: entry["id"],
            kind.name_key: entry["name"],
            "isActive": active,
            "isApproved": active,
            "approvalStatus": entry["approvalStatus"],
            "addedAt": http::now(),
        }));
    }
}

/// Copies a changed status into the list of whoever suggested the entry.
async fn sync(
    app: &App,
    kind: &Kind,
    entry: &Value,
    patch: &[(&str, Value)],
) -> Result<(), ApiError> {
    let creator = Seller::load(app, kind, &http::text(&entry["createdBy"])).await?;
    let Some(mut creator) = creator.filter(|creator| creator.info.is_some()) else {
        return Ok(());
    };
    let Some(own) = creator.entry(kind, &http::text(&entry["id"])) else {
        return Ok(());
    };
    for (name, value) in patch {
        own[*name] = value.clone();
    }
    creator.save(app, kind).await
}

async fn preferences(app: &App, kind: &Kind, seller: &str) -> Result<Value, ApiError> {
    let sql = format!("select * from {} where seller_id = $1", kind.preferences);
    Ok(
        db::all(&app.db, sqlx::query(AssertSqlSafe(sql)).bind(seller))
            .await?
            .into(),
    )
}

/// Approved entries the seller doesn't have yet.
async fn available(user: User, kind: Of, req: Req) -> Reply {
    let positive = |name, default: i64| {
        req.query
            .integer(name)
            .filter(|n| *n != 0)
            .unwrap_or(default)
            .max(1)
    };
    let page = Page {
        page: positive("page", 1),
        limit: positive("limit", 20).min(100),
    };
    let search = http::contains(req.query.text("search").unwrap_or_default().trim());
    let from = format!(
        "from {} g where {} and {} and not exists (select 1 from users u, \
           jsonb_array_elements(coalesce(u.seller_info->'{}', '[]')) e where u.id = $2 and e->>'{}' = g.id)",
        kind.table, kind.live, kind.search, kind.one, kind.id_key
    );
    let rows = format!("select g.* {from} order by g.name limit $3 offset $4");
    let total = format!("select count(*) {from}");
    let (rows, total) = tokio::try_join!(
        db::all(
            &req.app.db,
            sqlx::query(AssertSqlSafe(rows))
                .bind(&search)
                .bind(&user.id)
                .bind(page.limit)
                .bind(page.offset())
        ),
        db::count(
            &req.app.db,
            sqlx::query(AssertSqlSafe(total))
                .bind(&search)
                .bind(&user.id)
        ),
    )?;
    answer(&json!({ "success": true, "data": rows, "pagination": page.meta(total) }))
}

/// Adds the given approved entries, or all of them (that match a search), to the seller's list.
async fn bulk_add(user: User, kind: Of, req: Req) -> Reply {
    let Some(mut seller) = Seller::load(&req.app, &kind, &user.id).await? else {
        return Err(refuse(StatusCode::NOT_FOUND, "User not found"));
    };
    let before = seller.list.len();
    let mut owned = HashSet::new();
    seller
        .list
        .retain(|entry| match entry[kind.id_key].as_str() {
            Some(id) if !id.is_empty() => owned.insert(id.to_owned()),
            _ => false,
        });
    let ids: Vec<&str> = req
        .field("ids")
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(Value::as_str)
        .collect();
    let sent_any = req
        .field("ids")
        .as_array()
        .is_some_and(|ids| !ids.is_empty());
    let all = is_truthy(req.field("all"));
    if !all && !sent_any {
        return Err(refuse(StatusCode::BAD_REQUEST, "Provide ids, or all: true"));
    }
    let search = http::contains(req.field("search").as_str().unwrap_or_default().trim());
    let sql = format!(
        "select g.id, g.name, g.approval_status from {} g where {} and case when $2 then {} else g.id = any($3) end",
        kind.table, kind.live, kind.search
    );
    let targets = db::all(
        &req.app.db,
        sqlx::query(AssertSqlSafe(sql))
            .bind(search)
            .bind(all)
            .bind(ids),
    )
    .await?;
    let found = targets.len();
    let new: Vec<Value> = targets
        .into_iter()
        .filter(|entry| !owned.contains(&http::text(&entry["id"])))
        .collect();
    let new_ids: Vec<String> = new.iter().map(|entry| http::text(&entry["id"])).collect();
    if !new.is_empty() {
        let (preferences, column) = (kind.preferences, kind.id_column);
        if *kind.0 == DESTINATION {
            let sql = "update global_destinations g set seller_count = seller_count + 1 where id = any($2) and not exists \
                (select 1 from seller_destination_preferences p where p.seller_id = $1 and p.destination_id = g.id)";
            sqlx::query(sql)
                .bind(&user.id)
                .bind(&new_ids)
                .execute(&req.app.db)
                .await?;
        }
        let sql = format!(
            "insert into {preferences} (seller_id, {column}) select $1, id from unnest($2::text[]) id \
             on conflict (seller_id, {column}) do update set is_visible = true, is_enabled = true, updated_at = now()"
        );
        sqlx::query(AssertSqlSafe(sql))
            .bind(&user.id)
            .bind(&new_ids)
            .execute(&req.app.db)
            .await?;
        let sql = format!(
            "update {} set usage_count = usage_count + 1 where id = any($1)",
            kind.table
        );
        sqlx::query(AssertSqlSafe(sql))
            .bind(&new_ids)
            .execute(&req.app.db)
            .await?;
    }
    for entry in &new {
        seller.add(&kind, entry, true);
    }
    let total = seller.list.len();
    // Also when nothing is new but duplicates were dropped.
    if !new.is_empty() || total != before {
        seller.save(&req.app, &kind).await?;
    }
    let message = if new.is_empty() {
        "Nothing new to add".to_owned()
    } else {
        format!("Added {} to your list", new.len())
    };
    answer(&json!({
        "success": true, "message": message,
        "data": { "added": new.len(), "alreadyHad": found - new.len(), "total": total },
    }))
}

/// The seller's list, rejected and waiting entries included. Whether an entry is active is the seller's own
/// choice; everything else is read from the entry itself, because the copy in the list can be out of date.
async fn own_list(user: User, kind: Of, req: Req) -> Reply {
    let Some(seller) = Seller::load(&req.app, &kind, &user.id).await? else {
        return Err(refuse(StatusCode::NOT_FOUND, "User not found"));
    };
    let ids: Vec<String> = seller
        .list
        .iter()
        .map(|entry| http::text(&entry[kind.id_key]))
        .collect();
    let sql = format!("select * from {} where id = any($1)", kind.table);
    let rows = db::all(&req.app.db, sqlx::query(AssertSqlSafe(sql)).bind(&ids)).await?;
    // Taking an entry out when it is used also skips duplicates in older lists.
    let mut by_id: HashMap<String, Value> = rows
        .into_iter()
        .map(|row| (http::text(&row["id"]), row))
        .collect();
    let data: Vec<Value> = seller
        .list
        .iter()
        .filter_map(|own| {
            let mut entry = by_id.remove(own[kind.id_key].as_str()?)?;
            if *kind.0 == DESTINATION {
                entry = own_destination(&entry, own);
            }
            // Missing in older lists: then it is left out, as `undefined` is in JavaScript.
            let fields = entry.as_object_mut()?;
            fields.remove("isActive");
            if let Some(active) = own.get("isActive") {
                fields.insert("isActive".to_owned(), active.clone());
            }
            Some(entry)
        })
        .collect();
    let mut body = json!({ "success": true, "count": data.len(), "data": data });
    if *kind.0 == DESTINATION {
        body["message"] = "User destinations retrieved successfully".into();
    }
    answer(&body)
}

fn own_destination(entry: &Value, own: &Value) -> Value {
    let mut shown = json!({
        "_id": entry["id"],
        "coordinates": { "latitude": entry["latitude"], "longitude": entry["longitude"] },
    });
    for name in [
        "name",
        "description",
        "coverImage",
        "country",
        "region",
        "city",
        "popularity",
        "approvalStatus",
        "isApproved",
        "rejectionReason",
    ] {
        shown[name] = entry[name].clone();
    }
    if let Some(added) = own.get("addedAt") {
        shown["addedAt"] = added.clone();
    }
    shown
}

async fn visible(user: User, kind: Of, req: Req) -> Reply {
    let mine = if *kind.0 == CATEGORY {
        "g.created_by = $1".to_owned()
    } else {
        // Their own, unless hidden or rejected, and the approved ones they enabled.
        format!(
            "(g.created_by = $1 and g.approval_status <> 'rejected' and g.deleted_at is null \
                and (p.id is null or (p.is_visible and p.is_enabled))) \
              or (p.is_visible and p.is_enabled and {})",
            kind.live
        )
    };
    let sql = format!(
        "select g.* from {} g left join {} p on p.{} = g.id and p.seller_id = $1 where $2 or {mine} order by g.submitted_at desc",
        kind.table, kind.preferences, kind.id_column
    );
    let rows = db::all(
        &req.app.db,
        sqlx::query(AssertSqlSafe(sql))
            .bind(&user.id)
            .bind(user.is_admin()),
    )
    .await?;
    let mut body = json!({ "success": true, "count": rows.len(), "data": rows });
    if *kind.0 == DESTINATION && !user.is_admin() {
        body["message"] = "Seller destinations retrieved successfully".into();
    }
    answer(&body)
}

/// Approved entries and the seller's own suggestions.
async fn search(user: User, kind: Of, req: Req) -> Reply {
    let text = sent(&req, "query").map(http::contains);
    let order = "order by g.usage_count desc, g.popularity desc, g.submitted_at desc limit 50";
    if *kind.0 == CATEGORY {
        let sql = format!(
            "select g.* from global_categories g where (({}) or g.created_by = $1) \
             and ($2::text is null or g.name ilike $2 or g.description ilike $2) \
             and ($3::text is null or g.metadata->>'parentCategory' = $3) {order}",
            kind.live
        );
        let query = sqlx::query(AssertSqlSafe(sql))
            .bind(&user.id)
            .bind(text)
            .bind(sent(&req, "parentCategory"));
        let rows = db::all(&req.app.db, query).await?;
        return answer(&json!({ "success": true, "count": rows.len(), "data": rows }));
    }
    let sql = format!(
        "{} where g.is_active and (({}) or g.created_by = $1) \
         and ($2::text is null or g.name ilike $2 or g.description ilike $2) and ($3::text is null or g.country ilike $3) \
         and ($4::text is null or g.region ilike $4) and ($5::text is null or g.city ilike $5) {order}",
        with_creator(&kind),
        kind.live
    );
    let [country, region, city] =
        ["country", "region", "city"].map(|name| sent(&req, name).map(http::contains));
    let query = sqlx::query(AssertSqlSafe(sql))
        .bind(&user.id)
        .bind(text)
        .bind(country)
        .bind(region)
        .bind(city);
    http::ok(
        db::all(&req.app.db, query).await?,
        "Destinations search completed successfully",
    )
}

/// The seller's preferences for enabled entries, each with the entry itself.
async fn enabled(user: User, kind: Of, req: Req) -> Reply {
    let from = format!(
        "from {} p join {} g on g.id = p.{} where p.seller_id = $1 and p.is_enabled and {}",
        kind.preferences, kind.table, kind.id_column, kind.live
    );
    let (chosen, entries) = (
        format!("select p.* {from} order by p.sort_order"),
        format!("select g.* {from}"),
    );
    let (mut chosen, entries) = tokio::try_join!(
        db::all(
            &req.app.db,
            sqlx::query(AssertSqlSafe(chosen)).bind(&user.id)
        ),
        db::all(
            &req.app.db,
            sqlx::query(AssertSqlSafe(entries)).bind(&user.id)
        ),
    )?;
    for preference in &mut chosen {
        let entry = entries
            .iter()
            .find(|entry| entry["id"] == preference[kind.id_key]);
        preference[kind.one] = entry.cloned().unwrap_or_default();
    }
    answer(&json!({ "success": true, "count": chosen.len(), "data": chosen }))
}

async fn favorites(user: User, kind: Of, req: Req) -> Reply {
    // A category only has to be approved here, as in Node.
    let live = if *kind.0 == CATEGORY {
        "g.is_approved"
    } else {
        kind.live
    };
    let sql = format!(
        "select g.* from {} p join {} g on g.id = p.{} where p.seller_id = $1 and p.is_favorite and {live}",
        kind.preferences, kind.table, kind.id_column
    );
    let rows = db::all(&req.app.db, sqlx::query(AssertSqlSafe(sql)).bind(&user.id)).await?;
    answer(&json!({ "success": true, "count": rows.len(), "data": rows }))
}

// Suggesting and editing

async fn submit_as_staff(user: User, kind: Of, req: Req) -> Reply {
    user.allow(&["admin", "seller"])?;
    suggest(&user, &kind, &req).await
}

/// Partners may suggest places too, but not categories.
async fn submit(user: User, kind: Of, req: Req) -> Reply {
    if *kind.0 == CATEGORY {
        user.allow(&["admin", "seller"])?;
    }
    suggest(&user, &kind, &req).await
}

async fn suggest(user: &User, kind: &Kind, req: &Req) -> Reply {
    let entry = if *kind == CATEGORY {
        new_category(user, req).await?
    } else {
        new_destination(user, req).await?
    };
    if let Some(mut seller) = Seller::load(&req.app, kind, &user.id).await? {
        seller.add(kind, &entry, false);
        seller.save(&req.app, kind).await?;
    }
    http::created(entry, &format!("{} submitted for approval", kind.title))
}

async fn new_category(user: &User, req: &Req) -> Result<Value, ApiError> {
    let (name, description) = (req.field("name"), req.field("description"));
    if !is_truthy(name) || !is_truthy(description) {
        return Err(refuse(
            StatusCode::BAD_REQUEST,
            "Name and description are required",
        ));
    }
    let taken =
        sqlx::query("select id from global_categories where lower(name) = lower($1) limit 1")
            .bind(http::text(name));
    if db::first(&req.app.db, taken).await?.is_some() {
        return Err(refuse(
            StatusCode::BAD_REQUEST,
            "A category with this name already exists",
        ));
    }
    let parent = req.field("parentCategory");
    let fields = json!({
        "name": name,
        "description": description,
        "imageUrl": req.field("imageUrl"),
        "reason": req.field("reason"),
        "slug": slug(&http::text(name)),
        "metadata": if is_truthy(parent) { json!({ "parentCategory": parent }) } else { Value::Null },
        "createdBy": user.id,
    });
    Ok(db::insert(&req.app.db, "global_categories", &fields).await?)
}

fn slug(name: &str) -> String {
    let kept = name.to_lowercase().replace(char::is_whitespace, "-");
    let kept = kept.replace(
        |c: char| !(c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-'),
        "",
    );
    kept.split('-')
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join("-")
}

/// The map position, if one was sent, as an object or as separate fields.
fn coordinates(req: &Req) -> Result<Option<[f64; 2]>, ApiError> {
    let invalid = || {
        refuse(
            StatusCode::BAD_REQUEST,
            "The map position is not valid. Place the pin on the map again.",
        )
    };
    let sent = match req.field("coordinates") {
        Value::String(text) => serde_json::from_str(text).map_err(|_| invalid())?,
        other => other.clone(),
    };
    let one = |name: &str| {
        if sent[name].is_null() {
            req.field(name).clone()
        } else {
            sent[name].clone()
        }
    };
    let (latitude, longitude) = (one("latitude"), one("longitude"));
    let blank = |value: &Value| value.is_null() || *value == "";
    if blank(&latitude) && blank(&longitude) {
        return Ok(None);
    }
    let within = |value: &Value, limit: f64| {
        let number = if value.is_null() {
            None
        } else {
            http::number(value)
        };
        number
            .filter(|number| number.abs() <= limit)
            .ok_or_else(invalid)
    };
    Ok(Some([within(&latitude, 90.0)?, within(&longitude, 180.0)?]))
}

async fn same_place(req: &Req, except: Option<&str>, active_only: bool) -> Result<bool, ApiError> {
    let city = Some(http::text(req.field("city"))).filter(|city| !city.is_empty());
    let sql = "select exists (select 1 from global_destinations where lower(name) = lower($1) and lower(country) = lower($2) \
        and case when $3::text is null then city is null else lower(city) = lower($3) end \
        and ($4::text is null or id <> $4) and (is_active or not $5))";
    let query = sqlx::query_scalar(sql)
        .bind(http::text(req.field("name")))
        .bind(http::text(req.field("country")));
    Ok(query
        .bind(city)
        .bind(except)
        .bind(active_only)
        .fetch_one(&req.app.db)
        .await?)
}

const NEEDED: [&str; 3] = ["name", "description", "country"];
const SAME_PLACE: &str = "A destination with this name and location already exists";

fn incomplete(errors: &[Value]) -> ApiError {
    let body = json!({ "success": false, "message": "Missing required fields", "errors": errors });
    ApiError::Ready(Box::new(reply::value(StatusCode::BAD_REQUEST, &body)))
}

/// Route maps, nearby ads and supplier areas all need to know where a destination is.
fn no_position() -> ApiError {
    let message = "Place the destination's pin on the map";
    let body = json!({ "success": false, "message": message, "errors": [{ "field": "coordinates", "message": message }] });
    ApiError::Ready(Box::new(reply::value(StatusCode::BAD_REQUEST, &body)))
}

async fn new_destination(user: &User, req: &Req) -> Result<Value, ApiError> {
    let position = coordinates(req)?;
    if !NEEDED.iter().all(|name| is_truthy(req.field(name))) {
        let errors = [
            ("name", "Name"),
            ("description", "Description"),
            ("country", "Country"),
        ];
        let errors = errors.map(
            |(field, label)| json!({ "field": field, "message": format!("{label} is required") }),
        );
        return Err(incomplete(&errors));
    }
    let [latitude, longitude] = position.ok_or_else(no_position)?;
    if same_place(req, None, true).await? {
        return Err(refuse(StatusCode::BAD_REQUEST, SAME_PLACE));
    }
    let mut fields = json!({ "isActive": false, "createdBy": user.id, "latitude": latitude, "longitude": longitude });
    for name in [
        "name",
        "description",
        "reason",
        "coverImage",
        "country",
        "region",
        "city",
        "metadata",
    ] {
        fields[name] = req.field(name).clone();
    }
    if !req.field("popularity").is_null() {
        fields["popularity"] = req.field("popularity").clone();
    }
    Ok(db::insert(&req.app.db, "global_destinations", &fields).await?)
}

/// Admins change any category, sellers their own.
async fn edit_category(user: User, req: Req) -> Reply {
    user.allow(&["admin", "seller"])?;
    let id = req.param("id");
    let current = find(&req.app, &CATEGORY, id)
        .await
        .ok()
        .filter(|row| user.is_admin() || row["createdBy"] == user.id.as_str());
    let Some(current) = current else {
        let hidden = "Category not found or you do not have permission to update it";
        return Err(refuse(
            StatusCode::NOT_FOUND,
            if user.is_admin() {
                "Category not found"
            } else {
                hidden
            },
        ));
    };
    let mut fields = json!({});
    for name in ["name", "description", "imageUrl", "reason", "metadata"] {
        let value = req.field(name);
        if !value.is_null() {
            fields[name] = value.clone();
        }
    }
    // A seller's edit goes back for review.
    if !user.is_admin() {
        waiting_again(&mut fields);
        sync(
            &req.app,
            &CATEGORY,
            &current,
            &[
                ("isApproved", json!(false)),
                ("approvalStatus", json!("pending")),
            ],
        )
        .await?;
    }
    http::ok(
        db::update(&req.app.db, "global_categories", id, &fields).await?,
        "Category updated successfully",
    )
}

fn waiting_again(fields: &mut Value) {
    fields["approvalStatus"] = "pending".into();
    fields["isApproved"] = false.into();
    for name in ["rejectionReason", "rejectedBy", "rejectedAt"] {
        fields[name] = Value::Null;
    }
}

/// Admins change any destination, sellers their own.
async fn edit_destination(user: User, req: Req) -> Reply {
    user.allow(&["admin", "seller"])?;
    let id = req.param("id");
    let current = find(&req.app, &DESTINATION, id).await?;
    if !user.is_admin() && current["createdBy"] != user.id.as_str() {
        return Err(refuse(
            StatusCode::FORBIDDEN,
            "You can only update destinations you created",
        ));
    }
    let position = coordinates(&req)?;
    let absent = NEEDED.iter().filter(|name| !is_truthy(req.field(name)));
    let absent: Vec<Value> = absent
        .map(|name| json!({ "field": name, "message": format!("{name} is required") }))
        .collect();
    if !absent.is_empty() {
        return Err(incomplete(&absent));
    }
    // An older app sends no position, which leaves the saved one as it is.
    if position.is_none() && (current["latitude"].is_null() || current["longitude"].is_null()) {
        return Err(no_position());
    }
    if same_place(&req, Some(id), false).await? {
        return Err(refuse(StatusCode::BAD_REQUEST, SAME_PLACE));
    }
    let mut fields = json!({});
    for name in [
        "name",
        "description",
        "coverImage",
        "country",
        "region",
        "city",
        "isActive",
        "popularity",
        "reason",
    ] {
        if let Some(value) = req.sent(name) {
            fields[name] = value.clone();
        }
    }
    if !req.field("metadata").is_null() {
        fields["metadata"] = req.field("metadata").clone();
    }
    if let Some([latitude, longitude]) = position {
        fields["latitude"] = latitude.into();
        fields["longitude"] = longitude.into();
    }
    // A seller's edit of a live or rejected destination goes back for review, except only switching it on or off.
    let only_switched = req
        .sent("isActive")
        .is_some_and(|active| *active != current["isActive"])
        && [
            "name",
            "description",
            "coverImage",
            "country",
            "region",
            "city",
        ]
        .iter()
        .all(|name| req.sent(name) == Some(&current[*name]));
    let status = &current["approvalStatus"];
    if !user.is_admin() && (*status == "rejected" || *status == "approved" && !only_switched) {
        waiting_again(&mut fields);
        fields["approvedBy"] = Value::Null;
        fields["approvedAt"] = Value::Null;
        fields["submittedAt"] = http::now().into();
        sync(
            &req.app,
            &DESTINATION,
            &current,
            &[
                ("isApproved", json!(false)),
                ("approvalStatus", json!("pending")),
            ],
        )
        .await?;
    }
    let updated = db::update(&req.app.db, "global_destinations", id, &fields)
        .await?
        .unwrap_or(current);
    let message = if updated["approvalStatus"] == "pending" && !user.is_admin() {
        "Destination updated and submitted for approval"
    } else {
        "Destination updated successfully"
    };
    http::ok(updated, message)
}

async fn set_preferences(user: User, kind: Of, req: Req) -> Reply {
    if *kind.0 == CATEGORY {
        user.allow(&["admin", "seller"])?;
    }
    let (table, column, key) = (kind.preferences, kind.id_column, kind.id_key);
    // Only destinations take the favourite flag here.
    let favorite = if *kind.0 == DESTINATION {
        "coalesce(($2->>'isFavorite')::boolean, false)"
    } else {
        "false"
    };
    let keep = |name: &str, column: &str, cast: &str| {
        format!(
            "{column} = case when $2 ? '{name}' then ($2->>'{name}')::{cast} else p.{column} end"
        )
    };
    let mut changes = vec![
        keep("isVisible", "is_visible", "boolean"),
        keep("isEnabled", "is_enabled", "boolean"),
        keep("customName", "custom_name", "text"),
        keep("sortOrder", "sort_order", "integer"),
    ];
    if *kind.0 == DESTINATION {
        changes.push(keep("isFavorite", "is_favorite", "boolean"));
    }
    let sql = format!(
        "insert into {table} as p (seller_id, {column}, is_visible, is_enabled, custom_name, sort_order, is_favorite) \
         values ($1, $2->>'{key}', coalesce(($2->>'isVisible')::boolean, true), coalesce(($2->>'isEnabled')::boolean, true), \
           $2->>'customName', coalesce(($2->>'sortOrder')::integer, 0), {favorite}) \
         on conflict (seller_id, {column}) do update set {}, updated_at = now()",
        changes.join(", ")
    );
    for change in req.field("preferences").as_array().into_iter().flatten() {
        sqlx::query(AssertSqlSafe(sql.clone()))
            .bind(&user.id)
            .bind(change)
            .execute(&req.app.db)
            .await?;
    }
    let settings = req.field("globalSettings");
    if is_truthy(settings) {
        let column = kind.settings;
        let sql = format!(
            "insert into seller_settings (seller_id, {column}) values ($1, $2) \
             on conflict (seller_id) do update set {column} = $2, updated_at = now()"
        );
        sqlx::query(AssertSqlSafe(sql))
            .bind(&user.id)
            .bind(settings)
            .execute(&req.app.db)
            .await?;
    }
    let message = format!("{} preferences updated successfully", kind.title);
    http::ok(preferences(&req.app, &kind, &user.id).await?, &message)
}

async fn toggle_favorite(user: User, kind: Of, req: Req) -> Reply {
    let (table, column) = (kind.preferences, kind.id_column);
    let sql = format!(
        "insert into {table} as p (seller_id, {column}, is_favorite) values ($1, $2, true) \
         on conflict (seller_id, {column}) do update set is_favorite = not p.is_favorite, updated_at = now()"
    );
    sqlx::query(AssertSqlSafe(sql))
        .bind(&user.id)
        .bind(req.param("id"))
        .execute(&req.app.db)
        .await?;
    let message = format!("{} favorite status updated", kind.title);
    http::ok(preferences(&req.app, &kind, &user.id).await?, &message)
}

/// Adds one to a counter of an entry, or takes one off.
async fn count(app: &App, kind: &Kind, column: &str, by: i32, id: &str) -> Result<(), ApiError> {
    let sql = format!(
        "update {} set {column} = greatest({column} + $2, 0) where id = $1",
        kind.table
    );
    sqlx::query(AssertSqlSafe(sql))
        .bind(id)
        .bind(by)
        .execute(&app.db)
        .await?;
    Ok(())
}

async fn add_to_list(user: User, kind: Of, req: Req) -> Reply {
    let id = req.param("id");
    let (table, column) = (kind.preferences, kind.id_column);
    let sql = format!(
        "select g.* from {} g where g.id = $1 and {}",
        kind.table, kind.live
    );
    let entry = db::first(&req.app.db, sqlx::query(AssertSqlSafe(sql)).bind(id)).await?;
    let is_destination = *kind.0 == DESTINATION;
    let entry = entry.ok_or_else(|| {
        let unknown = if is_destination {
            "Approved destination not found"
        } else {
            "Category not found or not approved"
        };
        refuse(StatusCode::NOT_FOUND, unknown)
    })?;
    // Destinations also become a favourite. `xmax = 0` is true for a new row.
    let favorite = if is_destination {
        ", is_favorite = true"
    } else {
        ""
    };
    let sql = format!(
        "insert into {table} (seller_id, {column}, is_favorite) values ($1, $2, $3) on conflict (seller_id, {column}) \
         do update set is_visible = true, is_enabled = true, updated_at = now(){favorite} returning xmax = 0"
    );
    let is_new: bool = sqlx::query_scalar(AssertSqlSafe(sql))
        .bind(&user.id)
        .bind(id)
        .bind(is_destination)
        .fetch_one(&req.app.db)
        .await?;
    if is_destination && is_new {
        count(&req.app, &kind, "seller_count", 1, id).await?;
    }
    count(&req.app, &kind, "usage_count", 1, id).await?;
    if let Some(mut seller) = Seller::load(&req.app, &kind, &user.id).await? {
        match seller.entry(&kind, id) {
            Some(own) => {
                own["isActive"] = true.into();
                own["isApproved"] = true.into();
                own["approvalStatus"] = "approved".into();
            }
            None => seller.add(&kind, &entry, true),
        }
        seller.save(&req.app, &kind).await?;
    }
    let data =
        json!({ kind.one: entry, "preferences": preferences(&req.app, &kind, &user.id).await? });
    http::ok(
        data,
        &format!("{} added to your list successfully", kind.title),
    )
}

/// Switches an entry on or off for this seller only.
async fn toggle_active(user: User, kind: Of, req: Req) -> Reply {
    let not_found = |text: String| refuse(StatusCode::NOT_FOUND, text);
    let id = req.param("id");
    // An admin has no list of their own: the button switches the destination itself on or off.
    if *kind.0 == DESTINATION && user.is_admin() {
        let sql = "update global_destinations set is_active = not is_active, updated_at = now() where id = $1 returning *";
        let changed = db::first(&req.app.db, sqlx::query(sql).bind(id)).await?;
        let changed = changed.ok_or_else(|| not_found("Destination not found".into()))?;
        let done = if changed["isActive"] == true {
            "activated"
        } else {
            "deactivated"
        };
        let data = json!({ "id": id, "name": changed["name"], "isActive": changed["isActive"], "approvalStatus": changed["approvalStatus"] });
        return http::ok(data, &format!("Destination {done} successfully"));
    }
    let seller = Seller::load(&req.app, &kind, &user.id).await?;
    let mut seller = seller.ok_or_else(|| not_found("User not found".into()))?;
    if seller.info.is_none() && seller.role != "seller" {
        return Err(not_found("User is not a seller".into()));
    }
    let entry = find(&req.app, &kind, id).await?;
    let is_creator = entry["createdBy"] == user.id.as_str();
    let status = entry["approvalStatus"].clone();
    let approved = status == "approved";
    if !approved && !is_creator {
        return Err(not_found(format!(
            "{} not approved and you are not the creator",
            kind.title
        )));
    }
    let Some(own) = seller.entry(&kind, id) else {
        seller.add(&kind, &entry, approved);
        seller.save(&req.app, &kind).await?;
        let data = json!({ "id": id, "name": entry["name"], "isActive": approved, "approvalStatus": status });
        return http::ok(
            data,
            &format!(
                "{} added successfully ({})",
                kind.title,
                http::text(&status)
            ),
        );
    };
    let active = is_truthy(&own["isActive"]);
    if !active && own["approvalStatus"] == "pending" && !is_creator {
        let text = format!(
            "Cannot activate pending {}. Wait for admin approval.",
            kind.one
        );
        return Err(refuse(StatusCode::BAD_REQUEST, text));
    }
    if !active && own["approvalStatus"] == "rejected" {
        return Err(refuse(
            StatusCode::BAD_REQUEST,
            format!("Cannot activate rejected {}.", kind.one),
        ));
    }
    own["isActive"] = (!active).into();
    let data = json!({
        "id": id, "name": entry["name"], "isActive": !active,
        "approvalStatus": own["approvalStatus"], "globalApprovalStatus": status,
    });
    seller.save(&req.app, &kind).await?;
    let done = if active { "deactivated" } else { "activated" };
    http::ok(
        data,
        &format!("{} {done} successfully for your account", kind.title),
    )
}

async fn remove_from_list(user: User, kind: Of, req: Req) -> Reply {
    if *kind.0 == CATEGORY {
        return remove_own_category(&user, &req).await;
    }
    let id = req.param("id");
    let done = |message: &str| answer(&json!({ "success": true, "message": message }));
    let sql = "select is_approved and approval_status = 'approved' from global_destinations where id = $1 and created_by = $2 and (is_active or approval_status <> 'approved')";
    let own: Option<bool> = sqlx::query_scalar(sql)
        .bind(id)
        .bind(&user.id)
        .fetch_optional(&req.app.db)
        .await?;
    let mut seller = Seller::load(&req.app, &DESTINATION, &user.id)
        .await?
        .filter(|seller| seller.info.is_some());
    match own {
        // Others may use it, so it only disappears from this seller's dashboard.
        Some(true) => {
            let sql = "insert into seller_destination_preferences (seller_id, destination_id, is_visible, is_enabled) \
                values ($1, $2, false, false) on conflict (seller_id, destination_id) \
                do update set is_visible = false, is_enabled = false, updated_at = now()";
            sqlx::query(sql)
                .bind(&user.id)
                .bind(id)
                .execute(&req.app.db)
                .await?;
            count(&req.app, &DESTINATION, "seller_count", -1, id).await?;
            if let Some(entry) = seller
                .as_mut()
                .and_then(|seller| seller.entry(&DESTINATION, id))
            {
                entry["isActive"] = false.into();
                if let Some(seller) = seller {
                    seller.save(&req.app, &DESTINATION).await?;
                }
            }
            return done("Destination removed from your dashboard successfully");
        }
        Some(false) => {
            sqlx::query("delete from global_destinations where id = $1")
                .bind(id)
                .execute(&req.app.db)
                .await?;
        }
        None => {
            let sql = "delete from seller_destination_preferences where seller_id = $1 and destination_id = $2";
            let removed = sqlx::query(sql)
                .bind(&user.id)
                .bind(id)
                .execute(&req.app.db)
                .await?;
            if removed.rows_affected() == 0 {
                return Err(refuse(
                    StatusCode::NOT_FOUND,
                    "Destination not found in your list",
                ));
            }
            count(&req.app, &DESTINATION, "seller_count", -1, id).await?;
        }
    }
    if let Some(mut seller) = seller {
        let before = seller.list.len();
        seller.list.retain(|entry| entry["destinationId"] != id);
        if seller.list.len() < before {
            seller.save(&req.app, &DESTINATION).await?;
        }
    }
    if own.is_some() {
        return done("Destination deleted successfully");
    }
    http::ok(
        preferences(&req.app, &DESTINATION, &user.id).await?,
        "Destination removed from your list successfully",
    )
}

async fn remove_own_category(user: &User, req: &Req) -> Reply {
    let id = req.param("id");
    let Some(mut seller) = Seller::load(&req.app, &CATEGORY, &user.id).await? else {
        return Err(refuse(StatusCode::NOT_FOUND, "User not found"));
    };
    let Some(at) = seller
        .list
        .iter()
        .position(|entry| entry["categoryId"] == id)
    else {
        return Err(refuse(
            StatusCode::NOT_FOUND,
            "Category not found in your list",
        ));
    };
    let removed = seller.list.remove(at);
    seller.save(&req.app, &CATEGORY).await?;
    count(&req.app, &CATEGORY, "usage_count", -1, id).await?;
    let data = json!({ "categoryId": id, "categoryName": removed["categoryName"], "removedAt": http::now() });
    http::ok(data, "Category removed from your list successfully")
}

// Admins

async fn pending(user: User, kind: Of, req: Req) -> Reply {
    admin(&user)?;
    let sql = format!(
        "{} where g.approval_status = 'pending' order by g.submitted_at desc",
        with_creator(&kind)
    );
    let rows = db::all(&req.app.db, sqlx::query(AssertSqlSafe(sql))).await?;
    if *kind.0 == DESTINATION {
        return http::ok(rows, "Pending destinations retrieved successfully");
    }
    answer(&json!({ "success": true, "count": rows.len(), "data": rows }))
}

async fn admin_all(user: User, kind: Of, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let positive = |name, default: i64| {
        req.query
            .integer(name)
            .filter(|n| *n != 0)
            .unwrap_or(default)
            .max(1)
    };
    let page = Page {
        page: positive("page", 1),
        limit: positive("limit", 200).min(500),
    };
    let status = req
        .query
        .text("approvalStatus")
        .filter(|status| ["pending", "approved", "rejected"].contains(status));
    let filter = "where $1::text is null or g.approval_status::text = $1";
    let rows = format!(
        "{} {filter} order by g.created_at desc limit $2 offset $3",
        with_creator(&kind)
    );
    let total = format!("select count(*) from {} g {filter}", kind.table);
    let (rows, total) = tokio::try_join!(
        db::all(
            &req.app.db,
            sqlx::query(AssertSqlSafe(rows))
                .bind(status)
                .bind(page.limit)
                .bind(page.offset())
        ),
        db::count(&req.app.db, sqlx::query(AssertSqlSafe(total)).bind(status)),
    )?;
    answer(
        &json!({ "success": true, "count": rows.len(), "data": rows, "pagination": page.meta(total) }),
    )
}

/// Edits apply at once, so there is no queue. The dashboard still asks for one.
async fn change_requests(user: User) -> Reply {
    user.allow(&["admin"])?;
    answer(&json!({ "success": true, "data": [], "count": 0 }))
}

async fn no_change_request(user: User) -> Reply {
    user.allow(&["admin"])?;
    Err(refuse(StatusCode::NOT_FOUND, "Change request not found"))
}

async fn approve(user: User, kind: Of, req: Req) -> Reply {
    admin(&user)?;
    let current = find(&req.app, &kind, req.param("id")).await?;
    let mut fields = json!({
        "isApproved": true, "approvalStatus": "approved", "approvedBy": user.id, "approvedAt": http::now(),
        "rejectedBy": null, "rejectedAt": null, "rejectionReason": null,
    });
    if *kind.0 == DESTINATION {
        fields["deletedAt"] = Value::Null;
        fields["deletedBy"] = Value::Null;
        fields["isActive"] = true.into();
    }
    let status = [
        ("isApproved", json!(true)),
        ("approvalStatus", json!("approved")),
        ("isActive", json!(true)),
    ];
    let updated = decide(&req, &kind, &current, &fields, &status).await?;
    if *kind.0 == DESTINATION {
        let name = http::text(&current["name"]);
        notify::send(&req.app, notify::Note {
            to: &http::text(&current["createdBy"]),
            from: Some(&user.id),
            kind: "destination_approved",
            title: "Destination Approved",
            message: format!("Congratulations! Your destination \"{name}\" has been approved and is now available for tours."),
            data: json!({ "destinationId": current["id"], "destinationName": name }),
        })
        .await;
    }
    http::ok(updated, &format!("{} approved successfully", kind.title))
}

async fn reject(user: User, kind: Of, req: Req) -> Reply {
    admin(&user)?;
    let reason = req.field("reason");
    if !is_truthy(reason) {
        return Err(refuse(
            StatusCode::BAD_REQUEST,
            "Rejection reason is required",
        ));
    }
    let current = find(&req.app, &kind, req.param("id")).await?;
    let mut fields = json!({
        "isApproved": false, "approvalStatus": "rejected", "rejectedBy": user.id, "rejectedAt": http::now(),
        "rejectionReason": reason, "approvedBy": null, "approvedAt": null,
    });
    if *kind.0 == DESTINATION {
        fields["isActive"] = false.into();
    }
    let status = [
        ("isApproved", json!(false)),
        ("approvalStatus", json!("rejected")),
        ("isActive", json!(false)),
    ];
    let updated = decide(&req, &kind, &current, &fields, &status).await?;
    if *kind.0 == DESTINATION {
        let (name, reason) = (http::text(&current["name"]), http::text(reason));
        notify::send(&req.app, notify::Note {
            to: &http::text(&current["createdBy"]),
            from: Some(&user.id),
            kind: "destination_rejected",
            title: "Destination Submission Rejected",
            message: format!("Your destination \"{name}\" has been rejected. Reason: {reason}"),
            data: json!({ "destinationId": current["id"], "destinationName": name, "rejectionReason": reason }),
        })
        .await;
    }
    http::ok(updated, &format!("{} rejected successfully", kind.title))
}

async fn decide(
    req: &Req,
    kind: &Kind,
    current: &Value,
    fields: &Value,
    status: &[(&str, Value)],
) -> Result<Value, ApiError> {
    let updated = db::update(&req.app.db, kind.table, req.param("id"), fields).await?;
    sync(&req.app, kind, current, status).await?;
    Ok(updated.unwrap_or_default())
}

/// Which sellers list an entry and which tours use it, counted from the data: the counters on the row drift.
async fn used_by(app: &App, kind: &Kind, id: &str) -> Result<Value, ApiError> {
    let sellers = format!(
        "select id, name, email from users where exists (select 1 from jsonb_array_elements(seller_info->'{}') e where e->>'{}' = $1)",
        kind.one, kind.id_key
    );
    let uses = if *kind == CATEGORY {
        "exists (select 1 from tour_categories c where c.tour_id = t.id and c.category_id = $1)"
    } else {
        "t.destination_id = $1"
    };
    let tours = format!(
        "select t.id, t.title, t.code, coalesce((select jsonb_agg(u.name) from tour_authors a join users u on u.id = a.user_id \
         where a.tour_id = t.id), '[]') as seller_names from tours t where {uses}"
    );
    let (sellers, tours) = tokio::try_join!(
        db::all(&app.db, sqlx::query(AssertSqlSafe(sellers)).bind(id)),
        db::all(&app.db, sqlx::query(AssertSqlSafe(tours)).bind(id)),
    )?;
    Ok(
        json!({ "sellerCount": sellers.len(), "sellers": sellers, "tourCount": tours.len(), "tours": tours }),
    )
}

async fn usage(user: User, kind: Of, req: Req) -> Reply {
    // Node checks categories in the route and destinations in the handler, which word the refusal differently.
    if *kind.0 == CATEGORY {
        user.allow(&["admin"])?
    } else {
        admin(&user)?
    }
    answer(&json!({ "success": true, "data": used_by(&req.app, &kind, req.param("id")).await? }))
}

async fn admin_remove(user: User, kind: Of, req: Req) -> Reply {
    user.allow(&["admin"])?;
    delete(&kind, &req).await
}

async fn remove(user: User, kind: Of, req: Req) -> Reply {
    if *kind.0 == CATEGORY {
        user.allow(&["admin"])?
    } else {
        admin(&user)?
    }
    delete(&kind, &req).await
}

/// There is no undo, so it is refused while a seller or tour still uses the entry.
async fn delete(kind: &Kind, req: &Req) -> Reply {
    let id = req.param("id");
    find(&req.app, kind, id).await?;
    let usage = used_by(&req.app, kind, id).await?;
    if usage["sellerCount"] != 0 || usage["tourCount"] != 0 {
        let message = format!(
            "Cannot delete — {} seller(s) and {} tour(s) still reference this {}. Remove it from their profiles/tours first.",
            usage["sellerCount"], usage["tourCount"], kind.one
        );
        return Ok(reply::value(
            StatusCode::CONFLICT,
            &json!({ "success": false, "message": message, "data": usage }),
        ));
    }
    let sql = format!("delete from {} where id = $1", kind.table);
    sqlx::query(AssertSqlSafe(sql))
        .bind(id)
        .execute(&req.app.db)
        .await?;
    let done = if *kind == CATEGORY {
        "Category deleted successfully"
    } else {
        "Destination permanently deleted from database"
    };
    answer(&json!({ "success": true, "message": done }))
}

/// Approved destinations can't be marked deleted; clears the mark where an old bug left one.
async fn fix_deleted(user: User, req: Req) -> Reply {
    admin(&user)?;
    let sql = "update global_destinations set deleted_at = null, deleted_by = null \
        where approval_status = 'approved' and is_approved and deleted_at is not null";
    let fixed = sqlx::query(sql).execute(&req.app.db).await?.rows_affected();
    let message = format!("Fixed {fixed} destinations with conflicting deletion/approval status");
    http::ok(json!({ "found": fixed, "fixed": fixed }), &message)
}

/// The groups of cached replies a write here can change.
pub fn cached_groups(path: &str) -> &'static [&'static str] {
    if path.starts_with("/api/v1/global/categories") {
        return &[
            "categories",
            "categories-approved",
            "categories-by-type",
            "category-by-id",
            "home-feed",
        ];
    }
    &[
        "destinations",
        "destinations-approved",
        "destinations-by-country",
        "destination-by-id",
        "home-feed",
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_become_slugs() {
        assert_eq!(
            slug("  Hiking & Trekking -- 2027 é "),
            "hiking-trekking-2027"
        );
        assert_eq!(slug("&&"), "");
    }
}
