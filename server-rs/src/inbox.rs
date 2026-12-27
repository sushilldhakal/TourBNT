//! A person's notifications (`/notifications`) and the newsletter list (`/subscribers`).

use axum::{
    Router,
    http::StatusCode,
    routing::{delete, get, patch, post},
};
use serde_json::{Value, json};

use crate::{
    app::AppState,
    auth::User,
    db,
    http::{self, Reply, Req, no_content, ok, old_error},
    human, reply,
};

pub fn notifications() -> Router<AppState> {
    Router::new()
        .route("/", get(list))
        .route("/{id}/read", patch(mark_read))
        .route("/{id}", delete(remove))
}

pub fn subscribers() -> Router<AppState> {
    Router::new()
        .route("/", get(all_subscribers).post(subscribe))
        .route("/unsubscribe", post(unsubscribe))
        .route("/{email}", delete(remove_subscriber))
}

async fn list(user: User, req: Req) -> Reply {
    let page = req.page();
    let unread_only = req.query.text("unreadOnly") == Some("true");
    let rows = sqlx::query(
        "select n.*, u.id as \"sender.id\", u.name as \"sender.name\", u.email as \"sender.email\" \
         from notifications n left join users u on u.id = n.sender_id \
         where n.recipient_id = $1 and not (n.is_read and $2) order by n.created_at desc limit $3 offset $4",
    );
    let total = sqlx::query(
        "select count(*) from notifications where recipient_id = $1 and not (is_read and $2)",
    );
    let unread =
        sqlx::query("select count(*) from notifications where recipient_id = $1 and not is_read");
    let (items, total, unread) = tokio::try_join!(
        db::all(
            &req.app.db,
            rows.bind(&user.id)
                .bind(unread_only)
                .bind(page.limit)
                .bind(page.offset())
        ),
        db::count(&req.app.db, total.bind(&user.id).bind(unread_only)),
        db::count(&req.app.db, unread.bind(&user.id)),
    )?;
    let body = json!({ "success": true, "items": items, "pagination": page.meta(total), "unreadCount": unread });
    Ok(reply::value(StatusCode::OK, &body))
}

fn not_found(req: &Req) -> Reply {
    let message = "Notification not found";
    Ok(old_error(
        StatusCode::NOT_FOUND,
        "NOTIFICATION_NOT_FOUND",
        message,
        None,
        req.short_path(),
    ))
}

async fn mark_read(user: User, req: Req) -> Reply {
    let query = sqlx::query(
        "update notifications set is_read = true, read_at = now() where id = $1 and recipient_id = $2 returning *",
    );
    match db::first(&req.app.db, query.bind(req.param("id")).bind(&user.id)).await? {
        Some(notification) => ok(notification, "Notification marked as read"),
        None => not_found(&req),
    }
}

async fn remove(user: User, req: Req) -> Reply {
    let query = sqlx::query("delete from notifications where id = $1 and recipient_id = $2");
    let done = query
        .bind(req.param("id"))
        .bind(&user.id)
        .execute(&req.app.db)
        .await?;
    if done.rows_affected() == 0 {
        not_found(&req)
    } else {
        no_content()
    }
}

/// Something, an @, something, a dot, something, without spaces: `^[^\s@]+@[^\s@]+\.[^\s@]+$`.
pub fn is_email(text: &str) -> bool {
    let Some((name, domain)) = text.split_once('@') else {
        return false;
    };
    let dotted = domain
        .char_indices()
        .any(|(at, c)| c == '.' && at > 0 && at + 1 < domain.len());
    !name.is_empty() && dotted && !domain.contains('@') && !text.contains(char::is_whitespace)
}

fn normal(email: &str) -> String {
    email.trim().to_lowercase()
}

/// The unsubscribe token is left out: anyone can enter someone else's address here.
async fn subscribe(req: Req) -> Reply {
    if let Some(refused) = human::check(&req, human::Unless::SignedIn).await {
        return Ok(refused);
    }
    let email = normal(req.field("email").as_str().unwrap_or_default());
    if !is_email(&email) {
        let details = json!({ "email": "A valid email is required" });
        return Ok(old_error(
            StatusCode::BAD_REQUEST,
            "VALIDATION_ERROR",
            "Invalid request data",
            Some(details),
            req.short_path(),
        ));
    }
    // Someone who left earlier and signs up again is welcome back; anyone else is already on the list.
    let query = sqlx::query(
        "insert into subscribers (email) values ($1) on conflict (email) do update \
           set unsubscribed_at = null, subscribed_at = now(), updated_at = now() \
           where subscribers.unsubscribed_at is not null returning id, email, subscribed_at",
    );
    let Some(subscriber) = db::first(&req.app.db, query.bind(email)).await? else {
        let details = json!({ "email": "This email is already subscribed to the newsletter" });
        return Ok(old_error(
            StatusCode::CONFLICT,
            "DUPLICATE_SUBSCRIPTION",
            "Email is already subscribed",
            Some(details),
            req.short_path(),
        ));
    };
    let body =
        json!({ "message": "Successfully subscribed to newsletter", "subscriber": subscriber });
    Ok(reply::value(StatusCode::CREATED, &body))
}

async fn all_subscribers(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let page = req.page();
    let rows = sqlx::query(
        "select id, email, subscribed_at, unsubscribed_at, created_at from subscribers \
         order by created_at desc limit $1 offset $2",
    );
    let (items, total) = tokio::try_join!(
        db::all(&req.app.db, rows.bind(page.limit).bind(page.offset())),
        db::count(&req.app.db, sqlx::query("select count(*) from subscribers")),
    )?;
    page.reply(&items, total, "Subscribers retrieved successfully")
}

/// The token from the email link is the credential. Unsubscribing twice is fine.
async fn unsubscribe(req: Req) -> Reply {
    let invalid = |status, code: &str| {
        let error = json!({ "code": code, "message": "This unsubscribe link is not valid." });
        Ok(reply::value(status, &json!({ "error": error })))
    };
    let token = match req.query.raw("token") {
        Some(token) => token.trim().to_owned(),
        None => http::text(req.field("token")).trim().to_owned(),
    };
    if token.len() < 16 {
        return invalid(StatusCode::BAD_REQUEST, "VALIDATION_ERROR");
    }
    let known: Option<Value> = db::first(
        &req.app.db,
        sqlx::query(
            "update subscribers set updated_at = case when unsubscribed_at is null then now() else updated_at end, \
               unsubscribed_at = coalesce(unsubscribed_at, now()) where unsubscribe_token = $1 returning id",
        )
        .bind(token),
    )
    .await?;
    if known.is_none() {
        return invalid(StatusCode::NOT_FOUND, "NOT_FOUND");
    }
    Ok(reply::value(
        StatusCode::OK,
        &json!({ "message": "You have been unsubscribed." }),
    ))
}

async fn remove_subscriber(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let email = normal(req.param("email"));
    if !is_email(&email) {
        let details = json!({ "email": "Please provide a valid email address" });
        return Ok(old_error(
            StatusCode::BAD_REQUEST,
            "VALIDATION_ERROR",
            "Invalid email format",
            Some(details),
            req.short_path(),
        ));
    }
    let done = sqlx::query("delete from subscribers where email = $1")
        .bind(email)
        .execute(&req.app.db)
        .await?;
    if done.rows_affected() == 0 {
        return Ok(old_error(
            StatusCode::NOT_FOUND,
            "NOT_FOUND",
            "Email not found in subscription list",
            None,
            req.short_path(),
        ));
    }
    no_content()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn addresses_need_a_name_and_a_dotted_domain() {
        for good in ["a@b.co", "first.last@mail.example.com"] {
            assert!(is_email(good), "{good}");
        }
        for bad in [
            "", "a", "@b.co", "a@b", "a@.co", "a@b.", "a b@c.co", "a@b@c.co",
        ] {
            assert!(!is_email(bad), "{bad}");
        }
    }
}
