//! What every handler works with: the parsed request, page numbers and JavaScript-style values.

use std::collections::HashMap;

use axum::{
    body::{Body, Bytes, to_bytes},
    extract::{FromRequest, FromRequestParts, Multipart, OriginalUri, Path, Request},
    http::{HeaderMap, StatusCode, Uri, header},
    response::Response,
};
use chrono::{DateTime, SecondsFormat, Utc};
use serde_json::{Map, Value, json};

use crate::{
    app::AppState,
    auth::NewCookies,
    json::is_truthy,
    query::Query,
    rate_limit,
    reply::{self, ApiError, FieldError},
};

const MAX_LIMIT: i64 = 100;
/// The size Express allows for JSON and form bodies.
const MAX_BODY: usize = 100 * 1024;

pub type Reply = Result<Response, ApiError>;

#[derive(Debug)]
pub struct Upload {
    pub field: String,
    pub name: String,
    pub mime: String,
    pub bytes: Bytes,
}

impl Upload {
    /// `jpg` for `Photo.JPG`; empty when there is none, or an odd one.
    pub fn ending(&self) -> String {
        let ending = self
            .name
            .rsplit_once('.')
            .map_or("", |(_, ending)| ending)
            .to_ascii_lowercase();
        if ending.bytes().all(|b| b.is_ascii_alphanumeric()) {
            ending
        } else {
            String::new()
        }
    }

    /// Whether the name ends the way files of this type do.
    fn is_named_right(&self) -> bool {
        let endings: &[&str] = match self.mime.as_str() {
            "image/jpeg" => &["jpg", "jpeg"],
            "image/png" => &["png"],
            "image/gif" => &["gif"],
            "application/pdf" => &["pdf"],
            "video/mp4" => &["mp4"],
            _ => &[],
        };
        endings.contains(&self.ending().as_str())
    }
}

/// Which files a route takes.
#[derive(Debug)]
pub struct Uploads {
    /// Form fields and how many files each may hold.
    pub fields: &'static [(&'static str, usize)],
    pub types: &'static [&'static str],
    /// Per file.
    pub max_bytes: usize,
    /// What someone sending another type is told.
    pub refusal: &'static str,
}

/// A request with its body read. Put it last in a handler, after the login check.
pub struct Req {
    pub app: AppState,
    pub uri: Uri,
    pub headers: HeaderMap,
    pub query: Query,
    pub body: Value,
    pub files: Vec<Upload>,
    /// Cookies to set, whatever the reply turns out to be.
    pub cookies: NewCookies,
    params: HashMap<String, String>,
}

impl FromRequest<AppState> for Req {
    type Rejection = ApiError;

    async fn from_request(request: Request, app: &AppState) -> Result<Self, ApiError> {
        let (mut parts, body) = request.into_parts();
        let params = Path::<HashMap<String, String>>::from_request_parts(&mut parts, app)
            .await
            .map(|Path(params)| params)
            .unwrap_or_default();
        let query = Query::parse(parts.uri.query())
            .ok_or_else(|| ApiError::bad("Send each query parameter once."))?;
        // The whole address: a nested router sees only its own part of it.
        let whole = parts
            .extensions
            .get::<OriginalUri>()
            .map(|OriginalUri(uri)| uri.clone());
        let uri = whole.unwrap_or_else(|| parts.uri.clone());
        let headers = parts.headers.clone();
        let cookies = parts
            .extensions
            .get::<NewCookies>()
            .cloned()
            .unwrap_or_default();
        let (body, files) = read_body(Request::from_parts(parts, body), &headers).await?;
        Ok(Self {
            app: app.clone(),
            uri,
            headers,
            query,
            body,
            files,
            cookies,
            params,
        })
    }
}

async fn read_body(
    request: Request,
    headers: &HeaderMap,
) -> Result<(Value, Vec<Upload>), ApiError> {
    let kind = headers
        .get(header::CONTENT_TYPE)
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default()
        .to_ascii_lowercase();
    let empty = || Value::Object(Map::new());
    if kind.starts_with("multipart/form-data") {
        return read_form(request).await;
    }
    if kind.starts_with("application/x-www-form-urlencoded") {
        let bytes = limited(request.into_body()).await?;
        let pairs = form_urlencoded::parse(&bytes);
        let fields =
            pairs.map(|(name, value)| (name.into_owned(), Value::String(value.into_owned())));
        return Ok((Value::Object(fields.collect()), Vec::new()));
    }
    if !kind.starts_with("application/json") {
        return Ok((empty(), Vec::new()));
    }
    let bytes = limited(request.into_body()).await?;
    if bytes.is_empty() {
        return Ok((empty(), Vec::new()));
    }
    match serde_json::from_slice(&bytes) {
        Ok(body @ (Value::Object(_) | Value::Array(_))) => Ok((body, Vec::new())),
        _ => Err(ApiError::bad("The request body is not valid JSON")),
    }
}

async fn limited(body: Body) -> Result<Bytes, ApiError> {
    to_bytes(body, MAX_BODY)
        .await
        .map_err(|_| ApiError::status(StatusCode::PAYLOAD_TOO_LARGE, "request entity too large"))
}

/// Text fields go into the body, files into the list. The route's own body limit caps the total size.
async fn read_form(request: Request) -> Result<(Value, Vec<Upload>), ApiError> {
    let unreadable = |_| ApiError::bad("The form could not be read");
    let mut form = Multipart::from_request(request, &())
        .await
        .map_err(|_| ApiError::bad("The form could not be read"))?;
    let (mut fields, mut files) = (Map::new(), Vec::new());
    while let Some(part) = form.next_field().await.map_err(unreadable)? {
        let field = part.name().unwrap_or_default().to_owned();
        if let Some(name) = part.file_name().map(str::to_owned) {
            let mime = part.content_type().unwrap_or_default().to_owned();
            let bytes = part.bytes().await.map_err(unreadable)?;
            files.push(Upload {
                field,
                name,
                mime,
                bytes,
            });
            continue;
        }
        let text = Value::String(part.text().await.map_err(unreadable)?);
        // A repeated field, or `name[]`, is a list.
        let (name, list) = match field.strip_suffix("[]") {
            Some(name) => (name.to_owned(), true),
            None => (field, false),
        };
        match fields.get_mut(&name) {
            Some(Value::Array(items)) => items.push(text),
            Some(first) => *first = json!([first.take(), text]),
            None if list => {
                fields.insert(name, json!([text]));
            }
            None => {
                fields.insert(name, text);
            }
        }
    }
    Ok((Value::Object(fields), files))
}

impl Req {
    /// A `{name}` in the route's path.
    pub fn param(&self, name: &str) -> &str {
        self.params.get(name).map_or("", String::as_str)
    }

    /// A body field, null when it is missing. [`Req::sent`] tells the two apart.
    pub fn field(&self, name: &str) -> &Value {
        self.body.get(name).unwrap_or(&Value::Null)
    }

    /// A body field that was sent, even as null.
    pub fn sent(&self, name: &str) -> Option<&Value> {
        self.body.get(name)
    }

    /// The files sent, if they are all allowed here.
    pub fn uploads(&self, allowed: &Uploads) -> Result<Vec<&Upload>, ApiError> {
        for file in &self.files {
            let same = self
                .files
                .iter()
                .filter(|other| other.field == file.field)
                .count();
            if !allowed
                .fields
                .iter()
                .any(|(field, most)| *field == file.field && same <= *most)
            {
                return Err(ApiError::bad("Unexpected field"));
            }
            if !allowed.types.contains(&file.mime.as_str()) || !file.is_named_right() {
                return Err(ApiError::bad(allowed.refusal));
            }
            if file.bytes.len() > allowed.max_bytes {
                return Err(ApiError::status(
                    StatusCode::PAYLOAD_TOO_LARGE,
                    "File too large",
                ));
            }
        }
        Ok(self.files.iter().collect())
    }

    /// `String(body[name] ?? '').trim()`.
    pub fn trimmed(&self, name: &str) -> String {
        text(self.field(name)).trim().to_owned()
    }

    pub fn page(&self) -> Page {
        let positive = |name| self.query.integer(name).filter(|number| *number > 0);
        let all = self
            .query
            .text("limit")
            .is_some_and(|limit| limit.eq_ignore_ascii_case("all"));
        Page {
            page: positive("page").unwrap_or(1),
            limit: if all {
                MAX_LIMIT
            } else {
                positive("limit").unwrap_or(10).min(MAX_LIMIT)
            },
        }
    }

    /// The `?sort` field and whether it goes up; the old error reply when it isn't in `allowed`.
    pub fn sort(&self, allowed: &[&'static str]) -> Result<Option<(&str, bool)>, ApiError> {
        let Some(field) = self.query.text("sort") else {
            return Ok(None);
        };
        if !allowed.contains(&field) {
            let details = json!({ "allowedFields": allowed, "providedField": field });
            let message = format!("Invalid sort field: {field}");
            let code = "INVALID_SORT_FIELD";
            let reply = old_error(
                StatusCode::BAD_REQUEST,
                code,
                &message,
                Some(details),
                self.short_path(),
            );
            return Err(ApiError::Ready(Box::new(reply)));
        }
        let down = self
            .query
            .text("order")
            .is_some_and(|order| order.eq_ignore_ascii_case("desc"));
        Ok(Some((field, !down)))
    }

    /// The visitor's address, or this machine's for calls the website itself makes.
    pub fn ip(&self) -> String {
        rate_limit::visitor(&self.headers).unwrap_or_else(|| "127.0.0.1".to_owned())
    }

    /// The path below `/api/v1/<area>`, as older error replies show it.
    pub fn short_path(&self) -> &str {
        match self.uri.path().match_indices('/').nth(3) {
            Some((at, _)) => &self.uri.path()[at..],
            None => "/",
        }
    }

    /// Answers from the shared reply cache, or runs `build` and keeps its answer for `ttl_seconds`.
    pub async fn cached(
        &self,
        prefix: &str,
        ttl_seconds: u32,
        build: impl Future<Output = Result<Value, ApiError>>,
    ) -> Reply {
        let url = self.uri.path_and_query().map_or("/", |url| url.as_str());
        let key = format!("route:{prefix}:{url}");
        let found = self.app.cache.reply(&key).await;
        if let Some(body) = found.value {
            return Ok(reply::text(&self.headers, body));
        }
        let body = build.await?.to_string();
        let epoch = found.epoch.as_deref();
        self.app
            .cache
            .store_reply(&key, body.clone(), ttl_seconds, epoch)
            .await;
        Ok(reply::text(&self.headers, body))
    }
}

#[derive(Clone, Copy, Debug)]
pub struct Page {
    pub page: i64,
    pub limit: i64,
}

impl Page {
    pub fn offset(self) -> i64 {
        (self.page - 1).saturating_mul(self.limit)
    }

    /// `{ success, items, pagination, message }`.
    pub fn body(self, items: &[Value], total: i64, message: &str) -> Value {
        json!({ "success": true, "items": items, "pagination": self.meta(total), "message": message })
    }

    pub fn reply(self, items: &[Value], total: i64, message: &str) -> Reply {
        Ok(reply::value(
            StatusCode::OK,
            &self.body(items, total, message),
        ))
    }

    pub fn meta(self, total: i64) -> Value {
        let pages = total.div_euclid(self.limit) + i64::from(total % self.limit != 0);
        json!({ "page": self.page, "limit": self.limit, "totalItems": total, "totalPages": pages })
    }
}

/// `{ success, message, data }`.
pub fn ok(data: impl Into<Value>, message: &str) -> Reply {
    with_status(StatusCode::OK, data, message)
}

pub fn created(data: impl Into<Value>, message: &str) -> Reply {
    with_status(StatusCode::CREATED, data, message)
}

pub fn with_status(status: StatusCode, data: impl Into<Value>, message: &str) -> Reply {
    Ok(reply::value(status, &success(data, message)))
}

pub fn success(data: impl Into<Value>, message: &str) -> Value {
    json!({ "success": true, "message": message, "data": data.into() })
}

pub fn no_content() -> Reply {
    let mut response = Response::new(Body::empty());
    *response.status_mut() = StatusCode::NO_CONTENT;
    Ok(response)
}

/// `{ success: false, message }`, without the error code newer replies have.
pub fn refuse(status: StatusCode, message: impl Into<String>) -> ApiError {
    let body = json!({ "success": false, "message": message.into() });
    ApiError::Ready(Box::new(reply::value(status, &body)))
}

/// A refusal with the code `SERVER_ERROR`, which older handlers send whatever the status.
pub fn failed(status: StatusCode, message: &str) -> ApiError {
    ApiError::Ready(Box::new(reply::error(status, message, "SERVER_ERROR")))
}

/// "Validation failed" about one field.
pub fn invalid(field: &'static str, message: &'static str) -> ApiError {
    ApiError::Validation {
        message: "Validation failed",
        errors: vec![FieldError { field, message }],
    }
}

/// `{ message }` alone, the oldest error shape.
pub fn message(status: StatusCode, message: &str) -> ApiError {
    ApiError::Ready(Box::new(reply::value(
        status,
        &json!({ "message": message }),
    )))
}

/// [`old_error`] without details, for `?`.
pub fn old(status: StatusCode, code: &str, message: &str, req: &Req) -> ApiError {
    ApiError::Ready(Box::new(old_error(
        status,
        code,
        message,
        None,
        req.short_path(),
    )))
}

/// A time as JavaScript writes it.
pub fn iso(time: &DateTime<Utc>) -> String {
    time.to_rfc3339_opts(SecondsFormat::Millis, true)
}

pub fn now() -> String {
    iso(&Utc::now())
}

/// The older error shape, `{ error: { code, message, details, timestamp, path } }`.
pub fn old_error(
    status: StatusCode,
    code: &str,
    message: &str,
    details: Option<Value>,
    path: &str,
) -> Response {
    let mut error = json!({ "code": code, "message": message });
    if let Some(details) = details {
        error["details"] = details;
    }
    error["timestamp"] = now().into();
    error["path"] = path.into();
    reply::value(status, &json!({ "error": error }))
}

/// An `ilike` pattern that finds `text` as typed, wildcards included.
pub fn contains(text: &str) -> String {
    let escaped = text
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_");
    format!("%{escaped}%")
}

/// `String(value ?? '')`.
pub fn text(value: &Value) -> String {
    match value {
        Value::Null => String::new(),
        Value::String(text) => text.clone(),
        Value::Array(items) => items.iter().map(text).collect::<Vec<_>>().join(","),
        Value::Object(_) => "[object Object]".to_owned(),
        other => other.to_string(),
    }
}

/// A number as it reads in a sentence: `5`, not `5.0`.
pub fn plain(value: &Value) -> String {
    value
        .as_f64()
        .map_or_else(|| text(value), |number| number.to_string())
}

/// `Number(value)`, `None` where JavaScript gives NaN.
pub fn number(value: &Value) -> Option<f64> {
    match value {
        Value::Null => Some(0.0),
        Value::Bool(flag) => Some(f64::from(u8::from(*flag))),
        Value::Number(number) => number.as_f64(),
        Value::String(text) => crate::query::strict_number(text),
        Value::Array(_) | Value::Object(_) => None,
    }
}

/// `value || null`.
pub fn or_null(value: &Value) -> Value {
    if is_truthy(value) {
        value.clone()
    } else {
        Value::Null
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pages_round_up() {
        let page = Page { page: 2, limit: 10 };
        assert_eq!(page.meta(21)["totalPages"], 3);
        assert_eq!(page.meta(20)["totalPages"], 2);
        assert_eq!(page.meta(0)["totalPages"], 0);
        assert_eq!(page.offset(), 10);
    }
}
