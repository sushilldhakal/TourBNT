//! Signing up and in: `/auth`, and the older `/users/login` and `/users/logout`.

use std::time::Duration;

use axum::{Router, http::StatusCode, routing::post};
use base64::{Engine, prelude::BASE64_URL_SAFE_NO_PAD};
use jsonwebtoken::{Algorithm, DecodingKey, Validation, decode, decode_header, jwk::JwkSet};
use serde_json::{Map, Value, json};
use sha2::{Digest, Sha256};

use crate::{
    app::{App, AppState},
    auth, db, email,
    http::{self, Reply, Req},
    human,
    inbox::is_email,
    json::is_truthy,
    reply::{self, ApiError},
    storage::{hex, hmac_sha256, random},
    users,
};

/// Every route here is limited to a few tries per visitor.
pub fn auth() -> Router<AppState> {
    Router::new()
        .route("/register", post(register))
        .route("/login", post(login))
        .route("/google", post(google))
        .route("/facebook", post(facebook))
        .route("/verify-email", post(verify_email))
        .route("/forgot-password", post(forgot_password))
        .route("/reset-password", post(reset_password))
}

pub fn older() -> Router<AppState> {
    Router::new()
        .route("/login", post(login))
        .route("/logout", post(logout))
}

const NAME: (&str, &str) = ("name", "Name is required");
const EMAIL: (&str, &str) = ("email", "Valid email is required");
pub const PASSWORD: (&str, &str) = ("password", "Password must be at least 6 characters");
const TOKEN: (&str, &str) = ("token", "Token is required");

/// Refuses the request with every field that isn't filled in properly.
fn check(req: &Req, rules: &[(&'static str, &'static str)]) -> Result<(), ApiError> {
    let wrong = rules.iter().filter(|(field, _)| {
        let value = http::text(req.field(field));
        match *field {
            "email" => !is_email(&value),
            "password" => value.chars().count() < 6,
            _ => value.is_empty(),
        }
    });
    let errors: Vec<_> = wrong
        .map(|(field, message)| reply::FieldError { field, message })
        .collect();
    match errors.first() {
        Some(first) => Err(ApiError::Validation {
            message: first.message,
            errors,
        }),
        None => Ok(()),
    }
}

fn message(text: &str) -> Reply {
    Ok(reply::value(StatusCode::OK, &json!({ "message": text })))
}

pub fn normal(email: &str) -> String {
    email.trim().to_lowercase()
}

/// Hashing takes about 50 ms of work, so it runs away from the threads that answer requests.
pub async fn hash(password: String) -> Result<String, ApiError> {
    let hashed = tokio::task::spawn_blocking(move || bcrypt::hash(password, 10)).await;
    hashed.ok().and_then(Result::ok).ok_or_else(|| {
        tracing::error!("password could not be hashed");
        ApiError::status(StatusCode::INTERNAL_SERVER_ERROR, "Internal Server Error")
    })
}

pub async fn matches(password: String, account: &Value) -> bool {
    let hash = http::text(&account["password"]);
    let checked = tokio::task::spawn_blocking(move || bcrypt::verify(password, &hash)).await;
    matches!(checked, Ok(Ok(true)))
}

/// Accounts created before addresses were stored in lower case are found too.
pub async fn by_email(app: &App, email: &str) -> sqlx::Result<Option<Value>> {
    let query = sqlx::query(
        "select * from users where lower(email) = lower($1) order by (email = $1) desc, created_at limit 1",
    );
    db::first(&app.db, query.bind(email.trim())).await
}

/// Sets the login cookie and returns what the website needs to know about the person.
pub fn start_session(req: &Req, account: &Value, keep_signed_in: bool) -> Reply {
    let (id, role) = (http::text(&account["id"]), http::text(&account["role"]));
    let cookie = auth::session_cookie(&req.app, &id, &role, keep_signed_in)?;
    req.cookies.add(&cookie);
    req.cookies
        .add(&auth::expired_cookie(&req.app, auth::VIEW_COOKIE));
    let mut user = json!({ "id": account["id"], "roles": account["role"], "canViewAs": users::is_main_admin(&req.app, &id, &role) });
    for field in ["email", "name", "phone", "verified", "avatar"] {
        user[field] = account[field].clone();
    }
    http::ok(json!({ "user": user }), "Login successful")
}

async fn register(req: Req) -> Reply {
    if let Some(refused) = human::check(&req, human::Unless::Never).await {
        return Ok(refused);
    }
    check(&req, &[NAME, EMAIL, PASSWORD])?;
    let (Some(name), Some(password)) = (req.field("name").as_str(), req.field("password").as_str())
    else {
        return Err(ApiError::bad("Name and password must be text"));
    };
    let address = normal(&http::text(req.field("email")));
    if by_email(&req.app, &address).await?.is_some() {
        return Err(ApiError::bad("User already exists with this email."));
    }
    let development = req.app.config.development;
    let fields = json!({
        "name": name, "email": address, "phone": req.field("phone"),
        "password": hash(password.to_owned()).await?, "verified": development,
    });
    let account = db::insert(&req.app.db, "users", &fields).await?;
    let shown = json!({ "id": account["id"], "name": account["name"], "email": account["email"] });
    if development {
        return http::created(
            shown,
            "User created successfully (auto-verified in development mode)",
        );
    }
    let token = email_token(&req.app, &account, Purpose::VerifyEmail)?;
    if email::verify_address(&req.app, &address, name, &token).await {
        return http::created(
            Value::Null,
            "Verification email sent. Please check your inbox.",
        );
    }
    http::created(
        shown,
        "User created successfully but verification email could not be sent. Please contact support.",
    )
}

async fn login(req: Req) -> Reply {
    if let Some(refused) = human::check(&req, human::Unless::Never).await {
        return Ok(refused);
    }
    check(&req, &[EMAIL, PASSWORD])?;
    let account = by_email(&req.app, &normal(&http::text(req.field("email")))).await?;
    let account = account.ok_or_else(|| ApiError::missing("User not found."))?;
    if !matches(http::text(req.field("password")), &account).await {
        return Err(ApiError::bad("Username or password incorrect!"));
    }
    start_session(&req, &account, *req.field("keepMeSignedIn") == json!(true))
}

async fn logout(req: Req) -> Reply {
    for name in [auth::COOKIE, auth::VIEW_COOKIE, "refreshToken"] {
        req.cookies.add(&auth::expired_cookie(&req.app, name));
    }
    message("Logged out successfully")
}

// Links sent by email

#[derive(Clone, Copy)]
pub enum Purpose {
    VerifyEmail,
    ResetPassword,
}

impl Purpose {
    fn name(self) -> &'static str {
        match self {
            Self::VerifyEmail => "verify-email",
            Self::ResetPassword => "reset-password",
        }
    }
}

/// A token that proves its holder reads this person's email, good for one hour.
pub fn email_token(app: &AppState, account: &Value, purpose: Purpose) -> Result<String, ApiError> {
    let now = chrono::Utc::now().timestamp();
    auth::sign(
        app,
        &json!({ "sub": account["id"], "email": account["email"], "purpose": purpose.name(), "iat": now, "exp": now + 3600 }),
    )
}

/// Whose token it is. Each works once, and only while the account still has the address it was sent to.
async fn use_token(req: &Req, purpose: Purpose, used: &'static str) -> Result<String, ApiError> {
    let token = http::text(req.field("token"));
    let claims =
        auth::read_signed(&req.app, &token).filter(|claims| claims["purpose"] == purpose.name());
    let invalid = || ApiError::bad("Invalid or expired token");
    let claims = claims.ok_or_else(invalid)?;
    let user = claims["sub"].as_str().ok_or_else(invalid)?.to_owned();
    let account = db::find(&req.app.db, "users", &user).await?;
    if account.is_none_or(|account| account["email"] != claims["email"]) {
        return Err(invalid());
    }
    let key = format!(
        "used-token:{}:{}",
        purpose.name(),
        hex(&Sha256::digest(&token))
    );
    if !req.app.cache.try_lock(&key, 3600).await {
        return Err(ApiError::bad(used));
    }
    Ok(user)
}

async fn verify_email(req: Req) -> Reply {
    check(&req, &[TOKEN])?;
    let user = use_token(
        &req,
        Purpose::VerifyEmail,
        "This verification link has already been used",
    )
    .await?;
    let changed = users::save(&req.app, &user, &json!({ "verified": true })).await?;
    changed.ok_or_else(|| ApiError::bad("Invalid token"))?;
    message("Email verified successfully")
}

async fn forgot_password(req: Req) -> Reply {
    if let Some(refused) = human::check(&req, human::Unless::Never).await {
        return Ok(refused);
    }
    check(&req, &[EMAIL])?;
    let account = by_email(&req.app, &normal(&http::text(req.field("email")))).await?;
    let account = account.ok_or_else(|| ApiError::missing("User not found"))?;
    let token = email_token(&req.app, &account, Purpose::ResetPassword)?;
    if req.app.config.development {
        return Ok(reply::value(
            StatusCode::OK,
            &json!({
                "message": "Development mode: Password reset token generated (check server logs)",
                "resetUrl": format!("{}/auth/login?forgottoken={token}", req.app.config.site_url),
                "resetToken": token,
            }),
        ));
    }
    let (to, name) = (http::text(&account["email"]), http::text(&account["name"]));
    if email::reset_password(&req.app, &to, &name, &token).await {
        return message("Password reset email sent. Please check your inbox.");
    }
    message("Password reset initiated but email could not be sent. Please contact support.")
}

async fn reset_password(req: Req) -> Reply {
    check(&req, &[TOKEN, PASSWORD])?;
    let Some(password) = req.field("password").as_str() else {
        return Err(ApiError::bad("Password must be at least 6 characters"));
    };
    let user = use_token(
        &req,
        Purpose::ResetPassword,
        "This reset link has already been used",
    )
    .await?;
    let changed = users::save(
        &req.app,
        &user,
        &json!({ "password": hash(password.to_owned()).await? }),
    )
    .await?;
    changed.ok_or_else(|| ApiError::missing("User not found"))?;
    message("Password reset successful")
}

// Google and Facebook

struct Profile {
    /// `googleId` or `facebookId`.
    id_field: &'static str,
    id: String,
    email: String,
    name: String,
    picture: Value,
}

async fn google(req: Req) -> Reply {
    let Some(client) = &req.app.config.google_client_id else {
        return Err(ApiError::status(
            StatusCode::SERVICE_UNAVAILABLE,
            "Google sign-in is not available right now.",
        ));
    };
    let Some(credential) = req
        .field("credential")
        .as_str()
        .filter(|text| !text.is_empty())
    else {
        return Err(ApiError::bad("Missing Google credential."));
    };
    let claims = google_claims(&req.app, client, credential)
        .await
        .map_err(|error| {
            tracing::warn!(%error, "Google sign-in refused");
            ApiError::unauthorized("Google sign-in could not be verified. Please try again.")
        })?;
    let text = |name: &str| claims[name].as_str().unwrap_or_default().to_owned();
    if text("sub").is_empty() || text("email").is_empty() || claims["email_verified"] != json!(true)
    {
        return Err(ApiError::bad(
            "Your Google account needs a verified email address.",
        ));
    }
    let profile = Profile {
        id_field: "googleId",
        id: text("sub"),
        email: text("email"),
        name: text("name"),
        picture: claims["picture"].clone(),
    };
    social_login(&req, profile).await
}

/// What Google says about the person, after checking that Google signed it, for this site.
async fn google_claims(app: &App, client: &str, credential: &str) -> anyhow::Result<Value> {
    // shortcut: asks for Google's keys on every sign-in, cache them if Google sign-ins become frequent
    let keys = app
        .web
        .get("https://www.googleapis.com/oauth2/v3/certs")
        .timeout(Duration::from_secs(8))
        .send()
        .await?;
    let keys: JwkSet = keys.error_for_status()?.json().await?;
    let id = decode_header(credential)?.kid.unwrap_or_default();
    let key = keys
        .find(&id)
        .ok_or_else(|| anyhow::anyhow!("unknown key"))?;
    let mut rules = Validation::new(Algorithm::RS256);
    rules.set_audience(&[client]);
    rules.set_issuer(&["accounts.google.com", "https://accounts.google.com"]);
    rules.set_required_spec_claims(&["exp", "aud", "iss"]);
    Ok(decode::<Value>(credential, &DecodingKey::from_jwk(key)?, &rules)?.claims)
}

async fn facebook(req: Req) -> Reply {
    let (Some(id), Some(secret)) = (
        &req.app.config.facebook_app_id,
        &req.app.config.facebook_app_secret,
    ) else {
        return Err(ApiError::status(
            StatusCode::SERVICE_UNAVAILABLE,
            "Facebook sign-in is not available right now.",
        ));
    };
    let token = req
        .field("accessToken")
        .as_str()
        .filter(|token| !token.is_empty() && token.len() <= 2048);
    let token = token.ok_or_else(|| ApiError::bad("Missing Facebook access token."))?;
    let profile = facebook_profile(&req.app, id, secret, token)
        .await
        .map_err(|error| {
            tracing::warn!(%error, "Facebook sign-in refused");
            ApiError::unauthorized("Facebook sign-in could not be verified. Please try again.")
        })?;
    let text = |name: &str| profile[name].as_str().unwrap_or_default().to_owned();
    // Facebook only gives an address the person confirmed. Some accounts have none, or they declined to share it.
    if text("email").is_empty() {
        return Err(ApiError::bad(
            "We need your email address. Allow TourBnT to see your email on Facebook, or sign up with email instead.",
        ));
    }
    let picture = &profile["picture"]["data"];
    let profile = Profile {
        id_field: "facebookId",
        id: text("id"),
        email: text("email"),
        name: text("name"),
        picture: if is_truthy(&picture["is_silhouette"]) {
            Value::Null
        } else {
            picture["url"].clone()
        },
    };
    social_login(&req, profile).await
}

async fn facebook_profile(app: &App, id: &str, secret: &str, token: &str) -> anyhow::Result<Value> {
    let ask = async |path: &str, query: &[(&str, &str)]| {
        let request = app
            .web
            .get(format!("https://graph.facebook.com/{path}"))
            .query(query);
        let answer = request.timeout(Duration::from_secs(8)).send().await;
        // Without the address: it holds the token.
        answer
            .and_then(reqwest::Response::error_for_status)
            .map_err(reqwest::Error::without_url)
    };
    // Was this token made for our app? One made for another app must not work here.
    let ours = format!("{id}|{secret}");
    let info: Value = ask(
        "debug_token",
        &[("input_token", token), ("access_token", &ours)],
    )
    .await?
    .json()
    .await?;
    let info = &info["data"];
    let person = info["user_id"].as_str().filter(|id| !id.is_empty());
    anyhow::ensure!(
        info["is_valid"] == json!(true) && info["app_id"] == id && person.is_some(),
        "token rejected"
    );
    // The proof shows that the call comes from this server, not from someone who got hold of the token.
    let proof = hex(&hmac_sha256(secret.as_bytes(), token.as_bytes()));
    let fields = [
        ("fields", "id,name,email,picture.type(large)"),
        ("access_token", token),
        ("appsecret_proof", &proof),
    ];
    let profile: Value = ask("me", &fields).await?.json().await?;
    anyhow::ensure!(profile["id"].as_str() == person, "profile mismatch");
    Ok(profile)
}

async fn social_login(req: &Req, profile: Profile) -> Reply {
    let keep = is_truthy(req.field("keepMeSignedIn"));
    let known = if profile.id_field == "googleId" {
        "select * from users where google_id = $1 limit 1"
    } else {
        "select * from users where facebook_id = $1 limit 1"
    };
    if let Some(account) = db::first(&req.app.db, sqlx::query(known).bind(&profile.id)).await? {
        return start_session(req, &account, keep);
    }
    let address = normal(&profile.email);
    let nobody_knows = async || hash(BASE64_URL_SAFE_NO_PAD.encode(random::<32>())).await;
    let mut fields = Map::from_iter([
        (profile.id_field.to_owned(), json!(profile.id)),
        ("verified".to_owned(), json!(true)),
    ]);
    let account = if let Some(account) = by_email(&req.app, &address).await? {
        let avatar = if account["avatar"].is_null() {
            &profile.picture
        } else {
            &account["avatar"]
        };
        fields.insert("avatar".to_owned(), avatar.clone());
        // Whoever set the password of an unverified account may not own the address. Google or Facebook has now
        // proven who does, so that password stops working.
        if account["verified"] != json!(true) {
            fields.insert("password".to_owned(), nobody_knows().await?.into());
        }
        users::save(&req.app, &http::text(&account["id"]), &fields.into())
            .await?
            .unwrap_or(account)
    } else {
        let name = profile.name.trim();
        let name = if name.is_empty() {
            address.split('@').next().unwrap_or_default()
        } else {
            name
        };
        fields.insert("name".to_owned(), name.into());
        fields.insert("email".to_owned(), address.as_str().into());
        fields.insert("password".to_owned(), nobody_knows().await?.into());
        fields.insert("avatar".to_owned(), profile.picture);
        db::insert(&req.app.db, "users", &fields.into()).await?
    };
    start_session(req, &account, keep)
}
