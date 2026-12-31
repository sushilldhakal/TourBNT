//! `GET /api/v1/home`: everything the homepage shows, in one reply.

use std::sync::LazyLock;

use axum::{
    extract::{Request, State},
    http::StatusCode,
    response::Response,
};
use regex::Regex;
use serde::Serialize;
use serde_json::json;
use sqlx::{AssertSqlSafe, FromRow, PgPool};

use crate::{
    app::AppState,
    json::{Float, Json, Timestamp},
    reply::{self, ApiError},
    tours::TOUR_DAYS,
};

const TTL_SECONDS: u32 = 120;

#[derive(FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
struct TourCard {
    id: String,
    title: String,
    code: String,
    cover_image: Option<String>,
    created_at: Timestamp,
    updated_at: Timestamp,
    price: Option<Float>,
    sale_enabled: bool,
    sale_price: Option<Float>,
    discount: Option<Json>,
    price_per_person: bool,
    pricing_options: Option<Json>,
    pricing_options_enabled: bool,
    average_rating: Float,
    review_count: i32,
    approved_review_count: i32,
    destination_id: Option<String>,
    days: Option<i32>,
    category_ids: Vec<String>,
    excerpt: Option<String>,
    description: String,
}

#[derive(FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
struct Category {
    id: String,
    name: String,
    description: String,
    image_url: Option<String>,
    slug: String,
    usage_count: i32,
    popularity: i32,
}

#[derive(FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
struct Destination {
    id: String,
    name: String,
    description: String,
    cover_image: Option<String>,
    country: String,
    region: Option<String>,
    city: Option<String>,
    popularity: i32,
    created_at: Timestamp,
}

#[derive(FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
struct Review {
    id: String,
    rating: Float,
    comment: String,
    likes: i32,
    views: i32,
    created_at: Timestamp,
    tour_id: Option<String>,
    tour_title: Option<String>,
    user: Option<Json>,
}

#[derive(FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
struct Post {
    id: String,
    title: String,
    image: Option<String>,
    likes: i32,
    views: i32,
    tags: Option<Json>,
    status: String,
    created_at: Timestamp,
    author: Option<Json>,
    excerpt: String,
    comment_count: i32,
}

#[derive(Serialize)]
struct HomeFeed {
    tours: Vec<TourCard>,
    categories: Vec<Category>,
    destinations: Vec<Destination>,
    reviews: Vec<Review>,
    posts: Vec<Post>,
}

pub async fn home(State(app): State<AppState>, request: Request) -> Response {
    let url = request
        .uri()
        .path_and_query()
        .map_or("", |url| url.as_str());
    let key = format!("route:home-feed:{url}");
    let found = app.cache.reply(&key).await;
    if let Some(body) = found.value {
        return reply::text(request.headers(), body);
    }
    match load(&app.db).await {
        Ok(body) => {
            app.cache
                .store_reply(&key, body.clone(), TTL_SECONDS, found.epoch.as_deref())
                .await;
            reply::text(request.headers(), body)
        }
        Err(error) => {
            tracing::error!(?error, "home feed failed");
            reply::value(
                StatusCode::INTERNAL_SERVER_ERROR,
                &json!({ "success": false, "message": "Failed to load the home page" }),
            )
        }
    }
}

async fn load(db: &PgPool) -> Result<String, ApiError> {
    let tours = sqlx::query_as::<_, TourCard>(AssertSqlSafe(format!(
        "select id, title, code, cover_image, created_at, updated_at, price, sale_enabled, sale_price, \
         discount, price_per_person, pricing_options, pricing_options_enabled, average_rating, review_count, approved_review_count, \
         destination_id, {TOUR_DAYS} as days, \
         array(select category_id from tour_categories where tour_id = tours.id) as category_ids, \
         excerpt, left(description, 800) as description \
         from tours where tour_status = 'Published' order by created_at desc limit 30",
    )))
    .fetch_all(db);
    let categories = sqlx::query_as::<_, Category>(
        "select id, name, description, image_url, slug, usage_count, popularity from global_categories \
         where is_approved and approval_status = 'approved' order by usage_count desc, popularity desc limit 12",
    )
    .fetch_all(db);
    let destinations = sqlx::query_as::<_, Destination>(
        "select id, name, description, cover_image, country, region, city, popularity, created_at \
         from global_destinations where is_active and is_approved and approval_status = 'approved' \
         order by popularity desc, created_at desc limit 8",
    )
    .fetch_all(db);
    let reviews = sqlx::query_as::<_, Review>(
        "select r.id, r.rating, r.comment, r.likes, r.views, r.created_at, t.id as tour_id, t.title as tour_title, \
         case when u.id is not null then jsonb_build_object('id', u.id, 'name', u.name, 'avatar', u.avatar) end as \"user\" \
         from reviews r left join users u on r.user_id = u.id left join tours t on r.tour_id = t.id \
         where r.status = 'approved' order by r.likes desc, r.views desc, r.created_at desc limit 9",
    )
    .fetch_all(db);
    let posts = sqlx::query_as::<_, Post>(
        "select p.id, p.title, p.image, p.likes, p.views, p.tags, p.status::text as status, p.created_at, \
         case when u.id is not null then jsonb_build_object('id', u.id, 'name', u.name) end as author, \
         left(p.content, 2000) as excerpt, \
         (select count(*)::int from comments where comments.post_id = p.id and comments.approve) as comment_count \
         from posts p left join users u on p.author_id = u.id \
         where p.status = 'Published' order by p.created_at desc limit 6",
    )
    .fetch_all(db);
    let (mut tours, categories, destinations, reviews, mut posts) =
        tokio::try_join!(tours, categories, destinations, reviews, posts)?;

    for tour in &mut tours {
        let mut blurb = plain_excerpt(tour.excerpt.as_deref().unwrap_or_default(), 280);
        if blurb.is_empty() {
            blurb = plain_excerpt(&tour.description, 280);
        }
        tour.excerpt = Some(blurb.clone());
        tour.description = blurb;
    }
    for post in &mut posts {
        post.excerpt = plain_excerpt(&post.excerpt, 220);
    }
    reply::success(
        &HomeFeed {
            tours,
            categories,
            destinations,
            reviews,
            posts,
        },
        "Home feed retrieved successfully",
    )
}

/// Readable text from HTML or the editor's JSON. The input may be cut off half way, so the JSON is
/// searched for its text pieces instead of parsed.
fn plain_excerpt(raw: &str, max: usize) -> String {
    static TEXT: LazyLock<Regex> = LazyLock::new(|| {
        Regex::new(r#""text"\s*:\s*("(?:\\.|[^"\\])*")"#).expect("the pattern is valid")
    });
    static TAG: LazyLock<Regex> =
        LazyLock::new(|| Regex::new("<[^>]+>").expect("the pattern is valid"));

    let mut from_json = String::new();
    for found in TEXT.captures_iter(raw) {
        let quoted = &found[1];
        if !from_json.is_empty() {
            from_json.push(' ');
        }
        match serde_json::from_str::<String>(quoted) {
            Ok(text) => from_json.push_str(&text),
            Err(_) => from_json.push_str(quoted.trim_matches('"')),
        }
        if utf16_len(&from_json) >= max {
            break;
        }
    }
    let mut text = single_spaced(&from_json);
    if text.is_empty() {
        text = single_spaced(&TAG.replace_all(raw, " "));
    }
    if text.starts_with(['{', '[']) {
        return String::new();
    }
    if utf16_len(&text) <= max {
        return text;
    }
    let mut length = 0;
    let cut: String = text
        .chars()
        .take_while(|character| {
            length += character.len_utf16();
            length <= max
        })
        .collect();
    format!("{}…", cut.trim())
}

/// Text length as JavaScript counts it.
fn utf16_len(text: &str) -> usize {
    text.chars().map(char::len_utf16).sum()
}

fn single_spaced(text: &str) -> String {
    text.split_whitespace().collect::<Vec<_>>().join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn excerpts_are_plain_text() {
        for (input, expected) in [
            ("", ""),
            ("<p>Hello  <b>there</b></p>", "Hello there"),
            (
                r#"{"type":"doc","content":[{"text":"Say \"hi\""},{"text":"now"}]}"#,
                r#"Say "hi" now"#,
            ),
            (r#"{"type":"doc","content":[{"text":"cut o"#, ""),
            ("[]", ""),
        ] {
            assert_eq!(plain_excerpt(input, 280), expected, "input {input:?}");
        }
        assert_eq!(plain_excerpt("abc def", 4), "abc…");
        assert_eq!(plain_excerpt("a😀b", 2), "a…");
    }
}
