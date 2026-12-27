//! `GET /api/v1/health`, for uptime monitors. 503 only when the database is unreachable.

use std::time::Duration;

use axum::{
    extract::State,
    http::{HeaderValue, StatusCode, header},
    response::Response,
};
use serde_json::json;
use tokio::time::timeout;

use crate::{app::AppState, reply};

pub async fn health(State(app): State<AppState>) -> Response {
    let (db, redis) = tokio::join!(
        timeout(
            Duration::from_secs(3),
            sqlx::query("select 1").execute(&app.db)
        ),
        timeout(Duration::from_secs(2), app.cache.is_up()),
    );
    let db = matches!(db, Ok(Ok(_)));
    let redis = redis.unwrap_or(false);
    let (code, status) = match (db, redis) {
        (false, _) => (StatusCode::SERVICE_UNAVAILABLE, "down"),
        (true, false) => (StatusCode::OK, "degraded"),
        (true, true) => (StatusCode::OK, "ok"),
    };
    let uptime = app.started.elapsed().as_secs();
    let mut response = reply::value(
        code,
        &json!({ "status": status, "db": db, "redis": redis, "uptimeSeconds": uptime }),
    );
    response
        .headers_mut()
        .insert(header::CACHE_CONTROL, HeaderValue::from_static("no-store"));
    response
}
