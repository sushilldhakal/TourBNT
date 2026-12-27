//! The Cloudflare Turnstile check on public forms. Off until `TURNSTILE_SECRET_KEY` is set.

use std::time::Duration;

use axum::{http::StatusCode, response::Response};
use serde_json::{Value, json};

use crate::{auth, http::Req, reply};

const VERIFY_URL: &str = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Unless {
    Never,
    SignedIn,
}

/// The reply that refuses the request, or `None` to let it through. If Cloudflare can't be reached the
/// request goes through: a bot check must not be able to stop people signing up.
pub async fn check(req: &Req, unless: Unless) -> Option<Response> {
    let secret = req.app.config.turnstile_secret.as_deref()?;
    if unless == Unless::SignedIn && auth::session_id(&req.headers, &req.app).is_some() {
        return None;
    }
    let header = req
        .headers
        .get("x-turnstile-token")
        .and_then(|value| value.to_str().ok());
    let token = match req.field("turnstileToken") {
        Value::Null => header,
        sent => sent.as_str(),
    };
    let refused = |status, code: &str, message: &str| {
        Some(reply::value(
            status,
            &json!({ "error": { "code": code, "message": message } }),
        ))
    };
    let Some(token) = token.filter(|token| !token.is_empty()) else {
        let message = "Please complete the human check and try again.";
        return refused(StatusCode::BAD_REQUEST, "HUMAN_CHECK_REQUIRED", message);
    };

    let ip = req.ip();
    let form = [("secret", secret), ("response", token), ("remoteip", &ip)];
    let asked = async {
        let request = req.app.web.post(VERIFY_URL).timeout(Duration::from_secs(5));
        request.form(&form).send().await?.json::<Value>().await
    };
    match asked.await {
        Ok(answer) if answer["success"] == json!(true) => None,
        Ok(_) => {
            let message = "The human check failed. Please reload the page and try again.";
            refused(StatusCode::FORBIDDEN, "HUMAN_CHECK_FAILED", message)
        }
        Err(error) => {
            // Without the address: it would put the secret in the log if it ever moved to the query.
            tracing::error!(error = %error.without_url(), "Turnstile unreachable, request let through");
            None
        }
    }
}
