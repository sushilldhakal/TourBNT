//! Who is asking: the login cookie, roles, and extending a session while it is used.

use std::sync::{Arc, Mutex};

use axum::{
    extract::{FromRequestParts, OptionalFromRequestParts},
    http::{HeaderMap, HeaderValue, StatusCode, header, request::Parts},
};
use chrono::Utc;
use jsonwebtoken::{Algorithm, DecodingKey, EncodingKey, Header, Validation, decode, encode};
use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::{app::AppState, db, reply::ApiError};

pub const COOKIE: &str = "token";
/// Next to the main admin's own session: whose account they are looking at.
pub const VIEW_COOKIE: &str = "viewAs";
const VIEW: &str = "view-as";
const HOUR: i64 = 60 * 60;
const DAY: i64 = 24 * HOUR;
/// Someone active keeps their session if it ran out less than this many seconds ago.
const GRACE: i64 = 5 * 60;

/// Cookies to add to the reply. The outer middleware puts an empty list on each request.
#[derive(Clone, Debug, Default)]
pub struct NewCookies(pub Arc<Mutex<Vec<HeaderValue>>>);

impl NewCookies {
    pub fn add(&self, cookie: &str) {
        if let Ok(value) = HeaderValue::from_str(cookie) {
            self.0
                .lock()
                .expect("cookie list lock is never poisoned")
                .push(value);
        }
    }
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct Claims {
    sub: Option<String>,
    #[serde(default)]
    roles: Value,
    #[serde(default)]
    keep_me_signed_in: Value,
    /// Only on email links (password reset, verification). Those are never a session.
    #[serde(skip_serializing_if = "Option::is_none")]
    purpose: Option<Value>,
    iat: Option<i64>,
    exp: Option<i64>,
}

/// The signed-in person. As a handler argument it refuses requests without a valid login.
#[derive(Clone, Debug)]
pub struct User {
    pub id: String,
    pub role: String,
    pub keep_signed_in: bool,
    /// Their database row, or null if Postgres did not answer.
    pub account: Value,
    /// It is really the main admin, looking at this person's account. Such a request only reads.
    pub viewed: bool,
}

impl User {
    pub fn is_admin(&self) -> bool {
        self.role == "admin"
    }

    pub fn allow(&self, roles: &[&str]) -> Result<(), ApiError> {
        let allowed = roles
            .iter()
            .any(|role| role.eq_ignore_ascii_case(&self.role));
        if allowed {
            Ok(())
        } else {
            Err(ApiError::forbidden("Forbidden"))
        }
    }

    pub fn owns(&self, owner: &str) -> Result<(), ApiError> {
        if self.is_admin() || self.id == owner {
            return Ok(());
        }
        Err(ApiError::forbidden(
            "Access forbidden: Must be resource owner or admin",
        ))
    }
}

impl FromRequestParts<AppState> for User {
    type Rejection = ApiError;

    async fn from_request_parts(parts: &mut Parts, app: &AppState) -> Result<Self, ApiError> {
        let invalid = || ApiError::unauthorized("Token expired or invalid.");
        let token = cookie(&parts.headers, COOKIE)
            .ok_or_else(|| ApiError::unauthorized("Authorization token is required."))?;
        let claims = read_token(&token, &app.config.jwt_secret).ok_or_else(invalid)?;
        let id = claims.sub.filter(|id| !id.is_empty()).ok_or_else(invalid)?;
        let expires = claims.exp.filter(|exp| *exp != 0).ok_or_else(invalid)?;
        if claims.purpose.is_some() {
            return Err(invalid());
        }
        let left = expires - Utc::now().timestamp();
        if left < -GRACE {
            return Err(ApiError::unauthorized(
                "Token expired. Please log in again.",
            ));
        }

        // The role comes from Postgres, so a changed role counts at once. If the database is down, the
        // role signed into the cookie still does.
        let (account, role) = match account(app, &id).await {
            Ok(Some(account)) => {
                let role = account["role"].as_str().map(str::to_owned);
                (account, role)
            }
            Ok(None) => return Err(invalid()),
            Err(error) => {
                tracing::error!(%error, "role lookup failed, keeping the session");
                let role = claims.roles.as_str().or(claims.roles[0].as_str());
                (Value::Null, role.map(str::to_owned))
            }
        };
        let role = role.filter(|role| !role.is_empty()).ok_or_else(invalid)?;
        let keep_signed_in = claims.keep_me_signed_in == Value::Bool(true);

        // Past half of the session: start a new one.
        if left <= if keep_signed_in { 15 * DAY } else { HOUR }
            && let Some(cookies) = parts.extensions.get::<NewCookies>()
        {
            cookies.add(&session_cookie(app, &id, &role, keep_signed_in)?);
        }
        if let Some(target) = viewing(&parts.headers, app) {
            if let Some((account, role)) = viewable(app, &target).await? {
                return Ok(Self {
                    id: target,
                    role,
                    keep_signed_in,
                    account,
                    viewed: true,
                });
            }
            // Deleted or made an admin since: back to their own account.
            if let Some(cookies) = parts.extensions.get::<NewCookies>() {
                cookies.add(&expired_cookie(app, VIEW_COOKIE));
            }
        }
        Ok(Self {
            viewed: false,
            id,
            role,
            keep_signed_in,
            account,
        })
    }
}

/// Someone on a public page, if they are signed in. An expired or bad cookie counts as nobody.
#[derive(Clone, Debug)]
pub struct Viewer {
    pub id: String,
    pub is_admin: bool,
}

impl OptionalFromRequestParts<AppState> for Viewer {
    type Rejection = ApiError;

    async fn from_request_parts(
        parts: &mut Parts,
        app: &AppState,
    ) -> Result<Option<Self>, ApiError> {
        let Some(id) = session_id(&parts.headers, app) else {
            return Ok(None);
        };
        if let Some(target) = viewing(&parts.headers, app)
            && viewable(app, &target).await?.is_some()
        {
            return Ok(Some(Self {
                id: target,
                is_admin: false,
            }));
        }
        let role: Option<String> = sqlx::query_scalar("select role::text from users where id = $1")
            .bind(&id)
            .fetch_optional(&app.db)
            .await?;
        Ok(role.map(|role| Self {
            id,
            is_admin: role == "admin",
        }))
    }
}

/// The user id of a valid, unexpired session cookie.
pub fn session_id(headers: &HeaderMap, app: &AppState) -> Option<String> {
    let claims = read_token(&cookie(headers, COOKIE)?, &app.config.jwt_secret)?;
    let current = claims.exp.is_none_or(|exp| exp > Utc::now().timestamp());
    claims
        .sub
        .filter(|id| current && claims.purpose.is_none() && !id.is_empty())
}

/// Whose account the main admin is looking at. While this answers, the server refuses every change.
pub fn viewing(headers: &HeaderMap, app: &AppState) -> Option<String> {
    let main = app.config.main_admin.as_deref()?;
    let view = read_signed(app, &cookie(headers, VIEW_COOKIE)?)?;
    let session = read_token(&cookie(headers, COOKIE)?, &app.config.jwt_secret)?;
    // As long as `User` accepts the session.
    let current = session.exp? >= Utc::now().timestamp() - GRACE;
    let theirs = session.purpose.is_none() && session.sub.as_deref() == Some(main);
    (current && theirs && view["purpose"] == VIEW && view["by"] == main)
        .then(|| view["sub"].as_str().map(str::to_owned))?
}

/// The account and role of someone the main admin may look at: anyone but an admin.
pub async fn viewable(app: &AppState, id: &str) -> sqlx::Result<Option<(Value, String)>> {
    let main = app.config.main_admin.as_deref().unwrap_or_default();
    if account(app, main)
        .await?
        .is_none_or(|main| main["role"] != "admin")
    {
        return Ok(None);
    }
    let account = account(app, id).await?;
    Ok(account.and_then(|account| {
        let role = account["role"].as_str()?.to_owned();
        (role != "admin").then_some((account, role))
    }))
}

/// The `Set-Cookie` value for looking at someone's account. It is worth nothing without the main admin's own session.
pub fn view_cookie(app: &AppState, admin: &str, target: &str) -> Result<String, ApiError> {
    let (now, lifetime) = (Utc::now().timestamp(), 30 * DAY);
    let claims = serde_json::json!({ "sub": target, "by": admin, "purpose": VIEW, "iat": now, "exp": now + lifetime });
    Ok(cookie_text(
        app,
        VIEW_COOKIE,
        &sign(app, &claims)?,
        lifetime,
    ))
}

/// The user's row, kept in Redis for a minute under the key Node uses.
async fn account(app: &AppState, id: &str) -> sqlx::Result<Option<Value>> {
    let key = format!("user:{id}");
    let cached = app.cache.lookup(&key).await.value;
    if let Some(row) = cached.and_then(|text| serde_json::from_str(&text).ok()) {
        return Ok(Some(row));
    }
    let row = db::first(
        &app.db,
        sqlx::query("select * from users where id = $1").bind(id),
    )
    .await?;
    if let Some(row) = &row {
        app.cache.set(&key, &row.to_string(), 60).await;
    }
    Ok(row)
}

/// The `Set-Cookie` value for a new session.
pub fn session_cookie(
    app: &AppState,
    id: &str,
    role: &str,
    keep_signed_in: bool,
) -> Result<String, ApiError> {
    let lifetime = if keep_signed_in { 30 * DAY } else { 2 * HOUR };
    let now = Utc::now().timestamp();
    let claims = Claims {
        sub: Some(id.to_owned()),
        roles: role.into(),
        keep_me_signed_in: keep_signed_in.into(),
        purpose: None,
        iat: Some(now),
        exp: Some(now + lifetime),
    };
    let token = sign(app, &serde_json::to_value(claims)?)?;
    Ok(cookie_text(app, COOKIE, &token, lifetime))
}

/// A token of our own, such as the one in a link sent by email.
pub fn sign(app: &AppState, claims: &Value) -> Result<String, ApiError> {
    EncodingKey::from_secret(app.config.jwt_secret.as_bytes())
        .and_then(|key| encode(&Header::new(Algorithm::HS256), claims, &key))
        .map_err(|error| {
            tracing::error!(%error, "token could not be signed");
            ApiError::status(StatusCode::INTERNAL_SERVER_ERROR, "Internal Server Error")
        })
}

/// The claims of a token from [`sign`], unless it is forged or has run out.
pub fn read_signed(app: &AppState, token: &str) -> Option<Value> {
    let mut rules = Validation::new(Algorithm::HS256);
    rules.leeway = 0;
    let key = DecodingKey::from_secret(app.config.jwt_secret.as_bytes()).ok()?;
    decode(token, &key, &rules).ok().map(|token| token.claims)
}

pub fn cookie_text(app: &AppState, name: &str, value: &str, max_age: i64) -> String {
    let expires =
        (Utc::now() + chrono::Duration::seconds(max_age)).format("%a, %d %b %Y %H:%M:%S GMT");
    format!(
        "{name}={value}; Max-Age={max_age}; Path=/; Expires={expires}; HttpOnly; {}",
        safety(app)
    )
}

/// Makes the browser forget a cookie.
pub fn expired_cookie(app: &AppState, name: &str) -> String {
    format!(
        "{name}=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT; HttpOnly; {}",
        safety(app)
    )
}

fn safety(app: &AppState) -> &'static str {
    if app.config.production {
        "Secure; SameSite=Strict"
    } else {
        "SameSite=Lax"
    }
}

/// Checks the signature but not the expiry, which each caller treats differently.
fn read_token(token: &str, secret: &str) -> Option<Claims> {
    let mut rules = Validation::new(Algorithm::HS256);
    rules.validate_exp = false;
    rules.validate_aud = false;
    rules.required_spec_claims.clear();
    decode(
        token,
        &DecodingKey::from_secret(secret.as_bytes()).ok()?,
        &rules,
    )
    .ok()
    .map(|token| token.claims)
}

pub fn cookie(headers: &HeaderMap, name: &str) -> Option<String> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(';'))
        .filter_map(|pair| pair.trim().split_once('='))
        .find(|(key, value)| *key == name && !value.is_empty())
        .map(|(_, value)| value.trim_matches('"').to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn token(claims: &Value, secret: &str) -> String {
        encode(
            &Header::default(),
            claims,
            &EncodingKey::from_secret(secret.as_bytes()).unwrap(),
        )
        .unwrap()
    }

    #[test]
    fn only_tokens_signed_with_our_secret_are_read() {
        let claims = json!({ "sub": "u1", "roles": "admin", "exp": 1 });
        assert_eq!(
            read_token(&token(&claims, "ours"), "ours")
                .unwrap()
                .sub
                .as_deref(),
            Some("u1")
        );
        assert!(read_token(&token(&claims, "theirs"), "ours").is_none());
        // {"alg":"none"} with no signature.
        assert!(read_token("eyJhbGciOiJub25lIn0.eyJzdWIiOiJ1MSJ9.", "ours").is_none());
    }

    #[test]
    fn email_links_keep_their_purpose() {
        let link = token(
            &json!({ "sub": "u1", "purpose": "password_reset", "exp": 9_999_999_999_i64 }),
            "s",
        );
        assert!(read_token(&link, "s").unwrap().purpose.is_some());
    }

    #[test]
    fn the_right_cookie_is_found() {
        let mut headers = HeaderMap::new();
        headers.insert(
            header::COOKIE,
            "mytoken=a; token=b; x=token".parse().unwrap(),
        );
        assert_eq!(cookie(&headers, "token").as_deref(), Some("b"));
        assert_eq!(cookie(&headers, "missing"), None);
    }
}
