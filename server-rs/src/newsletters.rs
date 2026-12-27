//! `/newsletters`: an admin's mail to everyone who subscribed.

use std::time::Duration;

use axum::{Router, http::StatusCode, routing::get};
use serde_json::{Value, json};

use crate::{
    app::{App, AppState},
    auth::User,
    db, email,
    http::{Reply, Req, ok, with_status},
    inbox,
    json::str,
    reply::ApiError,
};

const TABLE: &str = "newsletters";
/// Between two emails, to stay below the mail provider's limits.
const GAP: Duration = Duration::from_millis(120);

pub fn routes() -> Router<AppState> {
    Router::new().route("/", get(list).post(add))
}

async fn list(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let items = sqlx::query("select * from newsletters order by created_at desc limit 50");
    let active = sqlx::query("select count(*) from subscribers where unsubscribed_at is null");
    let (items, active) =
        tokio::try_join!(db::all(&req.app.db, items), db::count(&req.app.db, active))?;
    ok(
        json!({ "items": items, "activeSubscribers": active }),
        "Newsletters",
    )
}

async fn add(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let app = &req.app;
    let (subject, body) = (req.trimmed("subject"), req.trimmed("body"));
    if !(3..=150).contains(&subject.encode_utf16().count()) {
        return Err(ApiError::bad(
            "Subject must be between 3 and 150 characters.",
        ));
    }
    if body.encode_utf16().count() < 10 {
        return Err(ApiError::bad("Write a message first."));
    }
    let test = req.trimmed("testEmail");
    if !test.is_empty() {
        if !inbox::is_email(&test) {
            return Err(ApiError::bad("Enter a valid test email address."));
        }
        let subject = format!("[Test] {subject}");
        let token = "test-token-not-a-real-subscriber";
        let mail = email::newsletter(&app.config.site_url, &test, &subject, &body, token);
        if !email::send(app, mail).await {
            return Err(ApiError::status(
                StatusCode::BAD_GATEWAY,
                "The test email could not be sent. Check the email settings on the server.",
            ));
        }
        return ok(json!({ "sent": 1 }), "Test email sent");
    }
    let people: Vec<(String, String)> = sqlx::query_as(
        "select email, unsubscribe_token from subscribers where unsubscribed_at is null",
    )
    .fetch_all(&app.db)
    .await?;
    if people.is_empty() {
        return Err(ApiError::bad("There are no active subscribers to send to."));
    }
    let fields = json!({ "subject": subject, "body": body, "sentBy": user.id, "recipientCount": people.len() });
    let saved = db::insert(&app.db, TABLE, &fields).await?;
    let (app, newsletter) = (app.clone(), saved.clone());
    tokio::spawn(async move { send_all(&app, &newsletter, people).await });
    with_status(StatusCode::ACCEPTED, saved, "Newsletter is being sent")
}

/// shortcut: a restart stops the sending halfway, as in Node; keep a row per email once the list is long.
async fn send_all(app: &App, newsletter: &Value, people: Vec<(String, String)>) {
    let site = &app.config.site_url;
    let (id, subject, body) = (
        str(&newsletter["id"]),
        str(&newsletter["subject"]),
        str(&newsletter["body"]),
    );
    let save = |fields: Value| async move {
        if let Err(error) = db::update(&app.db, TABLE, id, &fields).await {
            tracing::warn!(%error, id, "newsletter progress not saved");
        }
    };
    let (mut sent, mut failed) = (0, 0);
    for (to, token) in people {
        if email::send(app, email::newsletter(site, &to, subject, body, &token)).await {
            sent += 1;
        } else {
            failed += 1;
        }
        if (sent + failed) % 20 == 0 {
            save(json!({ "sentCount": sent, "failedCount": failed })).await;
        }
        tokio::time::sleep(GAP).await;
    }
    let status = if sent == 0 { "failed" } else { "sent" };
    save(json!({ "sentCount": sent, "failedCount": failed, "status": status, "sentAt": crate::http::now() })).await;
    tracing::info!(id, sent, failed, "newsletter delivered");
}
