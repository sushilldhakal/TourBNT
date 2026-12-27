//! The FAQs and facts sellers reuse across their tours: `/faqs` and `/facts`.

use axum::{Router, routing::get};
use serde_json::{Value, json};
use sqlx::AssertSqlSafe;

use crate::{
    app::{App, AppState},
    auth::User,
    db,
    http::{self, Reply, Req, created, no_content, ok},
    json::is_truthy,
    reply::{ApiError, FieldError},
};

pub fn faqs() -> Router<AppState> {
    Router::new()
        .route("/", get(all_faqs).post(add_faq).delete(remove_faqs))
        .route("/user/{user_id}", get(user_faqs))
        .route("/{id}", get(faq).patch(edit_faq).delete(remove_faq))
}

pub fn facts() -> Router<AppState> {
    Router::new()
        .route("/", get(all_facts).post(add_fact).delete(remove_facts))
        .route("/user/{user_id}", get(user_facts))
        .route("/{id}", get(fact).patch(edit_fact).delete(remove_fact))
}

const SELLERS: [&str; 2] = ["admin", "seller"];

/// The dashboard and saved tours also read the type as `field_type`.
fn shaped(mut fact: Value) -> Value {
    fact["field_type"] = fact["fieldType"].clone();
    fact
}

async fn page_of(req: &Req, table: &str) -> Result<(Vec<Value>, i64), ApiError> {
    let page = req.page();
    let rows = format!("select * from {table} order by created_at desc limit $1 offset $2");
    let total = format!("select count(*) from {table}");
    Ok(tokio::try_join!(
        db::all(
            &req.app.db,
            sqlx::query(AssertSqlSafe(rows))
                .bind(page.limit)
                .bind(page.offset())
        ),
        db::count(&req.app.db, sqlx::query(AssertSqlSafe(total))),
    )?)
}

async fn of_user(req: &Req, table: &str) -> Result<Vec<Value>, ApiError> {
    let at_least_one = |name, default| {
        req.query
            .integer(name)
            .filter(|n| *n != 0)
            .unwrap_or(default)
            .max(1)
    };
    let limit = at_least_one("limit", 200).min(200);
    let page = http::Page {
        page: at_least_one("page", 1),
        limit,
    };
    let sql = format!(
        "select * from {table} where user_id = $1 order by created_at desc limit $2 offset $3"
    );
    let query = sqlx::query(AssertSqlSafe(sql))
        .bind(req.param("user_id"))
        .bind(limit)
        .bind(page.offset());
    Ok(db::all(&req.app.db, query).await?)
}

async fn find(req: &Req, table: &str) -> Result<Option<Value>, ApiError> {
    let sql = format!("select * from {table} where id = $1");
    let query = sqlx::query(AssertSqlSafe(sql)).bind(req.param("id"));
    Ok(db::first(&req.app.db, query).await?)
}

/// `value ?? current`: the new value, unless none was sent.
fn or_current(req: &Req, name: &str, current: &Value) -> Value {
    match req.field(name) {
        Value::Null => current.clone(),
        value => value.clone(),
    }
}

/// Tours keep their own copies of FAQs and facts. Updates every copy and returns the tours it changed.
async fn update_copies(
    app: &App,
    column: &str,
    id_key: &str,
    id: &str,
    patch: Value,
) -> Result<usize, ApiError> {
    let sql = format!(
        "update tours set updated_at = now(), {column} = (select jsonb_agg( \
             case when e.elem->>$1 = $2 then e.elem || $3 else e.elem end order by e.ord) \
           from jsonb_array_elements({column}) with ordinality as e(elem, ord)) \
         where exists (select 1 from jsonb_array_elements({column}) elem where elem->>$1 = $2) returning id"
    );
    let tours: Vec<String> = sqlx::query_scalar(AssertSqlSafe(sql))
        .bind(id_key)
        .bind(id)
        .bind(patch)
        .fetch_all(&app.db)
        .await?;
    app.invalidate_tours(&tours, None).await;
    Ok(tours.len())
}

fn sent_ids(req: &Req) -> Result<&Vec<Value>, ApiError> {
    req.field("ids")
        .as_array()
        .filter(|ids| !ids.is_empty())
        .ok_or_else(|| ApiError::bad("Invalid or empty ids array"))
}

/// Deletes the rows `user` may delete, and says which failed and why.
async fn remove_many(
    user: &User,
    req: &Req,
    table: &str,
    (unknown, refused): (&str, &str),
) -> Result<(Vec<Value>, Vec<Value>), ApiError> {
    let ids = sent_ids(req)?;
    let texts: Vec<String> = ids.iter().map(http::text).collect();
    let sql = format!("select id, user_id from {table} where id = any($1)");
    let rows: Vec<(String, String)> = sqlx::query_as(AssertSqlSafe(sql))
        .bind(&texts)
        .fetch_all(&req.app.db)
        .await?;
    let (mut done, mut failed) = (Vec::new(), Vec::new());
    for id in ids {
        let problem = match rows.iter().find(|(row, _)| id == row) {
            None => unknown,
            Some((_, owner)) if *owner != user.id && !user.is_admin() => refused,
            Some(_) => {
                done.push(id.clone());
                continue;
            }
        };
        failed.push(json!({ "id": id, "error": problem }));
    }
    let allowed: Vec<String> = done.iter().map(http::text).collect();
    let sql = format!("delete from {table} where id = any($1)");
    sqlx::query(AssertSqlSafe(sql))
        .bind(allowed)
        .execute(&req.app.db)
        .await?;
    Ok((done, failed))
}

async fn all_faqs(req: Req) -> Reply {
    let (items, total) = page_of(&req, "faqs").await?;
    req.page()
        .reply(&items, total, "FAQs retrieved successfully")
}

async fn user_faqs(user: User, req: Req) -> Reply {
    user.owns(req.param("user_id"))?;
    ok(of_user(&req, "faqs").await?, "FAQs retrieved successfully")
}

async fn faq(req: Req) -> Reply {
    let faq = find(&req, "faqs")
        .await?
        .ok_or(ApiError::NotFound("FAQ not found"))?;
    ok(json!({ "faq": faq }), "FAQ retrieved successfully")
}

async fn add_faq(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let (question, answer) = (req.field("question"), req.field("answer"));
    if !is_truthy(question) || !is_truthy(answer) {
        return Err(required("question", "question and answer are required"));
    }
    let fields = json!({ "userId": user.id, "question": question, "answer": answer });
    created(
        db::insert(&req.app.db, "faqs", &fields).await?,
        "FAQ created successfully",
    )
}

fn required(field: &'static str, message: &'static str) -> ApiError {
    ApiError::Validation {
        message: "Validation failed",
        errors: vec![FieldError { field, message }],
    }
}

async fn edit_faq(user: User, req: Req) -> Reply {
    let current = find(&req, "faqs")
        .await?
        .ok_or(ApiError::NotFound("FAQ not found"))?;
    if current["userId"] != user.id.as_str() && !user.is_admin() {
        return Err(ApiError::forbidden("Not authorized to update this FAQ"));
    }
    let fields = json!({
        "question": or_current(&req, "question", &current["question"]),
        "answer": or_current(&req, "answer", &current["answer"]),
    });
    let id = req.param("id");
    let faq = db::update(&req.app.db, "faqs", id, &fields)
        .await?
        .unwrap_or_default();
    let copy = json!({ "question": faq["question"], "answer": faq["answer"] });
    let tours = update_copies(&req.app, "faqs", "faqId", id, copy).await?;
    ok(
        json!({ "faqs": faq, "toursUpdated": tours }),
        "FAQ updated successfully",
    )
}

async fn remove_faq(user: User, req: Req) -> Reply {
    remove_one(
        &user,
        &req,
        "faqs",
        "FAQ not found",
        "Not authorized to delete this FAQ",
    )
    .await
}

async fn remove_one(
    user: &User,
    req: &Req,
    table: &str,
    unknown: &'static str,
    refused: &'static str,
) -> Reply {
    let current = find(req, table).await?.ok_or(ApiError::NotFound(unknown))?;
    if current["userId"] != user.id.as_str() && !user.is_admin() {
        return Err(ApiError::forbidden(refused));
    }
    let sql = format!("delete from {table} where id = $1");
    sqlx::query(AssertSqlSafe(sql))
        .bind(req.param("id"))
        .execute(&req.app.db)
        .await?;
    no_content()
}

async fn remove_faqs(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let problems = ("FAQ not found", "Not authorized to delete this FAQ");
    let (success, failed) = remove_many(&user, &req, "faqs", problems).await?;
    ok(
        json!({ "success": success, "failed": failed }),
        "Bulk delete operation completed",
    )
}

async fn all_facts(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let (items, total) = page_of(&req, "facts").await?;
    let items: Vec<Value> = items.into_iter().map(shaped).collect();
    req.page()
        .reply(&items, total, "Facts retrieved successfully")
}

async fn user_facts(user: User, req: Req) -> Reply {
    user.owns(req.param("user_id"))?;
    let items: Vec<Value> = of_user(&req, "facts")
        .await?
        .into_iter()
        .map(shaped)
        .collect();
    ok(items, "Facts retrieved successfully")
}

async fn fact(user: User, req: Req) -> Reply {
    let fact = find(&req, "facts")
        .await?
        .ok_or(ApiError::NotFound("Fact not found"))?;
    if fact["userId"] != user.id.as_str() && !user.is_admin() {
        return Err(ApiError::forbidden("Not authorized to view this fact"));
    }
    ok(
        json!({ "fact": shaped(fact) }),
        "Fact retrieved successfully",
    )
}

async fn add_fact(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let (name, kind) = (req.field("name"), req.field("field_type"));
    if !is_truthy(name) || !is_truthy(kind) {
        return Err(required("name", "name and field_type are required"));
    }
    let fields = json!({
        "userId": user.id,
        "name": name,
        "fieldType": kind,
        "value": or_current(&req, "value", &json!([])),
        "icon": req.field("icon"),
    });
    created(
        shaped(db::insert(&req.app.db, "facts", &fields).await?),
        "Fact created successfully",
    )
}

async fn edit_fact(user: User, req: Req) -> Reply {
    let current = find(&req, "facts")
        .await?
        .ok_or(ApiError::NotFound("Fact not found"))?;
    if current["userId"] != user.id.as_str() && !user.is_admin() {
        return Err(ApiError::forbidden("Not authorized to update this Fact"));
    }
    let fields = json!({
        "name": or_current(&req, "name", &current["name"]),
        "fieldType": or_current(&req, "field_type", &current["fieldType"]),
        "value": or_current(&req, "value", &current["value"]),
        "icon": or_current(&req, "icon", &current["icon"]),
    });
    let id = req.param("id");
    let fact = db::update(&req.app.db, "facts", id, &fields)
        .await?
        .unwrap_or_default();
    let copy =
        json!({ "title": fact["name"], "icon": fact["icon"], "field_type": fact["fieldType"] });
    let tours = update_copies(&req.app, "facts", "factId", id, copy).await?;
    ok(
        json!({ "facts": shaped(fact), "toursUpdated": tours }),
        "Fact updated successfully",
    )
}

async fn remove_fact(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    remove_one(
        &user,
        &req,
        "facts",
        "Facts not found",
        "Not authorized to delete this facts",
    )
    .await
}

async fn remove_facts(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let (success, failed) =
        remove_many(&user, &req, "facts", ("Not found", "Not authorized")).await?;
    if success.is_empty() && failed.iter().all(|entry| entry["error"] == "Not found") {
        return Err(ApiError::NotFound("No facts found with provided IDs"));
    }
    ok(
        json!({ "success": success, "failed": failed }),
        "Bulk delete operation completed",
    )
}
