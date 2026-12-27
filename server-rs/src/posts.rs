//! Blog posts and their comments: `/posts` and `/comments`.

use std::collections::HashMap;

use axum::{
    Router,
    http::{HeaderValue, header},
    routing::{get, patch, post},
};
use serde_json::{Value, json};
use sqlx::AssertSqlSafe;

use crate::{
    app::{App, AppState},
    auth::{User, Viewer},
    db,
    http::{self, Page, Reply, Req, created, no_content, ok},
    json::is_truthy,
    reply::ApiError,
};

const STATUSES: [&str; 3] = ["Draft", "Published", "Archived"];
const MAX_COMMENT: usize = 2000;
/// A comment and its writer.
const COMMENTS: &str = "select c.*, u.id as \"user.id\", u.name as \"user.name\", u.avatar as \"user.avatar\" \
    from comments c left join users u on u.id = c.user_id";

pub fn posts() -> Router<AppState> {
    Router::new()
        .route("/", get(list).post(add))
        .route("/user", get(own_list))
        .route("/user/{user_id}", get(own_missing))
        .route("/{post_id}", get(detail).patch(edit).delete(remove))
        .route("/{post_id}/comments", get(post_comments).post(comment))
        .route("/{post_id}/related", get(related))
        .route("/comment/post/{post_id}", get(post_comments))
        .route("/comment/unapproved/count", get(waiting_count))
        .route("/comment/reply/{comment_id}", post(reply_to))
        .route("/comment/like/{comment_id}", patch(like))
        .route("/comment/view/{comment_id}", patch(count_view))
        .route("/comment/{comment_id}/replies", get(with_replies))
        // For POST the last part is the post's id, for the others the comment's.
        .route(
            "/comment/{comment_id}",
            post(comment).patch(moderate).delete(remove_comments),
        )
}

pub fn comments() -> Router<AppState> {
    Router::new()
        .route("/", get(all_comments))
        .route("/unapproved/count", get(staff_waiting_count))
        .route(
            "/{comment_id}/replies",
            get(signed_in_replies).post(reply_to),
        )
        .route("/{comment_id}/likes", post(like))
}

/// Tags arrive as a list, a JSON list, or one plain word.
fn tags(value: &Value) -> Vec<String> {
    let parsed = match value {
        Value::String(text) => serde_json::from_str(text).unwrap_or_else(|_| value.clone()),
        other => other.clone(),
    };
    let items = match parsed {
        Value::Array(items) => items,
        single => vec![single],
    };
    items
        .iter()
        .map(http::text)
        .filter(|tag| !tag.is_empty())
        .collect()
}

fn check_status(value: &Value) -> Result<(), ApiError> {
    if value
        .as_str()
        .is_some_and(|status| STATUSES.contains(&status))
    {
        return Ok(());
    }
    Err(ApiError::bad(
        "Status must be one of: Draft, Published, Archived",
    ))
}

fn switched_on(value: &Value) -> bool {
    *value == json!(true) || *value == json!("true")
}

fn content(value: &Value) -> String {
    value
        .as_str()
        .map_or_else(|| value.to_string(), str::to_owned)
}

async fn list(req: Req) -> Reply {
    let sort = req.sort(&["createdAt", "updatedAt", "title", "views"])?;
    let (field, ascending) = sort.unwrap_or_else(|| {
        let field = req.query.text("sortBy").unwrap_or("createdAt");
        (field, req.query.text("sortOrder") == Some("asc"))
    });
    let column = match field {
        "updatedAt" => "p.updated_at",
        "title" => "p.title",
        "views" => "p.views",
        _ => "p.created_at",
    };
    let direction = if ascending { "asc" } else { "desc" };
    let author = req.query.text("author");
    let tag: Option<String> = req
        .query
        .text("tag")
        .map(|tag| tag.trim().chars().take(50).collect())
        .filter(|tag: &String| !tag.is_empty());
    let page = req.page();
    let filter = "p.status = 'Published' and ($1::text is null or p.author_id = $1) and ($2::text is null or \
        exists (select 1 from jsonb_array_elements_text(p.tags) t where lower(t) = lower($2)))";

    req.cached("posts", 120, async {
        let rows = format!(
            "select p.*, u.id as \"author.id\", u.name as \"author.name\" from posts p \
             left join users u on u.id = p.author_id where {filter} order by {column} {direction} limit $3 offset $4"
        );
        let total = format!("select count(*) from posts p where {filter}");
        let (items, total) = tokio::try_join!(
            db::all(&req.app.db, sqlx::query(AssertSqlSafe(rows)).bind(author).bind(&tag).bind(page.limit).bind(page.offset())),
            db::count(&req.app.db, sqlx::query(AssertSqlSafe(total)).bind(author).bind(&tag)),
        )?;
        Ok(page.body(&items, total, "Posts retrieved successfully"))
    })
    .await
}

async fn add(user: User, req: Req) -> Reply {
    user.allow(&["admin", "seller"])?;
    let title = req
        .field("title")
        .as_str()
        .filter(|title| !title.trim().is_empty());
    let (Some(title), true) = (title, is_truthy(req.field("content"))) else {
        return Err(ApiError::bad("Title and content are required"));
    };
    let status = req.field("status");
    if is_truthy(status) {
        check_status(status)?;
    }
    let mut fields = json!({
        "title": title,
        "content": content(req.field("content")),
        "authorId": user.id,
        "tags": tags(req.field("tags")),
        "enableComments": req.sent("enableComments").is_none_or(switched_on),
        "status": if is_truthy(status) { status.clone() } else { json!("Draft") },
    });
    if let Some(image) = req.sent("image") {
        fields["image"] = image.clone();
    }
    let saved = db::insert(&req.app.db, "posts", &fields).await?;
    changed(&req.app).await;
    created(saved, "Post created successfully")
}

async fn changed(app: &App) {
    app.invalidate(&["posts", "home-feed"]).await;
}

async fn own_list(user: User, req: Req) -> Reply {
    let query = sqlx::query(
        "select p.*, u.id as \"author.id\", u.name as \"author.name\", \
           (select count(*) from comments where post_id = p.id) as comments_count \
         from posts p left join users u on u.id = p.author_id \
         where $1::text is null or p.author_id = $1 order by p.created_at desc",
    )
    .bind((!user.is_admin()).then_some(&user.id));
    ok(
        db::all(&req.app.db, query).await?,
        "User posts retrieved successfully",
    )
}

/// Node reads a parameter this route doesn't have, so it never finds a post. Nothing calls it.
async fn own_missing(_user: User) -> ApiError {
    ApiError::NotFound("Post not found")
}

const WITH_AUTHOR: &str = "select p.*, u.id as \"author.id\", u.name as \"author.name\", u.avatar as \"author.avatar\" \
    from posts p left join users u on u.id = p.author_id where p.id = $1";

async fn detail(viewer: Option<Viewer>, req: Req) -> Reply {
    let id = req.param("post_id").to_owned();
    let app = req.app.clone();
    let counted = id.clone();
    tokio::spawn(async move {
        let query = sqlx::query("update posts set views = views + 1 where id = $1").bind(counted);
        if let Err(error) = query.execute(&app.db).await {
            tracing::error!(%error, "post view not counted");
        }
    });
    let found = db::first(&req.app.db, sqlx::query(WITH_AUTHOR).bind(&id)).await?;
    // Drafts are for their author and admins only.
    let post = found
        .filter(|post| {
            post["status"] == "Published" || moderates(viewer.as_ref(), &post["authorId"])
        })
        .ok_or(ApiError::NotFound("Post not found"))?;
    let breadcrumbs = json!([{ "label": post["title"], "url": format!("/{id}") }]);
    ok(
        json!({ "post": post, "breadcrumbs": breadcrumbs }),
        "Post retrieved successfully",
    )
}

fn moderates(viewer: Option<&Viewer>, author: &Value) -> bool {
    viewer.is_some_and(|viewer| viewer.is_admin || *author == viewer.id.as_str())
}

/// The post, if it exists and belongs to `user` (or `user` is an admin).
async fn owned(req: &Req, user: &User, refusal: &'static str) -> Result<(), ApiError> {
    let author: Option<String> = sqlx::query_scalar("select author_id from posts where id = $1")
        .bind(req.param("post_id"))
        .fetch_optional(&req.app.db)
        .await?;
    match author {
        None => Err(ApiError::NotFound("Post not found")),
        Some(author) if author == user.id || user.is_admin() => Ok(()),
        Some(_) => Err(ApiError::forbidden(refusal)),
    }
}

async fn remove(user: User, req: Req) -> Reply {
    owned(&req, &user, "You are not authorized to delete this post").await?;
    sqlx::query("delete from posts where id = $1")
        .bind(req.param("post_id"))
        .execute(&req.app.db)
        .await?;
    changed(&req.app).await;
    no_content()
}

async fn edit(user: User, req: Req) -> Reply {
    owned(&req, &user, "You are not authorized to edit this post").await?;
    let mut fields = json!({});
    for name in ["title", "image"] {
        if let Some(value) = req.sent(name) {
            fields[name] = value.clone();
        }
    }
    if let Some(status) = req.sent("status") {
        check_status(status)?;
        fields["status"] = status.clone();
    }
    if let Some(value) = req.sent("content") {
        fields["content"] = content(value).into();
    }
    if let Some(value) = req.sent("tags") {
        fields["tags"] = tags(value).into();
    }
    if let Some(value) = req.sent("enableComments") {
        fields["enableComments"] = switched_on(value).into();
    }
    let id = req.param("post_id");
    db::update(&req.app.db, "posts", id, &fields).await?;
    let post = db::first(&req.app.db, sqlx::query(WITH_AUTHOR).bind(id)).await?;
    changed(&req.app).await;
    ok(post.unwrap_or_default(), "Post updated successfully")
}

/// Published posts that share the most tags, then the newest, so the section is never empty.
async fn related(req: Req) -> Reply {
    let limit = req
        .query
        .integer("limit")
        .filter(|limit| *limit != 0)
        .unwrap_or(3)
        .clamp(1, 12);
    let id = req.param("post_id");
    req.cached("posts", 120, async {
        let current = db::first(&req.app.db, sqlx::query("select tags from posts where id = $1").bind(id))
            .await?
            .ok_or(ApiError::NotFound("Post not found"))?;
        let tags: Vec<String> = current["tags"]
            .as_array()
            .into_iter()
            .flatten()
            .map(|tag| http::text(tag).to_lowercase().trim().to_owned())
            .filter(|tag| !tag.is_empty())
            .collect();
        let query = sqlx::query(
            "select p.id, p.title, p.image, p.tags, p.created_at, u.id as \"author.id\", u.name as \"author.name\", \
               (select count(*) from jsonb_array_elements_text(p.tags) t where lower(t) = any($1))::int as shared_tags \
             from posts p left join users u on u.id = p.author_id \
             where p.status = 'Published' and p.id <> $2 order by shared_tags desc, p.created_at desc limit $3",
        );
        let rows = db::all(&req.app.db, query.bind(tags).bind(id).bind(limit)).await?;
        Ok(http::success(rows, "Related posts"))
    })
    .await
}

/// The trimmed text of a new comment or reply.
fn written(req: &Req, empty: &'static str, what: &str) -> Result<String, ApiError> {
    let text = req.trimmed("text");
    if text.is_empty() {
        return Err(ApiError::bad(empty));
    }
    if text.encode_utf16().count() > MAX_COMMENT {
        return Err(ApiError::bad(format!(
            "{what} can be up to {MAX_COMMENT} characters."
        )));
    }
    Ok(text)
}

/// Refuses unless the post is published and takes comments.
async fn takes_comments(req: &Req, post: &str) -> Result<(), ApiError> {
    let found: Option<(String, bool)> =
        sqlx::query_as("select status::text, enable_comments from posts where id = $1")
            .bind(post)
            .fetch_optional(&req.app.db)
            .await?;
    match found {
        Some((status, true)) if status == "Published" => Ok(()),
        Some((status, false)) if status == "Published" => Err(ApiError::forbidden(
            "Comments are turned off for this post.",
        )),
        _ => Err(ApiError::NotFound("Post not found")),
    }
}

async fn comment(user: User, req: Req) -> Reply {
    let post = match req.param("post_id") {
        "" => req.param("comment_id"),
        id => id,
    };
    let text = written(&req, "Write a comment first.", "Comments")?;
    takes_comments(&req, post).await?;
    let fields = json!({ "postId": post, "userId": user.id, "text": text });
    let saved = db::insert(&req.app.db, "comments", &fields).await?;
    changed(&req.app).await;
    created(
        saved,
        "Thanks! Your comment will appear once it has been approved.",
    )
}

async fn reply_to(user: User, req: Req) -> Reply {
    let text = written(&req, "Write a reply first.", "Replies")?;
    let parent = req.param("comment_id");
    let post: Option<String> = sqlx::query_scalar("select post_id from comments where id = $1")
        .bind(parent)
        .fetch_optional(&req.app.db)
        .await?;
    let post = post.ok_or(ApiError::NotFound("Parent comment not found"))?;
    takes_comments(&req, &post).await?;
    let fields = json!({ "postId": post, "userId": user.id, "parentId": parent, "text": text });
    let saved = db::insert(&req.app.db, "comments", &fields).await?;
    changed(&req.app).await;
    created(saved, "Reply created successfully")
}

async fn like(user: User, req: Req) -> Reply {
    let id = req.param("comment_id");
    let removed = sqlx::query("delete from comment_likes where comment_id = $1 and user_id = $2")
        .bind(id)
        .bind(&user.id)
        .execute(&req.app.db)
        .await?
        .rows_affected();
    let step = if removed > 0 {
        -1
    } else {
        sqlx::query("insert into comment_likes (comment_id, user_id) values ($1, $2)")
            .bind(id)
            .bind(&user.id)
            .execute(&req.app.db)
            .await?;
        1
    };
    let query = sqlx::query(
        "update comments set likes = greatest(likes + $2, 0) where id = $1 returning *",
    );
    let mut comment = db::first(&req.app.db, query.bind(id).bind(step))
        .await?
        .ok_or(ApiError::NotFound("Comment not found"))?;
    comment["isLiked"] = (step > 0).into();
    changed(&req.app).await;
    ok(comment, "Comment like toggled successfully")
}

async fn count_view(req: Req) -> Reply {
    let query = sqlx::query("update comments set views = views + 1 where id = $1 returning *");
    let comment = db::first(&req.app.db, query.bind(req.param("comment_id")))
        .await?
        .ok_or(ApiError::NotFound("Comment not found"))?;
    changed(&req.app).await;
    ok(comment, "Comment view tracked successfully")
}

/// Replies by parent comment, oldest first.
async fn replies(
    app: &App,
    parents: &[&str],
    only_approved: bool,
) -> Result<HashMap<String, Vec<Value>>, ApiError> {
    let sql = format!(
        "{COMMENTS} where c.parent_id = any($1) and (c.approve or not $2) order by c.created_at"
    );
    let query = sqlx::query(AssertSqlSafe(sql))
        .bind(parents)
        .bind(only_approved);
    let mut by_parent: HashMap<String, Vec<Value>> = HashMap::new();
    for reply in db::all(&app.db, query).await? {
        by_parent
            .entry(http::text(&reply["parentId"]))
            .or_default()
            .push(reply);
    }
    Ok(by_parent)
}

async fn add_replies(
    app: &App,
    comments: &mut [Value],
    only_approved: bool,
) -> Result<(), ApiError> {
    let ids: Vec<&str> = comments
        .iter()
        .filter_map(|comment| comment["id"].as_str())
        .collect();
    let mut found = replies(app, &ids, only_approved).await?;
    for comment in comments {
        let own = found.remove(comment["id"].as_str().unwrap_or_default());
        comment["replies"] = own.unwrap_or_default().into();
    }
    Ok(())
}

/// Approving is moderation: only the post's author or an admin.
async fn moderate(_user: User, viewer: Option<Viewer>, req: Req) -> Reply {
    let approve = match req.field("approve") {
        Value::String(text) => text.eq_ignore_ascii_case("true") || text == "1",
        Value::Number(number) => number.as_f64() == Some(1.0),
        other => *other == json!(true),
    };
    let id = req.param("comment_id");
    let author: Option<String> = sqlx::query_scalar(
        "select p.author_id from comments c join posts p on p.id = c.post_id where c.id = $1",
    )
    .bind(id)
    .fetch_optional(&req.app.db)
    .await?;
    let author = author.ok_or(ApiError::NotFound("Comment not found"))?;
    if !moderates(viewer.as_ref(), &author.into()) {
        return Err(ApiError::forbidden(
            "Only the post's author or an admin can approve comments.",
        ));
    }
    sqlx::query("update comments set approve = $2 where id = $1")
        .bind(id)
        .bind(approve)
        .execute(&req.app.db)
        .await?;
    let query = sqlx::query(
        "select c.*, u.id as \"user.id\", u.name as \"user.name\", u.avatar as \"user.avatar\", \
           p.id as \"post.id\", p.title as \"post.title\", p.author_id as \"post.author_id\" \
         from comments c left join users u on u.id = c.user_id left join posts p on p.id = c.post_id where c.id = $1",
    );
    let mut rows = db::all(&req.app.db, query.bind(id)).await?;
    add_replies(&req.app, &mut rows, false).await?;
    changed(&req.app).await;
    never_stored(ok(
        rows.pop().unwrap_or_default(),
        "Comment updated successfully",
    ))
}

fn never_stored(reply: Reply) -> Reply {
    let mut response = reply?;
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("no-store, no-cache, must-revalidate, proxy-revalidate"),
    );
    Ok(response)
}

/// Visitors see approved comments. The post's author and admins also see the ones waiting.
async fn post_comments(viewer: Option<Viewer>, req: Req) -> Reply {
    let id = req.param("post_id");
    // The older address never had page numbers.
    let page = if req.uri.path().contains("/comment/post/") {
        Page { page: 1, limit: 10 }
    } else {
        req.page()
    };
    let author: Option<String> = sqlx::query_scalar("select author_id from posts where id = $1")
        .bind(id)
        .fetch_optional(&req.app.db)
        .await?;
    let author = author.ok_or(ApiError::NotFound("Post not found"))?;
    let only_approved = !moderates(viewer.as_ref(), &author.into());
    let filter = "c.post_id = $1 and c.parent_id is null and (c.approve or not $2)";
    let rows = format!("{COMMENTS} where {filter} order by c.created_at desc limit $3 offset $4");
    let total = format!("select count(*) from comments c where {filter}");
    let (mut items, total) = tokio::try_join!(
        db::all(
            &req.app.db,
            sqlx::query(AssertSqlSafe(rows))
                .bind(id)
                .bind(only_approved)
                .bind(page.limit)
                .bind(page.offset())
        ),
        db::count(
            &req.app.db,
            sqlx::query(AssertSqlSafe(total))
                .bind(id)
                .bind(only_approved)
        ),
    )?;
    add_replies(&req.app, &mut items, only_approved).await?;
    page.reply(&items, total, "Comments retrieved successfully")
}

async fn signed_in_replies(_user: User, viewer: Option<Viewer>, req: Req) -> Reply {
    with_replies(viewer, req).await
}

async fn with_replies(viewer: Option<Viewer>, req: Req) -> Reply {
    let sql = format!("{COMMENTS} where c.id = $1");
    let query = sqlx::query(AssertSqlSafe(sql)).bind(req.param("comment_id"));
    let mut rows = db::all(&req.app.db, query).await?;
    let post = rows.first().map(|comment| comment["postId"].clone());
    let post = post.ok_or(ApiError::NotFound("Comment not found"))?;
    let author: Option<String> = sqlx::query_scalar("select author_id from posts where id = $1")
        .bind(post.as_str())
        .fetch_optional(&req.app.db)
        .await?;
    let moderator = moderates(viewer.as_ref(), &author.into());
    if !moderator && rows[0]["approve"] != json!(true) {
        return Err(ApiError::NotFound("Comment not found"));
    }
    add_replies(&req.app, &mut rows, !moderator).await?;
    ok(
        rows.pop().unwrap_or_default(),
        "Comment with replies retrieved successfully",
    )
}

async fn all_comments(user: User, req: Req) -> Reply {
    user.allow(&["admin", "seller"])?;
    let page = req.page();
    // Sellers see the comments on their own posts.
    let owner = (!user.is_admin()).then_some(&user.id);
    let search = req
        .query
        .text("q")
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(http::contains);
    let filter = "($1::text is null or c.post_id in (select id from posts where author_id = $1)) \
        and ($2::text is null or c.text ilike $2)";
    let rows = format!(
        "select c.*, u.id as \"user.id\", u.name as \"user.name\", p.id as \"post.id\", p.title as \"post.title\", \
           p.author_id as \"post.author_id\" from comments c left join users u on u.id = c.user_id \
         left join posts p on p.id = c.post_id where {filter} order by c.created_at desc limit $3 offset $4"
    );
    let total = format!("select count(*) from comments c where {filter}");
    let (mut items, total) = tokio::try_join!(
        db::all(
            &req.app.db,
            sqlx::query(AssertSqlSafe(rows))
                .bind(owner)
                .bind(&search)
                .bind(page.limit)
                .bind(page.offset())
        ),
        db::count(
            &req.app.db,
            sqlx::query(AssertSqlSafe(total)).bind(owner).bind(&search)
        ),
    )?;
    add_replies(&req.app, &mut items, false).await?;
    never_stored(page.reply(&items, total, "All comments retrieved successfully"))
}

async fn staff_waiting_count(user: User, req: Req) -> Reply {
    user.allow(&["admin", "seller"])?;
    waiting_count(user, req).await
}

async fn waiting_count(user: User, req: Req) -> Reply {
    let query = sqlx::query(
        "select count(*) from comments where not approve \
           and ($1::text is null or post_id in (select id from posts where author_id = $1))",
    );
    let owner = (!user.is_admin()).then_some(&user.id);
    let waiting = db::count(&req.app.db, query.bind(owner)).await?;
    ok(
        json!({ "unapprovedCount": waiting }),
        "Unapproved comments count retrieved successfully",
    )
}

/// Takes one id or several separated by commas. Whoever wrote a comment, the post's author and admins may
/// delete it; if one of them isn't allowed, none are deleted.
async fn remove_comments(_user: User, viewer: Option<Viewer>, req: Req) -> Reply {
    let viewer = viewer.ok_or_else(|| ApiError::unauthorized("Please sign in."))?;
    let ids: Vec<&str> = req
        .param("comment_id")
        .split(',')
        .map(str::trim)
        .filter(|id| !id.is_empty())
        .collect();
    let rows: Vec<(String, String, String)> = sqlx::query_as(
        "select c.id, c.user_id, p.author_id from comments c join posts p on p.id = c.post_id where c.id = any($1)",
    )
    .bind(&ids)
    .fetch_all(&req.app.db)
    .await?;
    if rows.is_empty() {
        return Err(ApiError::NotFound("Comment not found"));
    }
    if !viewer.is_admin
        && rows
            .iter()
            .any(|(_, writer, author)| *writer != viewer.id && *author != viewer.id)
    {
        return Err(ApiError::forbidden(
            "You can only delete your own comments or comments on your posts.",
        ));
    }
    sqlx::query("delete from comments where id = any($1)")
        .bind(&ids)
        .execute(&req.app.db)
        .await?;
    changed(&req.app).await;
    ok(Value::Null, "Comment deleted successfully")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tags_are_read_in_every_form() {
        assert_eq!(tags(&json!(["a", "", null, 3])), ["a", "3"]);
        assert_eq!(tags(&json!("[\"a\",\"b\"]")), ["a", "b"]);
        assert_eq!(tags(&json!("food")), ["food"]);
        assert!(tags(&Value::Null).is_empty());
    }
}
