//! `/conversations`: contact and tour enquiries, and an admin's announcements, direct and group messages.

use std::collections::HashSet;

use axum::{
    Router,
    routing::{get, patch, post},
};
use serde_json::{Value, json};
use sqlx::{AssertSqlSafe, PgConnection};

use crate::{
    app::{App, AppState},
    auth::{self, User},
    db,
    email::{self, Notice},
    http::{Page, Reply, Req, created, ok, text},
    human::{self, Unless},
    json::{is_truthy, str},
    reply::ApiError,
};

const TABLE: &str = "conversations";
const UNKNOWN: ApiError = ApiError::NotFound("Conversation not found");
/// A conversation `c` with the people and tour it names.
const SHOWN: &str = "c.id, c.type, c.subject, c.status, f.id as \"from_user_id.id\", f.name as \"from_user_id.name\", f.email as \"from_user_id.email\", \
    c.guest_name, c.guest_email, t.id as \"tour_id.id\", t.title as \"tour_id.title\", t.code as \"tour_id.code\", t.cover_image as \"tour_id.cover_image\", \
    a.id as \"assigned_to.id\", a.name as \"assigned_to.name\", a.email as \"assigned_to.email\", c.is_broadcast, c.broadcast_audience, \
    c.allow_participant_replies, c.group_name, c.created_at, c.updated_at";
const FROM: &str = "from conversations c left join users f on f.id = c.from_user_id left join users a on a.id = c.assigned_to left join tours t on t.id = c.tour_id";

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(list).post(start))
        .route("/broadcast", post(broadcast))
        .route("/direct", post(direct))
        .route("/group", post(group))
        .route("/{conversation_id}", get(detail).delete(remove))
        .route("/{conversation_id}/people", get(people))
        .route("/{conversation_id}/messages", get(messages).post(send))
        .route("/{conversation_id}/read", post(read))
        .route("/{conversation_id}/assign", patch(assign))
        .route("/{conversation_id}/participants", post(invite))
        .route("/{conversation_id}/archive", patch(archive))
}

fn id(req: &Req) -> &str {
    req.param("conversation_id")
}

/// Fields without a value are left out, not null.
fn without_nulls(mut row: Value) -> Value {
    if let Some(fields) = row.as_object_mut() {
        fields.retain(|_, value| !value.is_null());
    }
    row
}

async fn show(app: &App, id: &str) -> Result<Value, ApiError> {
    let query = format!("select {SHOWN} {FROM} where c.id = $1");
    let row = db::first(&app.db, sqlx::query(AssertSqlSafe(query)).bind(id)).await?;
    row.map(without_nulls).ok_or(UNKNOWN)
}

/// The conversation, if this person takes part in it or is an admin.
async fn open(app: &App, id: &str, user: &User) -> Result<Value, ApiError> {
    let query = sqlx::query(
        "select *, from_user_id = $2 or exists (select 1 from conversation_participants p where p.conversation_id = c.id and p.user_id = $2) as mine \
         from conversations c where id = $1",
    );
    let found = db::first(&app.db, query.bind(id).bind(&user.id)).await?;
    let found = found.ok_or(UNKNOWN)?;
    if user.is_admin() || found["mine"] == true {
        return Ok(found);
    }
    Err(ApiError::forbidden(
        "You do not have access to this conversation",
    ))
}

/// The subject and message, which every new conversation needs.
fn words(req: &Req) -> Result<(String, String), ApiError> {
    let sent = |name| str(req.field(name)).trim().to_owned();
    let (subject, message) = (sent("subject"), sent("message"));
    if subject.is_empty() || message.is_empty() {
        return Err(ApiError::bad("subject and message are required"));
    }
    Ok((subject, message))
}

/// Saves a conversation with its first message and the people in it.
async fn open_new(
    conn: &mut PgConnection,
    fields: &Value,
    message: &str,
    people: &[String],
) -> Result<String, ApiError> {
    let row = db::insert(&mut *conn, TABLE, fields).await?;
    let id = str(&row["id"]).to_owned();
    join(&mut *conn, &id, people).await?;
    let first = json!({ "conversationId": id, "senderId": fields["fromUserId"], "role": "customer", "content": message });
    db::insert(conn, "conversation_messages", &first).await?;
    Ok(id)
}

async fn join(conn: &mut PgConnection, id: &str, people: &[String]) -> Result<(), ApiError> {
    sqlx::query(
        "insert into conversation_participants (conversation_id, user_id) select $1, unnest($2::text[]) on conflict do nothing",
    )
    .bind(id)
    .bind(people)
    .execute(conn)
    .await?;
    Ok(())
}

async fn start(req: Req) -> Reply {
    if let Some(refusal) = human::check(&req, Unless::SignedIn).await {
        return Ok(refusal);
    }
    let app = &req.app;
    let kind = str(req.field("type"));
    if !matches!(kind, "contact" | "enquiry") {
        return Err(ApiError::bad("type must be 'contact' or 'enquiry'"));
    }
    let (subject, message) = words(&req)?;
    let tour = req.field("tourId");
    if kind == "enquiry" && !is_truthy(tour) {
        return Err(ApiError::bad("tourId is required for a tour enquiry"));
    }
    let user = auth::session_id(&req.headers, app);
    let guest = |name| str(req.field(name)).trim();
    let (name, address) = (guest("guestName"), guest("guestEmail"));
    if user.is_none() && (name.is_empty() || address.is_empty()) {
        return Err(ApiError::bad(
            "guestName and guestEmail are required when not signed in",
        ));
    }
    let mut fields = json!({ "type": kind, "subject": subject, "fromUserId": user });
    if user.is_none() {
        fields["guestName"] = name.into();
        fields["guestEmail"] = address.into();
    }
    let mut sellers: Vec<String> = Vec::new();
    if kind == "enquiry" {
        sellers = sqlx::query_scalar("select user_id from tour_authors where tour_id = $1")
            .bind(text(tour))
            .fetch_all(&app.db)
            .await?;
        fields["tourId"] = tour.clone();
        // Shown as the one answering; every seller of the tour gets the conversation.
        fields["assignedTo"] = json!(sellers.first());
    }
    let mut tx = app.db.begin().await?;
    let id = open_new(&mut tx, &fields, &message, &sellers).await?;
    tx.commit().await?;
    email::later(app, Notice::EnquiryCreated, &id);
    created(show(app, &id).await?, "Conversation created")
}

async fn broadcast(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let app = &req.app;
    let (subject, message) = words(&req)?;
    let audience = str(req.field("broadcastAudience"));
    let wanted = match audience {
        "sellers" => "role not in ('user', 'subscriber')",
        "users" => "role = 'user'",
        "all" => "role <> 'subscriber'",
        _ => {
            return Err(ApiError::bad(
                "broadcastAudience must be 'sellers', 'users', or 'all'",
            ));
        }
    };
    let query = format!("select id from users where {wanted} or id = $1");
    let people: Vec<String> = sqlx::query_scalar(AssertSqlSafe(query))
        .bind(&user.id)
        .fetch_all(&app.db)
        .await?;
    let replies = match req.field("allowParticipantReplies") {
        Value::Null => json!(true),
        sent => sent.clone(),
    };
    let fields = json!({
        "type": "broadcast", "subject": subject, "fromUserId": user.id, "assignedTo": user.id, "isBroadcast": true,
        "broadcastAudience": audience, "allowParticipantReplies": replies, "groupName": req.field("groupName"),
    });
    let mut tx = app.db.begin().await?;
    let id = open_new(&mut tx, &fields, &message, &people).await?;
    tx.commit().await?;
    created(show(app, &id).await?, "Broadcast sent")
}

/// Goes on in the conversation this admin already has with that person, if there is one.
async fn direct(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let app = &req.app;
    let target = req.field("targetUserId");
    if !is_truthy(target) {
        return Err(ApiError::bad("targetUserId is required"));
    }
    let target = text(target);
    let (subject, message) = words(&req)?;
    if db::find(&app.db, "users", &target).await?.is_none() {
        return Err(ApiError::NotFound("Target user not found"));
    }
    let existing: Option<String> = sqlx::query_scalar(
        "select c.id from conversations c join conversation_participants p on p.conversation_id = c.id \
         where c.type = 'direct' and c.from_user_id = $1 and p.user_id = $2 order by c.last_message_at desc limit 1",
    )
    .bind(&user.id)
    .bind(&target)
    .fetch_optional(&app.db)
    .await?;
    let id = if let Some(id) = existing {
        say(app, &id, &user, &message).await?;
        id
    } else {
        let fields = json!({ "type": "direct", "subject": subject, "fromUserId": user.id, "assignedTo": target });
        let mut tx = app.db.begin().await?;
        let id = open_new(&mut tx, &fields, &message, &[user.id, target]).await?;
        tx.commit().await?;
        id
    };
    created(show(app, &id).await?, "Message sent")
}

/// The ids without repeats, if everyone exists.
async fn known(app: &App, ids: Vec<String>) -> Result<Vec<String>, ApiError> {
    let mut seen = HashSet::new();
    let ids: Vec<String> = ids
        .into_iter()
        .filter(|id| seen.insert(id.clone()))
        .collect();
    if ids.is_empty() {
        return Err(ApiError::bad("At least one participant is required"));
    }
    let found: Vec<String> = sqlx::query_scalar("select id from users where id = any($1)")
        .bind(&ids)
        .fetch_all(&app.db)
        .await?;
    let missing: Vec<&str> = ids
        .iter()
        .filter(|id| !found.contains(id))
        .map(String::as_str)
        .collect();
    if !missing.is_empty() {
        return Err(ApiError::bad(format!(
            "Unknown user id(s): {}",
            missing.join(", ")
        )));
    }
    Ok(ids)
}

fn people_sent(req: &Req, field: &str) -> Option<Vec<String>> {
    let ids = req.field(field).as_array().filter(|ids| !ids.is_empty())?;
    Some(ids.iter().map(text).collect())
}

async fn group(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let app = &req.app;
    let (subject, message) = words(&req)?;
    let mut people = people_sent(&req, "participantIds")
        .ok_or_else(|| ApiError::bad("participantIds must be a non-empty array"))?;
    people.retain(|id| *id != user.id);
    let mut people = known(app, people).await?;
    let fields = json!({
        "type": "group", "subject": subject, "fromUserId": user.id, "assignedTo": user.id, "groupName": req.field("groupName"),
        "allowParticipantReplies": true,
    });
    people.push(user.id);
    let mut tx = app.db.begin().await?;
    let id = open_new(&mut tx, &fields, &message, &people).await?;
    tx.commit().await?;
    created(show(app, &id).await?, "Group conversation created")
}

async fn list(user: User, req: Req) -> Reply {
    let app = &req.app;
    let number = |name, otherwise| {
        let number = req.query.integer(name).filter(|number| *number != 0);
        number.unwrap_or(otherwise)
    };
    let page = Page {
        page: number("page", 1).max(1),
        limit: number("limit", 20).clamp(1, 100),
    };
    let status = req.query.text("status");
    let status = status.filter(|status| ["open", "replied", "closed"].contains(status));
    let wanted = "($1 or c.from_user_id = $2 or c.id in (select conversation_id from conversation_participants where user_id = $2)) \
        and ($3::text is null or c.status::text = $3)";
    // `other`: someone else in it. `recipient`: whom an admin's message went to.
    let rows = format!(
        "select {SHOWN}, f.role as from_role, a.role as assignee_role, me.id is not null as is_member, coalesce(me.is_archived, false) as is_archived, \
           (select jsonb_build_object('name', u.name, 'role', u.role) from conversation_participants p join users u on u.id = p.user_id \
             where p.conversation_id = c.id and u.id <> $2 limit 1) as other, \
           (select jsonb_build_object('name', u.name, 'role', u.role) from conversation_participants p join users u on u.id = p.user_id \
             where p.conversation_id = c.id and u.id <> c.from_user_id and u.role <> 'admin' limit 1) as recipient, \
           (select count(*) from conversation_messages m where m.conversation_id = c.id and m.sender_id is distinct from $2 \
             and (me.last_read_at is null or m.created_at > me.last_read_at)) as unread_count, \
           last.content as last_message, coalesce(last.created_at, c.updated_at) as last_message_at, coalesce(last.sender_id = $2, false) as last_message_from_me \
         {FROM} left join conversation_participants me on me.conversation_id = c.id and me.user_id = $2 \
         left join lateral (select content, created_at, sender_id from conversation_messages m where m.conversation_id = c.id order by m.created_at desc limit 1) last on true \
         where {wanted} order by c.last_message_at desc limit $4 offset $5"
    );
    let total = format!("select count(*) from conversations c where {wanted}");
    let bound = |sql: String| {
        let query = sqlx::query(AssertSqlSafe(sql)).bind(user.is_admin());
        query.bind(&user.id).bind(status)
    };
    let (rows, total) = tokio::try_join!(
        db::all(&app.db, bound(rows).bind(page.limit).bind(page.offset())),
        db::count(&app.db, bound(total)),
    )?;
    let items: Vec<Value> = rows.into_iter().map(|row| in_list(row, &user)).collect();
    page.reply(&items, total, "Conversations retrieved")
}

/// Works out whom the conversation is with, as this person sees it.
fn in_list(mut row: Value, user: &User) -> Value {
    let mut take = |name: &str| {
        let fields = row.as_object_mut();
        fields
            .and_then(|fields| fields.shift_remove(name))
            .unwrap_or_default()
    };
    let (from_role, assignee_role) = (take("fromRole"), take("assigneeRole"));
    let (other, recipient) = (take("other"), take("recipient"));
    let is_member = take("isMember") == true;
    let from = &row["fromUserId"];
    let mine = from["id"] == *user.id;
    let contact = if !from.is_null() && !mine {
        if user.is_admin() && from_role == "admin" && !recipient.is_null() {
            recipient
        } else {
            json!({ "name": from["name"], "role": from_role })
        }
    } else if mine {
        let assignee = &row["assignedTo"];
        if !other.is_null() {
            other
        } else if !assignee.is_null() && assignee["id"] != *user.id {
            json!({ "name": assignee["name"], "role": assignee_role })
        } else {
            Value::Null
        }
    } else {
        let name = [&row["guestName"], &row["guestEmail"]]
            .into_iter()
            .find(|name| !name.is_null());
        name.map_or(Value::Null, |name| json!({ "name": name, "role": "guest" }))
    };
    let to_many = row["isBroadcast"] == true || ["group", "broadcast"].contains(&str(&row["type"]));
    if !to_many {
        row["contactName"] = contact["name"].clone();
        row["contactRole"] = contact["role"].clone();
    }
    if !is_member && !mine {
        row["unreadCount"] = 0.into();
    }
    without_nulls(row)
}

async fn detail(user: User, req: Req) -> Reply {
    open(&req.app, id(&req), &user).await?;
    ok(show(&req.app, id(&req)).await?, "Conversation retrieved")
}

/// Who is in the conversation: first the person it is with, then everyone else.
async fn people(user: User, req: Req) -> Reply {
    const MESSAGE: &str = "Conversation people retrieved";
    let app = &req.app;
    let row = open(app, id(&req), &user).await?;
    if row["isBroadcast"] == true {
        let count = sqlx::query(
            "select count(*) from conversation_participants where conversation_id = $1",
        );
        let count = db::count(&app.db, count.bind(id(&req))).await?;
        let data = json!({ "isBroadcast": true, "recipientCount": count, "people": [], "others": [], "guest": null });
        return ok(data, MESSAGE);
    }
    let members: Vec<String> = sqlx::query_scalar(
        "select user_id from conversation_participants where conversation_id = $1 and user_id <> $2 limit 25",
    )
    .bind(id(&req))
    .bind(&user.id)
    .fetch_all(&app.db)
    .await?;
    let not_me = |value: &Value| {
        value
            .as_str()
            .filter(|id| *id != user.id)
            .map(str::to_owned)
    };
    let (from, assignee) = (not_me(&row["fromUserId"]), not_me(&row["assignedTo"]));
    let mut ids = members.clone();
    ids.extend(from.clone());
    ids.extend(assignee.clone());
    let query = sqlx::query(
        "select u.id, u.name, u.email, u.phone, u.avatar, u.role, u.verified, \
           coalesce(u.seller_info->>'companyName', (select name from business_partners p where p.owner_id = u.id limit 1)) as company, \
           coalesce((select jsonb_agg(jsonb_build_object('name', p.name, 'type', p.type)) from business_partners p where p.owner_id = u.id), '[]') as businesses, \
           u.seller_info->>'website' as website, \
           nullif(concat_ws(', ', nullif(u.seller_info->'businessAddress'->>'city', ''), nullif(u.seller_info->'businessAddress'->>'country', '')), '') as location, \
           u.created_at as member_since from users u where u.id = any($1)",
    );
    let found = db::all(&app.db, query.bind(ids)).await?;
    let find = |id: &String| found.iter().find(|person| person["id"] == **id);
    let members: Vec<&Value> = members.iter().filter_map(find).collect();
    let from = from.as_ref().and_then(find);
    let assignee = assignee.as_ref().and_then(find);
    let first: Vec<&Value> = if row["fromUserId"] == *user.id {
        if members.is_empty() {
            assignee.into_iter().collect()
        } else {
            members.clone()
        }
    } else if let Some(from) = from {
        let mut to = Vec::new();
        if user.is_admin() && from["role"] == "admin" {
            to.clone_from(&members);
            to.retain(|person| person["id"] != from["id"] && person["role"] != "admin");
        }
        if to.is_empty() { vec![from] } else { to }
    } else {
        Vec::new()
    };
    let mut others: Vec<&Value> = Vec::new();
    for person in from.into_iter().chain(assignee).chain(members) {
        let shown = first
            .iter()
            .chain(&others)
            .any(|known| known["id"] == person["id"]);
        if !shown {
            others.push(person);
        }
    }
    let is_guest = row["fromUserId"].is_null()
        && (is_truthy(&row["guestName"]) || is_truthy(&row["guestEmail"]));
    let guest = is_guest.then(|| json!({ "name": row["guestName"], "email": row["guestEmail"] }));
    let data = json!({ "isBroadcast": false, "recipientCount": null, "people": first, "others": others, "guest": guest });
    ok(data, MESSAGE)
}

async fn said(app: &App, id: &str) -> Result<Vec<Value>, ApiError> {
    let query = sqlx::query(
        "select * from (select m.id, m.conversation_id, m.role, m.content, m.created_at, u.id as \"sender_id.id\", u.name as \"sender_id.name\", u.email as \"sender_id.email\" \
         from conversation_messages m left join users u on u.id = m.sender_id where m.conversation_id = $1 order by m.created_at desc, m.id desc limit 200) newest order by created_at, id",
    );
    let rows = db::all(&app.db, query.bind(id)).await?;
    Ok(rows.into_iter().map(without_nulls).collect())
}

async fn messages(user: User, req: Req) -> Reply {
    open(&req.app, id(&req), &user).await?;
    let messages = said(&req.app, id(&req)).await?;
    let data = json!({ "messages": messages, "hasMore": false, "nextCursor": null, "page": 1, "limit": 200 });
    ok(data, "Messages retrieved")
}

async fn send(user: User, req: Req) -> Reply {
    let content = str(req.field("content")).trim();
    if content.is_empty() {
        return Err(ApiError::bad("content is required"));
    }
    say(&req.app, id(&req), &user, content).await?;
    email::answer_guest(&req.app, id(&req), content);
    created(said(&req.app, id(&req)).await?, "Reply sent")
}

async fn say(app: &App, id: &str, user: &User, content: &str) -> Result<(), ApiError> {
    let row = open(app, id, user).await?;
    let mine = row["fromUserId"] == *user.id;
    if row["isBroadcast"] == true
        && row["allowParticipantReplies"] != true
        && !mine
        && !user.is_admin()
    {
        return Err(ApiError::forbidden(
            "Replies are disabled for this announcement",
        ));
    }
    let (role, status) = if mine {
        ("customer", "open")
    } else {
        ("support", "replied")
    };
    let mut tx = app.db.begin().await?;
    let message =
        json!({ "conversationId": id, "senderId": user.id, "role": role, "content": content });
    db::insert(&mut *tx, "conversation_messages", &message).await?;
    // A new message brings it back for people who had put it away.
    sqlx::query("update conversation_participants set is_archived = false where conversation_id = $1 and is_archived")
        .bind(id)
        .execute(&mut *tx)
        .await?;
    mark(&mut tx, id, user, "last_read_at", "clock_timestamp()").await?;
    sqlx::query(
        "update conversations set status = $2::text::conversation_status, last_message_at = now(), updated_at = now() where id = $1",
    )
    .bind(id)
    .bind(status)
    .execute(&mut *tx)
    .await?;
    tx.commit().await?;
    Ok(())
}

/// Sets one column of this person's place in the conversation, adding them to it if needed.
async fn mark(
    conn: &mut PgConnection,
    id: &str,
    user: &User,
    column: &str,
    value: &str,
) -> Result<(), ApiError> {
    let query = format!(
        "insert into conversation_participants (conversation_id, user_id, {column}) values ($1, $2, {value}) \
         on conflict (conversation_id, user_id) do update set {column} = excluded.{column}"
    );
    sqlx::query(AssertSqlSafe(query))
        .bind(id)
        .bind(&user.id)
        .execute(conn)
        .await?;
    Ok(())
}

async fn read(user: User, req: Req) -> Reply {
    open(&req.app, id(&req), &user).await?;
    let mut conn = req.app.db.acquire().await?;
    mark(&mut conn, id(&req), &user, "last_read_at", "now()").await?;
    ok(Value::Null, "Marked as read")
}

async fn archive(user: User, req: Req) -> Reply {
    open(&req.app, id(&req), &user).await?;
    let mut conn = req.app.db.acquire().await?;
    mark(&mut conn, id(&req), &user, "is_archived", "true").await?;
    ok(Value::Null, "Conversation archived")
}

async fn assign(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let app = &req.app;
    if !is_truthy(req.field("userId")) {
        return Err(ApiError::bad("userId is required"));
    }
    let to = text(req.field("userId"));
    if db::find(&app.db, "users", &to).await?.is_none() {
        return Err(ApiError::NotFound("User not found"));
    }
    let changed = db::update(&app.db, TABLE, id(&req), &json!({ "assignedTo": to })).await?;
    changed.ok_or(UNKNOWN)?;
    join(&mut *app.db.acquire().await?, id(&req), &[to]).await?;
    ok(show(app, id(&req)).await?, "Conversation assigned")
}

async fn invite(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let app = &req.app;
    let people = people_sent(&req, "userIds")
        .ok_or_else(|| ApiError::bad("userIds must be a non-empty array"))?;
    let row = show(app, id(&req)).await?;
    let people = known(app, people).await?;
    join(&mut *app.db.acquire().await?, id(&req), &people).await?;
    ok(row, "Participants added")
}

async fn remove(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let removed = sqlx::query("delete from conversations where id = $1")
        .bind(id(&req))
        .execute(&req.app.db)
        .await?;
    if removed.rows_affected() == 0 {
        return Err(UNKNOWN);
    }
    ok(Value::Null, "Conversation deleted")
}
