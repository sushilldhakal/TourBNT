//! Notifications shown in a person's dashboard.

use serde_json::{Value, json};

use crate::{app::App, db};

pub struct Note<'a> {
    pub to: &'a str,
    pub from: Option<&'a str>,
    pub kind: &'a str,
    pub title: &'a str,
    pub message: String,
    pub data: Value,
}

/// A failure is only logged: the change it reports is already saved.
pub async fn send(app: &App, note: Note<'_>) {
    let fields = json!({
        "recipientId": note.to,
        "senderId": note.from,
        "type": note.kind,
        "title": note.title,
        "message": note.message,
        "data": note.data,
    });
    if let Err(error) = db::insert(&app.db, "notifications", &fields).await {
        tracing::error!(%error, kind = note.kind, "notification not saved");
    }
}
