//! JSON replies in the Node API's shape, with the same ETag handling as Express.

use std::borrow::Cow;

use axum::{
    http::{HeaderMap, StatusCode, header},
    response::{IntoResponse, Response},
};
use base64::{Engine, prelude::BASE64_STANDARD_NO_PAD};
use serde::Serialize;
use serde_json::{Value, json};
use sha1::{Digest, Sha1};
use sqlx::postgres::PgDatabaseError;

const JSON: &str = "application/json; charset=utf-8";

/// Why a request got no normal reply.
#[derive(Debug)]
pub enum ApiError {
    NotFound(&'static str),
    /// Any other refusal, with the message the visitor sees.
    Status(StatusCode, Cow<'static, str>),
    Validation {
        message: &'static str,
        errors: Vec<FieldError>,
    },
    Database(sqlx::Error),
    /// A finished reply in one of the older error shapes.
    Ready(Box<Response>),
    Encoding(serde_json::Error),
}

#[derive(Debug, PartialEq, Serialize)]
pub struct FieldError {
    pub field: &'static str,
    pub message: &'static str,
}

impl ApiError {
    pub fn status(status: StatusCode, message: impl Into<Cow<'static, str>>) -> Self {
        Self::Status(status, message.into())
    }
    pub fn bad(message: impl Into<Cow<'static, str>>) -> Self {
        Self::status(StatusCode::BAD_REQUEST, message)
    }
    pub fn unauthorized(message: impl Into<Cow<'static, str>>) -> Self {
        Self::status(StatusCode::UNAUTHORIZED, message)
    }
    pub fn forbidden(message: impl Into<Cow<'static, str>>) -> Self {
        Self::status(StatusCode::FORBIDDEN, message)
    }
    pub fn conflict(message: impl Into<Cow<'static, str>>) -> Self {
        Self::status(StatusCode::CONFLICT, message)
    }
    pub fn missing(message: impl Into<Cow<'static, str>>) -> Self {
        Self::status(StatusCode::NOT_FOUND, message)
    }

    /// Whether the database refused a duplicate.
    pub fn is_duplicate(error: &sqlx::Error) -> bool {
        error
            .as_database_error()
            .is_some_and(sqlx::error::DatabaseError::is_unique_violation)
    }
}

impl From<sqlx::Error> for ApiError {
    fn from(error: sqlx::Error) -> Self {
        Self::Database(error)
    }
}

impl From<serde_json::Error> for ApiError {
    fn from(error: serde_json::Error) -> Self {
        Self::Encoding(error)
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let failed = "Internal Server Error";
        match self {
            Self::Ready(reply) => *reply,
            Self::NotFound(message) => error(StatusCode::NOT_FOUND, message, "NOT_FOUND_ERROR"),
            Self::Validation { message, errors } => value(
                StatusCode::BAD_REQUEST,
                &json!({ "success": false, "message": message, "code": "VALIDATION_ERROR", "errors": errors }),
            ),
            Self::Status(status, message) => {
                let code = match status {
                    StatusCode::BAD_REQUEST => "VALIDATION_ERROR",
                    StatusCode::UNAUTHORIZED => "AUTH_ERROR",
                    StatusCode::FORBIDDEN => "FORBIDDEN_ERROR",
                    StatusCode::NOT_FOUND => "NOT_FOUND_ERROR",
                    StatusCode::CONFLICT => "CONFLICT_ERROR",
                    _ => "SERVER_ERROR",
                };
                error(status, &message, code)
            }
            Self::Database(cause) => {
                if let Some(refused) = constraint_reply(&cause) {
                    return refused;
                }
                tracing::error!(%cause, "database query failed");
                error(StatusCode::INTERNAL_SERVER_ERROR, failed, "SERVER_ERROR")
            }
            Self::Encoding(cause) => {
                tracing::error!(%cause, "reply could not be written as JSON");
                error(StatusCode::INTERNAL_SERVER_ERROR, failed, "SERVER_ERROR")
            }
        }
    }
}

/// Duplicates and references to missing rows are the visitor's mistake, not a server error.
fn constraint_reply(cause: &sqlx::Error) -> Option<Response> {
    let cause = cause
        .as_database_error()?
        .try_downcast_ref::<PgDatabaseError>()?;
    let detail = cause.detail().unwrap_or_default();
    let constraint = cause.constraint().unwrap_or("unknown");
    match cause.code() {
        "23505" => {
            let column = detail
                .strip_prefix("Key (")
                .and_then(|rest| rest.split_once(")="))
                .map_or(constraint, |(column, _)| column);
            let message = format!("{column} already exists");
            Some(error(StatusCode::CONFLICT, &message, "CONFLICT_ERROR"))
        }
        "23503" => Some(value(
            StatusCode::BAD_REQUEST,
            &json!({
                "success": false,
                "message": "Referenced resource does not exist",
                "code": "VALIDATION_ERROR",
                "errors": [{ "field": constraint, "message": detail }],
            }),
        )),
        // Missing, refused, too long, out of range or unreadable values.
        code if code == "23502" || code == "23514" || code.starts_with("22") => {
            tracing::warn!(%cause, "the database refused a value");
            let message = "One of the values sent is missing or not valid";
            Some(error(StatusCode::BAD_REQUEST, message, "VALIDATION_ERROR"))
        }
        _ => None,
    }
}

/// `{ success, message, data }`, as text so it can also go into the cache.
pub fn success(data: &impl Serialize, message: &str) -> Result<String, ApiError> {
    #[derive(Serialize)]
    struct Body<'a, T> {
        success: bool,
        message: &'a str,
        data: &'a T,
    }
    Ok(serde_json::to_string(&Body {
        success: true,
        message,
        data,
    })?)
}

pub fn error(status: StatusCode, message: &str, code: &str) -> Response {
    value(
        status,
        &json!({ "success": false, "message": message, "code": code }),
    )
}

pub fn value(status: StatusCode, body: &Value) -> Response {
    let text = body.to_string();
    (
        status,
        [
            (header::CONTENT_TYPE, JSON.to_owned()),
            (header::ETAG, etag(&text)),
        ],
        text,
    )
        .into_response()
}

/// Sends finished JSON text, or 304 when the visitor already has it.
pub fn text(request: &HeaderMap, body: String) -> Response {
    let tag = etag(&body);
    if is_fresh(request, &tag) {
        return (StatusCode::NOT_MODIFIED, [(header::ETAG, tag)]).into_response();
    }
    (
        [(header::CONTENT_TYPE, JSON.to_owned()), (header::ETAG, tag)],
        body,
    )
        .into_response()
}

fn etag(body: &str) -> String {
    let hash = BASE64_STANDARD_NO_PAD.encode(Sha1::digest(body.as_bytes()));
    format!("W/\"{:x}-{hash}\"", body.len())
}

pub fn is_fresh(request: &HeaderMap, tag: &str) -> bool {
    let header = |name| request.get(name).and_then(|value| value.to_str().ok());
    if header(header::CACHE_CONTROL).is_some_and(|value| value.contains("no-cache")) {
        return false;
    }
    let strong = tag.trim_start_matches("W/");
    header(header::IF_NONE_MATCH).is_some_and(|tags| {
        tags.split(',')
            .map(str::trim)
            .any(|known| known == "*" || known.trim_start_matches("W/") == strong)
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn etag_matches_express() {
        let body = r#"{"success":false,"message":"Tour not found","code":"NOT_FOUND_ERROR"}"#;
        assert_eq!(etag(body), r#"W/"45-ATtvIpBDFMpGGKtcQ9ckU4Gwj5A""#);
    }
}
