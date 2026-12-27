//! `/gallery`: the pictures, videos and PDFs a seller has uploaded.

use axum::{Router, extract::DefaultBodyLimit, http::StatusCode, routing::get};
use serde_json::{Value, json};

use crate::{
    app::AppState,
    auth::User,
    db,
    http::{Page, Reply, Req, Uploads, created, ok, old, text},
    json::str,
    reply::{self, ApiError},
    storage, users,
};

const TABLE: &str = "media_assets";
const SELLERS: [&str; 2] = ["admin", "seller"];
/// A file may be 50 MB, as in Node. shortcut: files are held in memory, so one upload takes two of the
/// largest, not thirty; write them to disk first if sellers need more at once.
const LARGEST_FORM: usize = 110 << 20;
const FILES: Uploads = Uploads {
    fields: &[("imageList", 10), ("pdf", 10), ("video", 10)],
    types: &["image/jpeg", "image/png", "application/pdf", "video/mp4"],
    max_bytes: 50 << 20,
    refusal: "Invalid file type or file extension does not match MIME type",
};

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(list).post(add).delete(remove))
        .route("/{media_id}", get(detail).patch(edit))
        .layer(DefaultBodyLimit::max(LARGEST_FORM))
}

async fn detail(user: User, req: Req) -> Reply {
    let file = db::find(&req.app.db, TABLE, req.param("media_id")).await?;
    let file = file.ok_or(ApiError::NotFound("Image not found in gallery"))?;
    if !user.is_admin() && file["userId"] != *user.id {
        let refusal = json!({
            "error": "Access Denied", "message": "This image does not belong to you.", "code": "UNAUTHORIZED_MEDIA_ACCESS"
        });
        return Ok(reply::value(StatusCode::FORBIDDEN, &refusal));
    }
    let data = json!({
        "id": file["id"], "url": file["url"], "secure_url": file["secureUrl"], "description": file["description"], "title": file["title"],
        "tags": file["tags"], "uploadedAt": file["uploadedAt"], "asset_id": file["assetId"], "width": file["width"], "height": file["height"],
        "format": file["format"], "bytes": file["bytes"], "resource_type": file["resourceType"], "public_id": file["publicId"],
    });
    ok(data, "Media retrieved successfully")
}

async fn list(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let kind = match req.query.text("mediaType") {
        Some("images") => "image",
        Some("pdfs") => "pdf",
        Some("videos") => "video",
        _ => return Err(ApiError::bad("Invalid mediaType parameter")),
    };
    let number = |name, otherwise| {
        let number = req.query.integer(name).filter(|number| *number != 0);
        number.unwrap_or(otherwise)
    };
    let page = Page {
        page: number("page", 1).max(1),
        limit: number("limit", 10).clamp(1, 100),
    };
    let owner = (!user.is_admin()).then_some(&user.id);
    let rows = sqlx::query(
        "select * from media_assets where kind::text = $1 and ($2::text is null or user_id = $2) order by uploaded_at desc limit $3 offset $4",
    );
    let total = sqlx::query(
        "select count(*) from media_assets where kind::text = $1 and ($2::text is null or user_id = $2)",
    );
    let rows = rows
        .bind(kind)
        .bind(owner)
        .bind(page.limit)
        .bind(page.offset());
    let (rows, total) = tokio::try_join!(
        db::all(&req.app.db, rows),
        db::count(&req.app.db, total.bind(kind).bind(owner)),
    )?;
    page.reply(&rows, total, "Media retrieved successfully")
}

async fn add(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let app = &req.app;
    let files = req.uploads(&FILES)?;
    let own = users::media_folder(app, &user.id, None).await?;
    let mut saved = Vec::new();
    for (kind, field, folder) in [
        ("image", "imageList", "tour-cover"),
        ("pdf", "pdf", "tour-pdf"),
        ("video", "video", "tour-video"),
    ] {
        let folder = format!("tour-media/{own}/{folder}");
        for file in files.iter().filter(|file| file.field == field) {
            let stored = storage::save(app, &folder, file).await?;
            let row = json!({
                "userId": user.id, "kind": kind, "description": req.field("description"), "title": req.field("title"),
                "url": stored.url, "secureUrl": stored.url, "publicId": stored.key, "bytes": file.bytes.len(), "resourceType": kind,
                "format": file.name.rsplit('.').next(), "assetFolder": folder, "originalFilename": file.name,
            });
            saved.push(db::insert(&app.db, TABLE, &row).await?);
        }
    }
    created(json!({ "items": saved }), "Media uploaded successfully")
}

fn refused(status: StatusCode, code: &str, message: &str, req: &Req) -> ApiError {
    old(status, code, message, req)
}

async fn edit(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    if !matches!(req.query.text("mediaType"), Some("image" | "video" | "raw")) {
        let message = "Invalid media type";
        return Err(refused(
            StatusCode::BAD_REQUEST,
            "INVALID_MEDIA_TYPE",
            message,
            &req,
        ));
    }
    if !req.files.is_empty() {
        return Err(ApiError::bad("Unexpected field"));
    }
    let id = req.param("media_id");
    let file = db::find(&req.app.db, TABLE, id).await?;
    let file = file.filter(|file| user.is_admin() || file["userId"] == *user.id);
    let Some(file) = file else {
        let message = "Media not found";
        return Err(refused(
            StatusCode::NOT_FOUND,
            "MEDIA_NOT_FOUND",
            message,
            &req,
        ));
    };
    let or_old = |name: &str| match req.field(name) {
        Value::Null => &file[name],
        sent => sent,
    };
    let query = sqlx::query(
        "update media_assets set description = $2, title = $3, tags = $4 where id = $1 returning *",
    );
    let words = |name| {
        Some(or_old(name))
            .filter(|value| !value.is_null())
            .map(text)
    };
    let query = query
        .bind(id)
        .bind(words("description"))
        .bind(words("title"))
        .bind(or_old("tags"));
    ok(
        db::one(&req.app.db, query).await?,
        "Media updated successfully",
    )
}

async fn remove(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let app = &req.app;
    let bad = |code, message| refused(StatusCode::BAD_REQUEST, code, message, &req);
    let ids = req
        .field("imageIds")
        .as_array()
        .filter(|ids| !ids.is_empty());
    let ids = ids.ok_or_else(|| bad("INVALID_REQUEST", "imageIds array is required"))?;
    let (kind, name) = match str(req.field("mediaType")) {
        "images" => ("image", "Images"),
        "videos" => ("video", "Videos"),
        "PDF" => ("pdf", "PDF"),
        _ => return Err(bad("INVALID_MEDIA_TYPE", "Invalid media type")),
    };
    let ids: Vec<String> = ids.iter().map(text).collect();
    let files: Vec<(String, String)> = sqlx::query_as(
        "select id, public_id from media_assets where kind::text = $1 and public_id = any($2) and ($3 or user_id = $4)",
    )
    .bind(kind)
    .bind(ids)
    .bind(user.is_admin())
    .bind(&user.id)
    .fetch_all(&app.db)
    .await?;
    if files.is_empty() {
        let message = "No media found to delete";
        return Err(refused(
            StatusCode::NOT_FOUND,
            "MEDIA_NOT_FOUND",
            message,
            &req,
        ));
    }
    let (mut done, mut rows, mut failed) = (Vec::new(), Vec::new(), Vec::new());
    for (id, key) in files {
        match storage::remove(app, std::slice::from_ref(&key)).await {
            Ok(()) => {
                done.push(key);
                rows.push(id);
            }
            Err(_) => failed.push(json!({ "id": key, "error": "File storage did not answer" })),
        }
    }
    sqlx::query("delete from media_assets where id = any($1)")
        .bind(rows)
        .execute(&app.db)
        .await?;
    let data = json!({ "message": format!("{name} deletion completed"), "results": { "success": done, "failed": failed } });
    ok(data, "Media deletion completed")
}
