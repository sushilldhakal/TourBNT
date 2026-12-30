//! Business listings (`/business-partners`): applications, approval, capacity, unit types and the
//! requests tours send them.

use axum::{
    Router,
    extract::DefaultBodyLimit,
    http::StatusCode,
    routing::{delete, get, patch, post, put},
};
use chrono::NaiveDate;
use serde_json::{Map, Value, json};
use sqlx::AssertSqlSafe;

use crate::{
    app::{App, AppState},
    auth::{User, Viewer},
    db,
    http::{self, Reply, Req, Uploads, created, invalid, no_content, ok, refuse},
    json::{is_truthy, str},
    notify::{self, Note},
    open_slots,
    reply::{self, ApiError, FieldError},
    storage,
    suppliers::{self, LIVE, TAKEN},
    users,
};

const TABLE: &str = "business_partners";
const UNIT_TYPES: &str = "business_partner_unit_types";
const TYPES: [&str; 6] = [
    "guide",
    "hotel",
    "guesthouse",
    "restaurant",
    "transport",
    "advertiser",
];
const PAPERS: Uploads = Uploads {
    fields: &[
        ("businessRegistration", 3),
        ("taxRegistration", 3),
        ("idVerification", 3),
        ("businessLicense", 3),
        ("other", 5),
        ("logo", 1),
        ("coverImage", 1),
    ],
    types: &["image/jpeg", "image/png", "application/pdf"],
    max_bytes: 10 << 20,
    refusal: "Invalid file type. Only JPEG, PNG, and PDF files are allowed or file extension does not match",
};
/// The longest stretch an inventory is worked out for.
const MOST_DAYS: i64 = 731;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(search).post(apply))
        .route("/me", get(mine))
        .route("/pending", get(applications))
        .route("/application-counts", get(counts))
        .route("/slug/{slug}", get(by_slug))
        .route(
            "/{business_partner_id}",
            get(one).patch(edit).delete(remove),
        )
        .route("/{business_partner_id}/targeting", patch(target))
        .route("/{business_partner_id}/approve", patch(approve))
        .route("/{business_partner_id}/reject", patch(reject))
        .route("/{business_partner_id}/tours", get(tours))
        .route(
            "/{business_partner_id}/capacity",
            get(capacity).patch(set_capacity),
        )
        .route("/{business_partner_id}/capacity/available", get(left_on))
        .route("/{business_partner_id}/capacity/overrides", get(overrides))
        .route(
            "/{business_partner_id}/capacity/overrides/{date}",
            put(set_override),
        )
        .route("/{business_partner_id}/requests", get(requests))
        .route(
            "/{business_partner_id}/requests/{request_id}",
            patch(answer),
        )
        .route(
            "/{business_partner_id}/requests/{request_id}/withdraw",
            post(open_slots::withdraw),
        )
        .route(
            "/{business_partner_id}/open-slots",
            get(open_slots::for_partner),
        )
        .route(
            "/{business_partner_id}/open-slots/{link_id}/apply",
            post(open_slots::apply),
        )
        .route(
            "/{business_partner_id}/withdrawal-status",
            get(open_slots::withdrawal_status),
        )
        .route(
            "/{business_partner_id}/withdrawal-evidence",
            post(open_slots::explain),
        )
        .route(
            "/{business_partner_id}/unit-types",
            get(unit_types).post(add_unit_type),
        )
        .route(
            "/{business_partner_id}/unit-types/{unit_type_id}",
            patch(edit_unit_type).delete(remove_unit_type),
        )
        .route(
            "/{business_partner_id}/unit-types/{unit_type_id}/inventory",
            get(inventory),
        )
        .route(
            "/{business_partner_id}/unit-types/{unit_type_id}/blocks",
            get(blocks),
        )
        .route(
            "/{business_partner_id}/unit-types/{unit_type_id}/blocks/{date}",
            put(set_block),
        )
        .route(
            "/{business_partner_id}/availability-blocks",
            get(busy_times).post(add_busy_time),
        )
        .route(
            "/{business_partner_id}/availability-blocks/{block_id}",
            delete(remove_busy_time),
        )
        // Five kinds of papers of up to 10 MB each.
        .layer(DefaultBodyLimit::max(100 << 20))
}

fn id(req: &Req) -> &str {
    req.param("business_partner_id")
}

async fn find(req: &Req) -> Result<Value, ApiError> {
    let partner = db::find(&req.app.db, TABLE, id(req)).await?;
    partner.ok_or(ApiError::NotFound("Business not found"))
}

fn is_owner(user: &User, partner: &Value) -> bool {
    user.is_admin() || partner["ownerId"] == user.id.as_str()
}

/// Refuses anyone but the business's owner and admins. A missing business is refused the same way.
pub async fn may_see(
    app: &App,
    user: &User,
    id: &str,
    refusal: &'static str,
) -> Result<(), ApiError> {
    let owned = "select exists (select 1 from business_partners where id = $1 and owner_id = $2)";
    let query = sqlx::query_scalar(owned).bind(id).bind(&user.id);
    if user.is_admin() || query.fetch_one(&app.db).await? {
        return Ok(());
    }
    Err(ApiError::forbidden(refusal))
}

/// Adds each business's papers and the places it serves besides its own.
async fn with_papers(app: &App, mut partners: Vec<Value>) -> Result<Vec<Value>, ApiError> {
    for partner in &mut partners {
        let id = str(&partner["id"]).to_owned();
        let papers = sqlx::query("select * from business_documents where business_partner_id = $1");
        let places: Vec<String> = sqlx::query_scalar(
            "select destination_id from business_partner_destinations where business_partner_id = $1 and destination_id is distinct from $2",
        )
        .bind(&id)
        .bind(partner["destinationId"].as_str())
        .fetch_all(&app.db)
        .await?;
        partner["documents"] = db::all(&app.db, papers.bind(&id)).await?.into();
        partner["serviceDestinationIds"] = places.into();
    }
    Ok(partners)
}

async fn full(app: &App, partner: Value) -> Result<Value, ApiError> {
    Ok(with_papers(app, vec![partner]).await?.remove(0))
}

/// The logo and cover photo are shown on the public listing; everything else sent is a private paper.
const PHOTOS: [&str; 2] = ["logo", "coverImage"];

fn uploads(req: &Req) -> Result<Vec<&http::Upload>, ApiError> {
    let files = req.uploads(&PAPERS)?;
    let mut photos = files.iter().filter(|file| PHOTOS.contains(&&*file.field));
    if photos.any(|photo| !photo.mime.starts_with("image/")) {
        return Err(ApiError::bad("Choose a JPG or PNG photo"));
    }
    Ok(files)
}

/// Saves the logo and cover photo, and returns their public addresses.
async fn save_photos(req: &Req, files: &[&http::Upload]) -> Result<Map<String, Value>, ApiError> {
    let mut saved = Map::new();
    let photos = files.iter().filter(|file| PHOTOS.contains(&&*file.field));
    for photo in photos {
        let stored = storage::save(&req.app, "business-photos", photo).await?;
        saved.insert(photo.field.to_string(), stored.url.into());
    }
    Ok(saved)
}

/// Saves the papers sent with an application or an edit.
async fn save_papers(req: &Req, partner: &Value, papers: &[&http::Upload]) -> Result<(), ApiError> {
    for paper in papers.iter().filter(|file| !PHOTOS.contains(&&*file.field)) {
        let stored = storage::save(&req.app, "admin/business-documents", paper).await?;
        let fields = json!({ "businessPartnerId": partner["id"], "docType": paper.field, "url": stored.url,
            "publicId": stored.key, "originalFilename": paper.name });
        db::insert(&req.app.db, "business_documents", &fields).await?;
    }
    Ok(())
}

/// A field that forms send as JSON text. `fallback` stands in for unreadable text.
fn object(value: &Value, fallback: &Value) -> Value {
    match value {
        Value::Null => fallback.clone(),
        Value::String(text) if text.is_empty() => fallback.clone(),
        Value::String(text) => serde_json::from_str(text).unwrap_or_else(|_| fallback.clone()),
        other => other.clone(),
    }
}

/// `Snow Lion Lodge!` becomes `snow-lion-lodge`.
fn slug(name: &str) -> String {
    let name = name.to_lowercase();
    let kept = name
        .chars()
        .filter(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c.is_whitespace() || *c == '-');
    let kept: String = kept.collect();
    let words = kept.split(|c: char| c.is_whitespace() || c == '-');
    words
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join("-")
}

async fn free_slug(app: &App, name: &str) -> Result<String, ApiError> {
    let base = Some(slug(name)).filter(|slug| !slug.is_empty());
    let base = base.unwrap_or_else(|| "business".to_owned());
    let taken: Vec<String> = sqlx::query_scalar(
        "select slug from business_partners where slug = $1 or left(slug, length($1) + 1) = $1 || '-'",
    )
    .bind(&base)
    .fetch_all(&app.db)
    .await?;
    let mut numbered = (2..).map(|number| format!("{base}-{number}"));
    if !taken.contains(&base) {
        return Ok(base);
    }
    Ok(numbered.find(|slug| !taken.contains(slug)).unwrap_or(base))
}

/// Operators look for suppliers by place, so a business without one is never found. An advertiser
/// picks the places for each campaign instead.
async fn check_place(app: &App, kind: &Value, place: &Value) -> Result<(), ApiError> {
    if !is_truthy(place) {
        if kind == "advertiser" {
            return Ok(());
        }
        return Err(invalid(
            "destinationId",
            "Choose the destination your business is in",
        ));
    }
    let known = "select exists (select 1 from global_destinations where id = $1 and deleted_at is null and approval_status <> 'rejected')";
    let query = sqlx::query_scalar(known).bind(http::text(place));
    if query.fetch_one(&app.db).await? {
        return Ok(());
    }
    Err(invalid("destinationId", "Unknown destination"))
}

async fn apply(user: User, req: Req) -> Reply {
    let papers = uploads(&req)?;
    if !req
        .field("type")
        .as_str()
        .is_some_and(|kind| TYPES.contains(&kind))
    {
        return Err(invalid(
            "type",
            "type must be one of: guide, hotel, guesthouse, restaurant, transport, advertiser",
        ));
    }
    let name = req.field("name");
    if !is_truthy(name) {
        return Err(invalid("name", "name is required"));
    }
    check_place(&req.app, req.field("type"), req.field("destinationId")).await?;
    let mut fields = json!({
        "ownerId": user.id, "type": req.field("type"), "name": name, "slug": free_slug(&req.app, &http::text(name)).await?,
        "description": req.field("description"), "email": req.field("email"), "phone": req.field("phone"), "website": req.field("website"),
        "address": object(req.field("address"), &Value::Null), "destinationId": http::or_null(req.field("destinationId")),
        "details": object(req.field("details"), &Value::Null),
    });
    for (name, address) in save_photos(&req, &papers).await? {
        fields[name] = address;
    }
    let partner = db::insert(&req.app.db, TABLE, &fields).await?;
    save_papers(&req, &partner, &papers).await?;
    created(
        full(&req.app, partner).await?,
        "Business application submitted successfully. It will be reviewed by our team.",
    )
}

async fn mine(user: User, req: Req) -> Reply {
    let query =
        sqlx::query("select * from business_partners where owner_id = $1 order by created_at desc");
    let partners = db::all(&req.app.db, query.bind(&user.id)).await?;
    ok(
        with_papers(&req.app, partners).await?,
        "Your business listings retrieved successfully",
    )
}

async fn one(viewer: Option<Viewer>, req: Req) -> Reply {
    let partner = find(&req).await?;
    let manages =
        viewer.is_some_and(|viewer| viewer.is_admin || partner["ownerId"] == viewer.id.as_str());
    if !manages && !(partner["approvalStatus"] == "approved" && partner["isActive"] == true) {
        return Err(ApiError::forbidden("Not authorized to view this business"));
    }
    let mut partner = full(&req.app, partner).await?;
    if let (false, Some(fields)) = (manages, partner.as_object_mut()) {
        fields.shift_remove("documents");
    }
    ok(partner, "Business retrieved successfully")
}

async fn by_slug(req: Req) -> Reply {
    let query = sqlx::query(
        "select * from business_partners where slug = $1 and approval_status = 'approved' and is_active",
    );
    let partner = db::first(&req.app.db, query.bind(req.param("slug"))).await?;
    let partner = partner.ok_or(ApiError::NotFound("Business not found"))?;
    sqlx::query("update business_partners set views = views + 1 where id = $1")
        .bind(str(&partner["id"]))
        .execute(&req.app.db)
        .await?;
    ok(partner, "Business retrieved successfully")
}

async fn search(req: Req) -> Reply {
    let (page, app) = (req.page(), &req.app);
    let text = |name: &str| req.query.text(name).filter(|text| !text.is_empty());
    let types: Vec<&str> = text("type")
        .unwrap_or_default()
        .split(',')
        .map(|text| text.trim())
        .filter(|kind| TYPES.contains(kind))
        .collect();
    let wanted = "from business_partners p where approval_status = 'approved' and is_active \
        and (cardinality($1::text[]) = 0 or type::text = any($1)) \
        and ($2::text is null or destination_id = $2 or exists (select 1 from business_partner_destinations d where d.business_partner_id = p.id and d.destination_id = $2)) \
        and ($3::text is null or name ilike $3) \
        and ($4::text is null or exists (select 1 from business_partner_categories c where c.business_partner_id = p.id and c.category_id = $4))";
    let name = text("q").map(http::contains);
    let with = |sql: String| {
        let query = sqlx::query(AssertSqlSafe(sql));
        let query = query.bind(types.clone()).bind(text("destinationId"));
        query.bind(name.clone()).bind(text("categoryId"))
    };
    let rows = with(format!(
        "select * {wanted} order by average_rating desc, id limit $5 offset $6"
    ));
    let (items, total) = tokio::try_join!(
        db::all(&app.db, rows.bind(page.limit).bind(page.offset())),
        db::count(&app.db, with(format!("select count(*) {wanted}"))),
    )?;
    page.reply(&items, total, "Businesses retrieved successfully")
}

async fn edit(user: User, req: Req) -> Reply {
    let papers = uploads(&req)?;
    let old = find(&req).await?;
    if !is_owner(&user, &old) {
        return Err(ApiError::forbidden(
            "Not authorized to update this business",
        ));
    }
    let mut fields = Map::new();
    for name in [
        "name",
        "description",
        "email",
        "phone",
        "website",
        "logo",
        "coverImage",
    ] {
        if let Some(value) = req.sent(name).filter(|value| !value.is_null()) {
            fields.insert(name.into(), value.clone());
        }
    }
    for name in ["address", "details"] {
        if let Some(value) = req.sent(name) {
            fields.insert(name.into(), object(value, &old[name]));
        }
    }
    if let Some(place) = req.sent("destinationId") {
        // The saved place may have been turned down since; the rest can still be edited.
        if *place != old["destinationId"] {
            check_place(&req.app, &old["type"], place).await?;
        }
        fields.insert("destinationId".into(), http::or_null(place));
    }
    if let Some(active) = req.sent("isActive") {
        let active = *active == json!(true) || *active == "true";
        fields.insert("isActive".into(), active.into());
    }
    fields.extend(save_photos(&req, &papers).await?);
    // Correcting a rejected application sends it in again.
    if old["approvalStatus"] == "rejected" && !user.is_admin() {
        fields.insert("approvalStatus".into(), "pending".into());
        fields.insert("submittedAt".into(), http::now().into());
        for name in [
            "rejectionReason",
            "rejectedBy",
            "rejectedAt",
            "approvalHoldReason",
        ] {
            fields.insert(name.into(), Value::Null);
        }
    }
    let app = &req.app;
    let saved = db::update(&app.db, TABLE, id(&req), &Value::Object(fields)).await?;
    let saved = saved.ok_or(ApiError::NotFound("Business not found"))?;
    // A guesthouse is in one place only.
    if saved["type"] == "guesthouse" && req.sent("destinationId").is_some() {
        sqlx::query("delete from business_partner_destinations where business_partner_id = $1")
            .bind(id(&req))
            .execute(&app.db)
            .await?;
    }
    app.invalidate_partner(id(&req), None).await;
    save_papers(&req, &saved, &papers).await?;
    ok(full(app, saved).await?, "Business updated successfully")
}

/// Which categories and places the business wants to be shown for.
async fn target(user: User, req: Req) -> Reply {
    let partner = find(&req).await?;
    if !is_owner(&user, &partner) {
        return Err(ApiError::forbidden(
            "Not authorized to update this business",
        ));
    }
    let ids = |name: &str| -> Option<Vec<String>> {
        Some(req.field(name).as_array()?.iter().map(http::text).collect())
    };
    let places = ids("destinationIds");
    if partner["type"] == "guesthouse"
        && places
            .iter()
            .flatten()
            .any(|place| partner["destinationId"] != place.as_str())
    {
        return Err(ApiError::Validation {
            message: "A guesthouse serves one destination",
            errors: vec![FieldError {
                field: "destinationIds",
                message: "Guesthouses can only be in one destination. Change the location instead.",
            }],
        });
    }
    let mut tx = req.app.db.begin().await?;
    for (table, column, ids) in [
        (
            "business_partner_categories",
            "category_id",
            ids("categoryIds"),
        ),
        ("business_partner_destinations", "destination_id", places),
    ] {
        let Some(ids) = ids else { continue };
        let clear = format!("delete from {table} where business_partner_id = $1");
        sqlx::query(AssertSqlSafe(clear))
            .bind(id(&req))
            .execute(&mut *tx)
            .await?;
        let fill = format!(
            "insert into {table} (business_partner_id, {column}) select distinct $1, unnest($2::text[])"
        );
        sqlx::query(AssertSqlSafe(fill))
            .bind(id(&req))
            .bind(ids)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    let categories = sqlx::query(
        "select c.* from business_partner_categories b join global_categories c on c.id = b.category_id where b.business_partner_id = $1",
    );
    let places = sqlx::query(
        "select d.* from business_partner_destinations b join global_destinations d on d.id = b.destination_id where b.business_partner_id = $1",
    );
    let chosen = json!({
        "categories": db::all(&req.app.db, categories.bind(id(&req))).await?,
        "destinations": db::all(&req.app.db, places.bind(id(&req))).await?,
    });
    ok(chosen, "Targeting preferences updated successfully")
}

async fn applications(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let page = req.page();
    let status = match req.query.text("status") {
        Some("all") => None,
        Some(status @ ("approved" | "rejected")) => Some(status),
        _ => Some("pending"),
    };
    let kind = req.query.text("type").filter(|kind| TYPES.contains(kind));
    let name = req
        .query
        .text("q")
        .map(|text| text.trim())
        .filter(|q| !q.is_empty());
    let name = name.map(http::contains);
    let wanted = "from business_partners where ($1::text is null or approval_status::text = $1) \
        and ($2::text is null or type::text = $2) and ($3::text is null or name ilike $3)";
    let with = |sql: String| {
        let query = sqlx::query(AssertSqlSafe(sql)).bind(status).bind(kind);
        query.bind(name.clone())
    };
    let rows = with(format!(
        "select * {wanted} order by submitted_at desc, id limit $4 offset $5"
    ));
    let app = &req.app;
    let items = db::all(&app.db, rows.bind(page.limit).bind(page.offset())).await?;
    let total = db::count(&app.db, with(format!("select count(*) {wanted}"))).await?;
    page.reply(
        &with_papers(app, items).await?,
        total,
        "Business applications retrieved successfully",
    )
}

async fn counts(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let rows: Vec<(String, String, i64)> = sqlx::query_as(
        "select type::text, approval_status::text, count(*) from business_partners group by 1, 2",
    )
    .fetch_all(&req.app.db)
    .await?;
    let mut by_type = Map::new();
    for (kind, status, count) in rows {
        let counts = by_type
            .entry(kind)
            .or_insert_with(|| json!({ "pending": 0, "approved": 0, "rejected": 0 }));
        counts[status] = count.into();
    }
    ok(
        json!({ "byType": by_type }),
        "Application counts retrieved successfully",
    )
}

async fn approve(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let app = &req.app;
    let partner = find(&req).await?;
    if partner["approvalStatus"] == "approved" {
        return Err(ApiError::bad("Business is already approved"));
    }
    let fields = json!({ "isApproved": true, "approvalStatus": "approved", "approvedBy": user.id, "approvedAt": http::now(),
        "rejectedBy": null, "rejectedAt": null, "rejectionReason": null, "approvalHoldReason": null });
    let saved = db::update(&app.db, TABLE, id(&req), &fields).await?;
    app.invalidate_partner(id(&req), None).await;
    let (owner, name) = (str(&partner["ownerId"]), str(&partner["name"]));
    let account = users::find(app, owner).await?;
    if !matches!(str(&account["role"]), "admin" | "seller") {
        users::save(app, owner, &json!({ "role": partner["type"] })).await?;
    }
    users::media_folder(app, owner, Some(name.to_owned())).await?;
    notify::send(
        app,
        Note {
            to: owner,
            from: Some(&user.id),
            kind: "business_partner_approved",
            title: "Business Application Approved",
            message: format!(
                "Congratulations! Your business \"{name}\" has been approved and is now live on the platform."
            ),
            data: json!({ "businessPartnerId": partner["id"], "businessName": name }),
        },
    )
    .await;
    ok(saved.unwrap_or_default(), "Business approved successfully")
}

async fn reject(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let reason = req.field("reason");
    if !is_truthy(reason) {
        return Err(invalid("reason", "Rejection reason is required"));
    }
    let app = &req.app;
    let partner = find(&req).await?;
    let fields = json!({ "isApproved": false, "approvalStatus": "rejected", "rejectedBy": user.id, "rejectedAt": http::now(),
        "rejectionReason": reason, "approvedBy": null, "approvedAt": null, "approvalHoldReason": null });
    let saved = db::update(&app.db, TABLE, id(&req), &fields).await?;
    app.invalidate_partner(id(&req), None).await;
    let name = str(&partner["name"]);
    notify::send(
        app,
        Note {
            to: str(&partner["ownerId"]),
            from: Some(&user.id),
            kind: "business_partner_rejected",
            title: "Business Application Rejected",
            message: format!(
                "Your business application \"{name}\" has been rejected. Reason: {}",
                http::text(reason)
            ),
            data: json!({ "businessPartnerId": partner["id"], "businessName": name, "rejectionReason": reason }),
        },
    )
    .await;
    ok(saved.unwrap_or_default(), "Business rejected")
}

async fn remove(user: User, req: Req) -> Reply {
    let partner = find(&req).await?;
    if !is_owner(&user, &partner) {
        return Err(ApiError::forbidden(
            "Not authorized to delete this business",
        ));
    }
    let app = &req.app;
    let papers: Vec<String> = sqlx::query_scalar(
        "select public_id from business_documents where business_partner_id = $1 and public_id <> ''",
    )
    .bind(id(&req))
    .fetch_all(&app.db)
    .await?;
    let tours: Vec<String> = sqlx::query_scalar(
        "select distinct tour_id from tour_itinerary_partners where business_partner_id = $1",
    )
    .bind(id(&req))
    .fetch_all(&app.db)
    .await?;
    sqlx::query("delete from business_partners where id = $1")
        .bind(id(&req))
        .execute(&app.db)
        .await?;
    app.invalidate_partner(id(&req), Some(tours)).await;
    if let Err(error) = storage::remove(app, &papers).await {
        tracing::error!(?error, "papers of a deleted business not removed");
    }
    no_content()
}

async fn tours(req: Req) -> Reply {
    let query = sqlx::query(
        "select id, title, code, cover_image, price, average_rating from tours where tour_status = 'Published' \
         and id in (select tour_id from tour_itinerary_partners where business_partner_id = $1) order by average_rating desc",
    );
    ok(
        db::all(&req.app.db, query.bind(id(&req))).await?,
        "Tours retrieved successfully",
    )
}

// Capacity

const NOT_NEGATIVE: &str = "Must be a whole number of 0 or more";

/// A number field that may be left out.
fn amount(req: &Req, name: &'static str) -> Result<Option<Value>, ApiError> {
    match req.sent(name) {
        None => Ok(None),
        Some(value) if value.as_f64().is_some_and(|value| value >= 0.0) => Ok(Some(value.clone())),
        Some(_) => Err(invalid(name, NOT_NEGATIVE)),
    }
}

fn whole(value: &Value) -> Result<i32, ApiError> {
    let whole = value.as_i64().and_then(|value| i32::try_from(value).ok());
    whole.ok_or_else(|| ApiError::bad("Send a whole number"))
}

async fn capacity(user: User, req: Req) -> Reply {
    let partner = find(&req).await?;
    if !is_owner(&user, &partner) {
        return Err(ApiError::forbidden(
            "Not authorized to view this business's capacity",
        ));
    }
    let query =
        sqlx::query("select * from business_partner_capacity where business_partner_id = $1");
    let saved = db::first(&req.app.db, query.bind(id(&req))).await?;
    let unit = match str(&partner["type"]) {
        "hotel" | "guesthouse" => "room",
        "restaurant" | "transport" => "seat",
        "guide" => "slot",
        _ => "unit",
    };
    let usual =
        json!({ "businessPartnerId": partner["id"], "unitLabel": unit, "defaultDailyCapacity": 0 });
    ok(saved.unwrap_or(usual), "Capacity retrieved successfully")
}

async fn set_capacity(user: User, req: Req) -> Reply {
    let refusal = "Not authorized to update this business's capacity";
    may_see(&req.app, &user, id(&req), refusal).await?;
    let daily = amount(&req, "defaultDailyCapacity")?;
    let daily = daily.as_ref().map(whole).transpose()?;
    let query = sqlx::query(
        "insert into business_partner_capacity as c (business_partner_id, unit_label, default_daily_capacity) \
         values ($1, coalesce(nullif($2, ''), 'unit'), coalesce($3, 0)) on conflict (business_partner_id) do update \
         set unit_label = coalesce($2, c.unit_label), default_daily_capacity = coalesce($3, c.default_daily_capacity), updated_at = now() returning *",
    );
    let query = query.bind(id(&req)).bind(req.field("unitLabel").as_str());
    ok(
        db::one(&req.app.db, query.bind(daily)).await?,
        "Capacity updated successfully",
    )
}

async fn overrides(user: User, req: Req) -> Reply {
    let refusal = "Not authorized to view this business's capacity";
    may_see(&req.app, &user, id(&req), refusal).await?;
    let query = sqlx::query(
        "select * from business_partner_capacity_overrides where business_partner_id = $1 order by date",
    );
    ok(
        db::all(&req.app.db, query.bind(id(&req))).await?,
        "Capacity overrides retrieved successfully",
    )
}

/// A date in the address or the query.
fn day(text: &str) -> Result<NaiveDate, ApiError> {
    let day = text.get(..10).unwrap_or(text).parse();
    day.map_err(|_| ApiError::bad("Dates must be YYYY-MM-DD"))
}

async fn set_override(user: User, req: Req) -> Reply {
    let refusal = "Not authorized to update this business's capacity";
    may_see(&req.app, &user, id(&req), refusal).await?;
    let capacity = amount(&req, "capacity")?.ok_or_else(|| invalid("capacity", NOT_NEGATIVE))?;
    let query = sqlx::query(
        "insert into business_partner_capacity_overrides (business_partner_id, date, capacity) values ($1, $2, $3) \
         on conflict (business_partner_id, date) do update set capacity = excluded.capacity, updated_at = now() returning *",
    );
    let query = query.bind(id(&req)).bind(day(req.param("date"))?);
    ok(
        db::one(&req.app.db, query.bind(whole(&capacity)?)).await?,
        "Capacity override saved successfully",
    )
}

async fn left_on(user: User, req: Req) -> Reply {
    let refusal = "Not authorized to view this business's capacity";
    may_see(&req.app, &user, id(&req), refusal).await?;
    let text = |name: &str| req.query.text(name).filter(|text| !text.is_empty());
    let date = text("date").ok_or_else(|| invalid("date", "date is required"))?;
    let on = day(date)?.to_string();
    let left = suppliers::left(&req.app, id(&req), &on, None, text("unitTypeId")).await?;
    ok(
        json!({ "date": date, "available": left }),
        "Available capacity retrieved successfully",
    )
}

// Requests from tours

async fn requests(user: User, req: Req) -> Reply {
    let refusal = "Not authorized to view this business's requests";
    may_see(&req.app, &user, id(&req), refusal).await?;
    let page = req.page();
    let known = [
        "pending",
        "confirmed",
        "declined",
        "held",
        "countered",
        "expired",
    ];
    let status = req
        .query
        .text("status")
        .filter(|status| known.contains(status));
    let wanted = "from itinerary_partner_requests r join tours t on t.id = r.tour_id \
        where r.business_partner_id = $1 and ($2::text is null or r.status::text = $2)";
    let with = |sql: String| sqlx::query(AssertSqlSafe(sql)).bind(id(&req)).bind(status);
    let rows = with(format!(
        "select r.*, t.id as \"tour.id\", t.title as \"tour.title\" {wanted} order by r.service_date desc, r.id limit $3 offset $4"
    ));
    let (items, total) = tokio::try_join!(
        db::all(&req.app.db, rows.bind(page.limit).bind(page.offset())),
        db::count(&req.app.db, with(format!("select count(*) {wanted}"))),
    )?;
    page.reply(&items, total, "Itinerary requests retrieved successfully")
}

async fn answer(user: User, req: Req) -> Reply {
    let action = str(req.field("action"));
    if !["hold", "confirm", "decline", "counter"].contains(&action) {
        return Err(invalid(
            "action",
            "action must be \"hold\", \"confirm\", \"decline\", or \"counter\"",
        ));
    }
    let saved =
        suppliers::answer(&req.app, req.param("request_id"), &user, action, &req.body).await?;
    ok(saved, &format!("Request {action} applied successfully"))
}

// Unit types: rooms, vehicles and the like

async fn unit_types(_user: User, req: Req) -> Reply {
    let query = sqlx::query(
        "select * from business_partner_unit_types where business_partner_id = $1 and is_active order by sort_order",
    );
    ok(
        db::all(&req.app.db, query.bind(id(&req))).await?,
        "Unit types retrieved successfully",
    )
}

fn name_taken(error: sqlx::Error) -> ApiError {
    if ApiError::is_duplicate(&error) {
        return refuse(
            StatusCode::CONFLICT,
            "A room/unit type with this name already exists for this business.",
        );
    }
    error.into()
}

const UNIT_TYPE_REFUSAL: &str = "Not authorized to manage this business's unit types";

async fn add_unit_type(user: User, req: Req) -> Reply {
    may_see(&req.app, &user, id(&req), UNIT_TYPE_REFUSAL).await?;
    let name = req.trimmed("name");
    if name.is_empty() {
        return Err(invalid("name", "name is required"));
    }
    let units = amount(&req, "totalUnits")?.unwrap_or_else(|| 0.into());
    let fields = json!({ "businessPartnerId": id(&req), "name": name, "totalUnits": units,
        "description": http::or_null(req.field("description")), "defaultTime": http::or_null(req.field("defaultTime")) });
    let saved = db::insert(&req.app.db, UNIT_TYPES, &fields).await;
    created(saved.map_err(name_taken)?, "Unit type created successfully")
}

/// The unit type in the address, if it is this business's.
async fn unit_type(req: &Req) -> Result<Value, ApiError> {
    db::find(&req.app.db, UNIT_TYPES, req.param("unit_type_id"))
        .await?
        .filter(|unit| unit["businessPartnerId"] == id(req))
        .ok_or(ApiError::NotFound("Unit type not found"))
}

async fn edit_unit_type(user: User, req: Req) -> Reply {
    may_see(&req.app, &user, id(&req), UNIT_TYPE_REFUSAL).await?;
    unit_type(&req).await?;
    let mut fields = Map::new();
    if let Some(units) = amount(&req, "totalUnits")? {
        fields.insert("totalUnits".into(), units);
    }
    if req.sent("name").is_some() {
        fields.insert("name".into(), req.trimmed("name").into());
    }
    if let Some(active) = req.sent("isActive") {
        fields.insert("isActive".into(), active.clone());
    }
    for name in ["description", "defaultTime"] {
        if let Some(value) = req.sent(name) {
            fields.insert(name.into(), http::or_null(value));
        }
    }
    let (db, fields) = (&req.app.db, Value::Object(fields));
    let saved = db::update(db, UNIT_TYPES, req.param("unit_type_id"), &fields).await;
    ok(
        saved.map_err(name_taken)?.unwrap_or_default(),
        "Unit type updated successfully",
    )
}

async fn remove_unit_type(user: User, req: Req) -> Reply {
    may_see(&req.app, &user, id(&req), UNIT_TYPE_REFUSAL).await?;
    unit_type(&req).await?;
    let unit = req.param("unit_type_id");
    let (requests, links): (i64, i64) = sqlx::query_as(
        "select (select count(*) from itinerary_partner_requests where unit_type_id = $1 and status in ('pending', 'held', 'countered')), \
           (select count(*) from tour_itinerary_partners where unit_type_id = $1)",
    )
    .bind(unit)
    .fetch_one(&req.app.db)
    .await?;
    if requests > 0 || links > 0 {
        let message = format!(
            "Cannot delete — {requests} live request(s) and {links} itinerary link(s) still reference this unit type. Remove them first."
        );
        let body = json!({ "success": false, "message": message, "data": { "blocked": true, "liveRequestCount": requests, "linkCount": links } });
        return Ok(reply::value(StatusCode::CONFLICT, &body));
    }
    sqlx::query("delete from business_partner_unit_types where id = $1")
        .bind(unit)
        .execute(&req.app.db)
        .await?;
    ok(Value::Null, "Unit type deleted successfully")
}

const SEE_INVENTORY: &str = "Not authorized to view this business's inventory";

/// Per day: what there is, what is blocked by channel, what tours took, and what is left.
async fn inventory(user: User, req: Req) -> Reply {
    may_see(&req.app, &user, id(&req), SEE_INVENTORY).await?;
    let unit = unit_type(&req).await?;
    let text = |name: &str| req.query.text(name).filter(|text| !text.is_empty());
    let (Some(from), Some(to)) = (text("from"), text("to")) else {
        return Err(invalid("from/to", "from and to dates are required"));
    };
    let (from, to) = (day(from)?, day(to)?);
    if (to - from).num_days() > MOST_DAYS {
        return Err(invalid("from/to", "Choose at most two years"));
    }
    let sql = format!(
        "select d::date as date, coalesce((select jsonb_object_agg(channel, count) from (select channel, sum(blocked_count) as count \
             from business_partner_unit_type_blocks where unit_type_id = $1 and date = d::date group by channel) b), '{{}}') as channels, \
           coalesce((select sum({TAKEN}) from itinerary_partner_requests where unit_type_id = $1 and service_date = d::date and status in {LIVE}), 0)::int8 as reserved \
         from generate_series($2::date, $3::date, interval '1 day') d order by 1"
    );
    let query = sqlx::query(AssertSqlSafe(sql));
    let query = query.bind(str(&unit["id"])).bind(from).bind(to);
    let total = unit["totalUnits"].as_i64().unwrap_or(0);
    let days = db::all(&req.app.db, query).await?;
    let days: Vec<Value> = days
        .into_iter()
        .map(|day| {
            let channels = day["channels"].as_object().into_iter().flatten();
            let blocked: i64 = channels.filter_map(|(_, count)| count.as_i64()).sum();
            let reserved = day["reserved"].as_i64().unwrap_or(0);
            json!({ "date": day["date"], "total": total, "blocked": blocked, "blockedByChannel": day["channels"],
                "reservedByTourBnt": reserved, "occupied": blocked + reserved, "available": (total - blocked - reserved).max(0) })
        })
        .collect();
    ok(days, "Inventory retrieved successfully")
}

async fn set_block(user: User, req: Req) -> Reply {
    let refusal = "Not authorized to manage this business's inventory";
    may_see(&req.app, &user, id(&req), refusal).await?;
    unit_type(&req).await?;
    let channel = str(req.field("channel"));
    if !["direct", "private", "other", "maintenance"].contains(&channel) {
        return Err(invalid(
            "channel",
            "channel must be direct, private, other, or maintenance",
        ));
    }
    let count =
        amount(&req, "blockedCount")?.ok_or_else(|| invalid("blockedCount", NOT_NEGATIVE))?;
    let query = sqlx::query(
        "insert into business_partner_unit_type_blocks (unit_type_id, date, channel, blocked_count, notes) \
         values ($1, $2, $3::text::unit_block_channel, $4, nullif($5, '')) on conflict (unit_type_id, date, channel) \
         do update set blocked_count = excluded.blocked_count, notes = excluded.notes, updated_at = now() returning *",
    );
    let query = query
        .bind(req.param("unit_type_id"))
        .bind(day(req.param("date"))?)
        .bind(channel)
        .bind(whole(&count)?)
        .bind(req.field("notes").as_str());
    ok(
        db::one(&req.app.db, query).await?,
        "Block saved successfully",
    )
}

/// The `?date` to look at, if any.
fn asked_day(req: &Req) -> Result<Option<NaiveDate>, ApiError> {
    let date = req.query.text("date").filter(|date| !date.is_empty());
    date.map(day).transpose()
}

async fn blocks(user: User, req: Req) -> Reply {
    may_see(&req.app, &user, id(&req), SEE_INVENTORY).await?;
    unit_type(&req).await?;
    let query = sqlx::query(
        "select * from business_partner_unit_type_blocks where unit_type_id = $1 and ($2::date is null or date = $2)",
    );
    let query = query.bind(req.param("unit_type_id")).bind(asked_day(&req)?);
    ok(
        db::all(&req.app.db, query).await?,
        "Blocks retrieved successfully",
    )
}

// A guide's busy hours

const MANAGE_TIMES: &str = "Not authorized to manage this business's availability";

async fn busy_times(user: User, req: Req) -> Reply {
    let refusal = "Not authorized to view this business's availability";
    may_see(&req.app, &user, id(&req), refusal).await?;
    let query = sqlx::query(
        "select * from business_partner_availability_blocks where business_partner_id = $1 and ($2::date is null or date = $2) order by date",
    );
    ok(
        db::all(&req.app.db, query.bind(id(&req)).bind(asked_day(&req)?)).await?,
        "Availability blocks retrieved successfully",
    )
}

async fn add_busy_time(user: User, req: Req) -> Reply {
    may_see(&req.app, &user, id(&req), MANAGE_TIMES).await?;
    let [date, start, end] = ["date", "startTime", "endTime"].map(|name| str(req.field(name)));
    if date.is_empty() || start.is_empty() || end.is_empty() {
        return Err(invalid(
            "date/startTime/endTime",
            "date, startTime, and endTime are all required",
        ));
    }
    if start >= end {
        return Err(invalid("endTime", "endTime must be after startTime"));
    }
    let fields = json!({ "businessPartnerId": id(&req), "date": day(date)?.to_string(), "startTime": start, "endTime": end,
        "reason": http::or_null(req.field("reason")) });
    let saved = db::insert(&req.app.db, "business_partner_availability_blocks", &fields).await?;
    created(saved, "Availability block created successfully")
}

async fn remove_busy_time(user: User, req: Req) -> Reply {
    may_see(&req.app, &user, id(&req), MANAGE_TIMES).await?;
    let removed = sqlx::query(
        "delete from business_partner_availability_blocks where id = $1 and business_partner_id = $2",
    )
    .bind(req.param("block_id"))
    .bind(id(&req))
    .execute(&req.app.db)
    .await?;
    if removed.rows_affected() == 0 {
        return Err(ApiError::NotFound("Availability block not found"));
    }
    ok(Value::Null, "Availability block deleted successfully")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_become_addresses() {
        assert_eq!(slug("  Snow -- Lion's Lodge! "), "snow-lions-lodge");
        assert_eq!(slug("हिमाल"), "");
    }

    #[test]
    fn unreadable_text_keeps_what_was_there() {
        let old = json!({ "city": "Pokhara" });
        assert_eq!(object(&json!("{bad"), &old), old);
        assert_eq!(
            object(&json!("{\"city\":\"Lukla\"}"), &old),
            json!({ "city": "Lukla" })
        );
        assert_eq!(object(&json!({ "a": 1 }), &old), json!({ "a": 1 }));
    }
}
