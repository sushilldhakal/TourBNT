//! Tour reviews (`/reviews` and `/tours/{id}/reviews`) and business reviews (`/business-reviews` and
//! `/business-partners/{id}/reviews`). The two kinds differ in who moderates them and who may write one.

use std::collections::HashMap;

use axum::{
    Router,
    http::StatusCode,
    routing::{get, patch, post},
};
use chrono::{DateTime, Utc};
use serde_json::{Value, json};
use sqlx::AssertSqlSafe;

use crate::{
    app::{App, AppState},
    auth::{User, Viewer},
    db,
    http::{self, Page, Reply, Req, message, ok, old},
    json::is_truthy,
    notify,
    reply::{self, ApiError},
};

/// No email: these rows go out on public pages.
const WRITER: &str = "u.id as \"user.id\", u.name as \"user.name\", u.avatar as \"user.avatar\", u.role as \"user.roles\"";
const STATUSES: [&str; 3] = ["approved", "rejected", "pending"];
const PARTNERS: [&str; 7] = [
    "admin",
    "guide",
    "hotel",
    "guesthouse",
    "restaurant",
    "transport",
    "advertiser",
];

/// Where one kind of review is stored.
struct Kind {
    reviews: &'static str,
    replies: &'static str,
    /// What is reviewed, and the review column that points to it.
    subjects: &'static str,
    subject: &'static str,
    unknown: &'static str,
}

const TOUR: Kind = Kind {
    reviews: "reviews",
    replies: "review_replies",
    subjects: "tours",
    subject: "tour_id",
    unknown: "Tour not found",
};
const BUSINESS: Kind = Kind {
    reviews: "business_reviews",
    replies: "business_review_replies",
    subjects: "business_partners",
    subject: "business_partner_id",
    unknown: "Business not found",
};

pub fn tour_reviews() -> Router<AppState> {
    Router::new()
        .route("/", get(approved))
        .route("/pending", get(pending))
        .route("/manage", get(manage))
        .route("/{review_id}", get(detail))
        .route("/{review_id}/status", patch(moderate))
        .route("/{review_id}/replies", post(answer))
        .route("/{review_id}/likes", post(like))
        .route("/{review_id}/replies/{reply_id}/likes", post(like_reply))
        .route("/{review_id}/replies/{reply_id}/views", post(view_reply))
}

pub fn business_reviews() -> Router<AppState> {
    Router::new()
        .route("/pending", get(pending_business))
        .route("/{review_id}", get(business_detail))
        .route("/{review_id}/status", patch(moderate_business))
        .route("/{review_id}/replies", post(answer_business))
        .route("/{review_id}/likes", post(toggle_business_like))
}

fn missing(req: &Req) -> ApiError {
    old(
        StatusCode::NOT_FOUND,
        "REVIEW_NOT_FOUND",
        "Review not found",
        req,
    )
}

fn total_pages(total: i64, limit: i64) -> i64 {
    http::Page { page: 1, limit }.meta(total)["totalPages"]
        .as_i64()
        .unwrap_or(0)
}

/// `{ currentPage, totalPages, totalItems, itemsPerPage }`.
fn old_pagination(page: Page, total: i64) -> Value {
    json!({ "currentPage": page.page, "totalPages": total_pages(total, page.limit), "totalItems": total, "itemsPerPage": page.limit })
}

/// Adds each review's replies with their writers.
async fn with_replies(
    app: &App,
    kind: &Kind,
    mut reviews: Vec<Value>,
) -> Result<Vec<Value>, ApiError> {
    let ids: Vec<String> = reviews
        .iter()
        .map(|review| http::text(&review["id"]))
        .collect();
    let mut found: HashMap<String, Vec<Value>> = HashMap::new();
    if !ids.is_empty() {
        let sql = format!(
            "select r.*, {WRITER} from {} r left join users u on u.id = r.user_id where r.review_id = any($1)",
            kind.replies
        );
        for reply in db::all(&app.db, sqlx::query(AssertSqlSafe(sql)).bind(&ids)).await? {
            found
                .entry(http::text(&reply["reviewId"]))
                .or_default()
                .push(reply);
        }
    }
    for (review, id) in reviews.iter_mut().zip(&ids) {
        review["replies"] = found.remove(id).unwrap_or_default().into();
    }
    Ok(reviews)
}

/// The subject's rating and counts, or its "not found" reply.
async fn subject(app: &App, kind: &Kind, id: &str) -> Result<Value, ApiError> {
    let sql = format!("select * from {} where id = $1", kind.subjects);
    let row = db::first(&app.db, sqlx::query(AssertSqlSafe(sql)).bind(id)).await?;
    row.ok_or_else(|| message(StatusCode::NOT_FOUND, kind.unknown))
}

fn rating(subject: &Value) -> [(&'static str, Value); 3] {
    ["averageRating", "reviewCount", "approvedReviewCount"]
        .map(|name| (name, subject[name].clone()))
}

fn with_rating(mut body: Value, subject: &Value) -> Value {
    for (name, value) in rating(subject) {
        body[name] = value;
    }
    body
}

/// Works out the subject's average and counts again and clears what shows them.
async fn recalculate(app: &App, kind: &Kind, id: &str) -> Result<(), ApiError> {
    let Kind {
        subjects,
        reviews,
        subject,
        ..
    } = kind;
    let sql = format!(
        "update {subjects} s set average_rating = coalesce(r.average, 0), approved_review_count = r.approved, review_count = r.total \
         from (select avg(rating) filter (where status = 'approved') as average, \
             count(*) filter (where status = 'approved') as approved, count(*) as total from {reviews} where {subject} = $1) r \
         where s.id = $1"
    );
    sqlx::query(AssertSqlSafe(sql))
        .bind(id)
        .execute(&app.db)
        .await?;
    if kind.reviews == TOUR.reviews {
        app.invalidate_tours(&[id.to_owned()], None).await;
        app.invalidate(&["reviews"]).await;
    } else {
        app.invalidate_partner(id, None).await;
    }
    Ok(())
}

async fn count_views(app: AppState, kind: &'static Kind, ids: Vec<String>) {
    let sql = format!(
        "update {} set views = views + 1 where id = any($1)",
        kind.reviews
    );
    if let Err(error) = sqlx::query(AssertSqlSafe(sql))
        .bind(ids)
        .execute(&app.db)
        .await
    {
        tracing::warn!(%error, "review views not counted");
    }
}

const TOUR_REVIEW: &str = "select r.*, u.id as \"user.id\", u.name as \"user.name\", u.avatar as \"user.avatar\", u.role as \"user.roles\", \
    t.title as tour_title, t.cover_image as tour_image from reviews r \
    left join users u on u.id = r.user_id left join tours t on t.id = r.tour_id";

/// Public and cached, so approved reviews only, whatever `?status` asks for.
async fn approved(req: Req) -> Reply {
    let (column, direction) = match req.sort(&["createdAt", "rating"])? {
        Some(("rating", ascending)) => ("r.rating", ascending),
        Some((_, ascending)) => ("r.created_at", ascending),
        None => ("r.created_at", false),
    };
    let direction = if direction { "asc" } else { "desc" };
    let page = req.page();
    req.cached("reviews", 120, async {
        let sql = format!("{TOUR_REVIEW} where r.status = 'approved' order by {column} {direction} limit $1 offset $2");
        let (rows, total) = tokio::try_join!(
            db::all(&req.app.db, sqlx::query(AssertSqlSafe(sql)).bind(page.limit).bind(page.offset())),
            db::count(&req.app.db, sqlx::query("select count(*) from reviews where status = 'approved'")),
        )?;
        let reviews = with_replies(&req.app, &TOUR, rows).await?;
        Ok(json!({
            "reviews": reviews, "total": total, "page": page.page, "limit": page.limit,
            "totalPages": total_pages(total, page.limit),
        }))
    })
    .await
}

/// The whole number in the query, or `default` when it is missing, zero or below.
fn page_from(req: &Req, default: i64, max: i64) -> Page {
    let positive = |name| req.query.integer(name).filter(|n| *n > 0);
    let limit = req
        .query
        .integer("limit")
        .filter(|n| *n != 0)
        .unwrap_or(default);
    Page {
        page: positive("page").unwrap_or(1),
        limit: limit.clamp(1, max),
    }
}

const OWN_TOURS: &str =
    "($1::text is null or r.tour_id in (select tour_id from tour_authors where user_id = $1))";

async fn pending(user: User, req: Req) -> Reply {
    user.allow(&["admin", "seller"])?;
    let page = page_from(&req, 10, i64::from(i32::MAX));
    let owner = (!user.is_admin()).then_some(&user.id);
    let filter = format!("r.status = 'pending' and {OWN_TOURS}");
    let sql = format!(
        "select r.*, {WRITER}, t.title as tour_title from reviews r left join users u on u.id = r.user_id \
         left join tours t on t.id = r.tour_id where {filter} order by r.created_at desc limit $2 offset $3"
    );
    let count = format!("select count(*) from reviews r where {filter}");
    let (reviews, total) = tokio::try_join!(
        db::all(
            &req.app.db,
            sqlx::query(AssertSqlSafe(sql))
                .bind(owner)
                .bind(page.limit)
                .bind(page.offset())
        ),
        db::count(&req.app.db, sqlx::query(AssertSqlSafe(count)).bind(owner)),
    )?;
    Ok(waiting(&reviews, total, page))
}

fn waiting(reviews: &[Value], total: i64, page: Page) -> axum::response::Response {
    let body = json!({
        "reviews": reviews, "total": total, "page": page.page, "limit": page.limit,
        "totalPages": total_pages(total, page.limit),
    });
    reply::value(StatusCode::OK, &body)
}

/// Every status, for the seller's own tours; an admin sees all.
async fn manage(user: User, req: Req) -> Reply {
    user.allow(&["admin", "seller"])?;
    let page = page_from(&req, 10, 100);
    let status = req
        .query
        .text("status")
        .filter(|status| STATUSES.contains(status));
    let search = req
        .query
        .text("q")
        .map(str::trim)
        .filter(|q| !q.is_empty())
        .map(http::contains);
    let owner = (!user.is_admin()).then_some(&user.id);
    let from = format!(
        "from reviews r left join users u on u.id = r.user_id left join tours t on t.id = r.tour_id \
         where {OWN_TOURS} and ($2::text is null or r.status::text = $2) \
           and ($3::text is null or r.comment ilike $3 or t.title ilike $3 or u.name ilike $3)"
    );
    let rows = format!(
        "select r.*, {WRITER}, t.title as tour_title, t.code as tour_code {from} order by r.created_at desc limit $4 offset $5"
    );
    let total = format!("select count(*) {from}");
    let counts = format!(
        "select r.status::text, count(*) from reviews r where {OWN_TOURS} group by r.status"
    );
    let filtered = |sql| {
        sqlx::query(AssertSqlSafe(sql))
            .bind(owner)
            .bind(status)
            .bind(&search)
    };
    let (items, total, by_status) = tokio::try_join!(
        db::all(
            &req.app.db,
            filtered(rows).bind(page.limit).bind(page.offset())
        ),
        db::count(&req.app.db, filtered(total)),
        sqlx::query_as::<_, (String, i64)>(AssertSqlSafe(counts))
            .bind(owner)
            .fetch_all(&req.app.db),
    )?;
    let mut counts = json!({ "pending": 0, "approved": 0, "rejected": 0 });
    for (status, count) in by_status {
        counts[status] = count.into();
    }
    let items = with_replies(&req.app, &TOUR, items).await?;
    let body = json!({ "success": true, "items": items, "counts": counts, "pagination": page.meta(total) });
    Ok(reply::value(StatusCode::OK, &body))
}

async fn detail(viewer: Option<Viewer>, req: Req) -> Reply {
    let id = req.param("review_id");
    let sql = format!("{TOUR_REVIEW} where r.id = $1");
    let review = db::first(&req.app.db, sqlx::query(AssertSqlSafe(sql)).bind(id)).await?;
    let review = review.ok_or_else(|| missing(&req))?;
    if review["status"] != "approved" {
        let viewer = viewer.ok_or_else(|| missing(&req))?;
        let insider = viewer.is_admin
            || review["userId"] == *viewer.id
            || is_author(&req.app, &http::text(&review["tourId"]), &viewer.id).await?;
        if !insider {
            return Err(missing(&req));
        }
    }
    tokio::spawn(count_views(req.app.clone(), &TOUR, vec![id.to_owned()]));
    let reviews = with_replies(&req.app, &TOUR, vec![review]).await?;
    Ok(reply::value(StatusCode::OK, &reviews[0]))
}

async fn find(req: &Req, kind: &Kind) -> Result<Value, ApiError> {
    let sql = format!("select * from {} where id = $1", kind.reviews);
    let query = sqlx::query(AssertSqlSafe(sql)).bind(req.param("review_id"));
    db::first(&req.app.db, query)
        .await?
        .ok_or_else(|| missing(req))
}

fn wanted_status(req: &Req) -> Result<&str, ApiError> {
    let status = req
        .field("status")
        .as_str()
        .filter(|status| STATUSES.contains(status));
    status.ok_or_else(|| {
        let text = "Status must be either \"approved\", \"rejected\", or \"pending\"";
        old(StatusCode::BAD_REQUEST, "INVALID_STATUS", text, req)
    })
}

async fn is_author(app: &App, tour: &str, user: &str) -> Result<bool, ApiError> {
    let sql = "select exists (select 1 from tour_authors where tour_id = $1 and user_id = $2)";
    Ok(sqlx::query_scalar(sql)
        .bind(tour)
        .bind(user)
        .fetch_one(&app.db)
        .await?)
}

async fn moderate(user: User, req: Req) -> Reply {
    user.allow(&["admin", "seller"])?;
    let status = wanted_status(&req)?;
    let review = find(&req, &TOUR).await?;
    let tour = http::text(&review["tourId"]);
    let allowed = user.is_admin() || is_author(&req.app, &tour, &user.id).await?;
    set_status(&req, &TOUR, &tour, status, allowed).await
}

async fn moderate_business(user: User, req: Req) -> Reply {
    user.allow(&PARTNERS)?;
    let status = wanted_status(&req)?;
    let review = find(&req, &BUSINESS).await?;
    let partner = http::text(&review["businessPartnerId"]);
    let allowed = user.is_admin()
        || subject(&req.app, &BUSINESS, &partner).await?["ownerId"] == user.id.as_str();
    set_status(&req, &BUSINESS, &partner, status, allowed).await
}

async fn set_status(req: &Req, kind: &Kind, of: &str, status: &str, allowed: bool) -> Reply {
    if !allowed {
        let text = "You are not authorized to manage this review";
        return Err(old(StatusCode::FORBIDDEN, "FORBIDDEN", text, req));
    }
    let change = json!({ "status": status });
    let updated = db::update(&req.app.db, kind.reviews, req.param("review_id"), &change).await?;
    recalculate(&req.app, kind, of).await?;
    let subject = subject(&req.app, kind, of).await?;
    Ok(reply::value(
        StatusCode::OK,
        &with_rating(json!({ "review": updated }), &subject),
    ))
}

async fn answer(user: User, req: Req) -> Reply {
    add_reply(&user, &req, &TOUR).await
}

async fn answer_business(user: User, req: Req) -> Reply {
    add_reply(&user, &req, &BUSINESS).await
}

async fn add_reply(user: &User, req: &Req, kind: &Kind) -> Reply {
    let Some(comment) = req
        .field("comment")
        .as_str()
        .filter(|text| !text.trim().is_empty())
    else {
        let text = "Reply comment is required";
        return Err(old(StatusCode::BAD_REQUEST, "VALIDATION_ERROR", text, req));
    };
    find(req, kind).await?;
    let fields =
        json!({ "reviewId": req.param("review_id"), "userId": user.id, "comment": comment });
    let mut reply = db::insert(&req.app.db, kind.replies, &fields).await?;
    let writer = sqlx::query("select id, name, avatar, role as roles from users where id = $1")
        .bind(&user.id);
    reply["user"] = db::first(&req.app.db, writer).await?.unwrap_or_default();
    Ok(reply::value(
        StatusCode::CREATED,
        &json!({ "reply": reply }),
    ))
}

/// Adds one to a counter of a row, and says whether the row exists.
async fn bump(app: &App, sql: &'static str, id: &str) -> Result<bool, ApiError> {
    Ok(sqlx::query(sql)
        .bind(id)
        .execute(&app.db)
        .await?
        .rows_affected()
        > 0)
}

async fn like(_user: User, req: Req) -> Reply {
    if !bump(
        &req.app,
        "update reviews set likes = likes + 1 where id = $1",
        req.param("review_id"),
    )
    .await?
    {
        return Err(missing(&req));
    }
    Ok(reply::value(
        StatusCode::OK,
        &json!({ "message": "Review liked successfully" }),
    ))
}

async fn like_reply(_user: User, req: Req) -> Reply {
    let sql = "update review_replies set likes = likes + 1 where id = $1";
    counted(&req, sql, "Reply liked successfully").await
}

async fn view_reply(req: Req) -> Reply {
    let sql = "update review_replies set views = views + 1 where id = $1";
    counted(&req, sql, "Reply view count incremented").await
}

async fn counted(req: &Req, sql: &'static str, done: &str) -> Reply {
    if !bump(&req.app, sql, req.param("reply_id")).await? {
        return Err(message(StatusCode::NOT_FOUND, "Reply not found"));
    }
    Ok(reply::value(
        StatusCode::OK,
        &json!({ "success": true, "message": done }),
    ))
}

pub async fn tour_rating(req: Req) -> Reply {
    let query =
        sqlx::query("select average_rating, approved_review_count from tours where id = $1");
    let tour = db::first(&req.app.db, query.bind(req.param("tour_id")))
        .await?
        .unwrap_or_default();
    let or_zero = |value: &Value| {
        if is_truthy(value) {
            value.clone()
        } else {
            json!(0)
        }
    };
    let data = json!({ "averageRating": or_zero(&tour["averageRating"]), "numberOfReviews": or_zero(&tour["approvedReviewCount"]) });
    ok(data, "Tour rating retrieved successfully")
}

/// Reviews waiting for moderation, or rejected, are only for admins and the subject's owner.
fn shown_status(req: &Req, moderator: bool) -> Option<&str> {
    match req.query.text("status") {
        Some("all") if moderator => None,
        Some(status @ ("pending" | "rejected")) if moderator => Some(status),
        _ => Some("approved"),
    }
}

/// One page of a subject's reviews; each one shown counts as a view.
async fn reviews_of(
    req: &Req,
    kind: &'static Kind,
    id: &str,
    status: Option<&str>,
) -> Result<(Vec<Value>, Value), ApiError> {
    let page = page_from(req, 10, 100);
    let filter = format!(
        "r.{} = $1 and ($2::text is null or r.status::text = $2)",
        kind.subject
    );
    let rows = format!(
        "select r.*, {WRITER} from {} r left join users u on u.id = r.user_id where {filter} \
         order by r.created_at desc limit $3 offset $4",
        kind.reviews
    );
    let total = format!("select count(*) from {} r where {filter}", kind.reviews);
    let (rows, total) = tokio::try_join!(
        db::all(
            &req.app.db,
            sqlx::query(AssertSqlSafe(rows))
                .bind(id)
                .bind(status)
                .bind(page.limit)
                .bind(page.offset())
        ),
        db::count(
            &req.app.db,
            sqlx::query(AssertSqlSafe(total)).bind(id).bind(status)
        ),
    )?;
    let ids: Vec<String> = rows
        .iter()
        .map(|review| http::text(&review["id"]))
        .collect();
    if !ids.is_empty() {
        tokio::spawn(count_views(req.app.clone(), kind, ids));
    }
    Ok((
        with_replies(&req.app, kind, rows).await?,
        old_pagination(page, total),
    ))
}

pub async fn of_tour(viewer: Option<Viewer>, req: Req) -> Reply {
    let id = req.param("tour_id");
    let tour = subject(&req.app, &TOUR, id).await?;
    let moderator = match viewer {
        Some(viewer) => viewer.is_admin || is_author(&req.app, id, &viewer.id).await?,
        None => false,
    };
    let (reviews, pagination) = reviews_of(&req, &TOUR, id, shown_status(&req, moderator)).await?;
    let data = with_rating(
        json!({ "reviews": reviews, "pagination": pagination }),
        &tour,
    );
    Ok(reply::value(
        StatusCode::OK,
        &json!({ "success": true, "data": data }),
    ))
}

pub async fn of_business(viewer: Option<Viewer>, req: Req) -> Reply {
    let id = req.param("business_partner_id");
    let partner = subject(&req.app, &BUSINESS, id).await?;
    let moderator = viewer
        .as_ref()
        .is_some_and(|viewer| viewer.is_admin || partner["ownerId"] == viewer.id.as_str());
    let (mut reviews, pagination) =
        reviews_of(&req, &BUSINESS, id, shown_status(&req, moderator)).await?;
    let liked: Vec<String> = match &viewer {
        Some(viewer) => {
            let ids: Vec<String> = reviews
                .iter()
                .map(|review| http::text(&review["id"]))
                .collect();
            sqlx::query_scalar("select review_id from business_review_likes where user_id = $1 and review_id = any($2)")
                .bind(&viewer.id)
                .bind(ids)
                .fetch_all(&req.app.db)
                .await?
        }
        None => Vec::new(),
    };
    for review in &mut reviews {
        review["isLiked"] = liked.iter().any(|id| review["id"] == id.as_str()).into();
    }
    let data = with_rating(
        json!({ "reviews": reviews, "pagination": pagination }),
        &partner,
    );
    Ok(reply::value(
        StatusCode::OK,
        &json!({ "success": true, "data": data }),
    ))
}

/// Why someone can't review a tour; empty when they can. Only travellers who took the trip may.
async fn refusal(app: &App, user: &User, tour: &str) -> Result<Option<Value>, ApiError> {
    if user.is_admin() {
        return Ok(None);
    }
    if is_author(app, tour, &user.id).await? {
        return Ok(Some(
            json!({ "reason": "own_tour", "message": "You cannot review a tour you run." }),
        ));
    }
    let trips: Vec<DateTime<Utc>> = sqlx::query_scalar(
        "select departure_date from bookings where tour_id = $1 and user_id = $2 \
         and status in ('confirmed', 'completed') order by departure_date",
    )
    .bind(tour)
    .bind(&user.id)
    .fetch_all(&app.db)
    .await?;
    let Some(first) = trips.first() else {
        let text = "Only travellers who booked this tour can review it. Book a departure and share your experience after the trip.";
        return Ok(Some(json!({ "reason": "no_booking", "message": text })));
    };
    if *first <= Utc::now() {
        return Ok(None);
    }
    Ok(Some(json!({
        "reason": "trip_not_taken",
        "tripDate": http::iso(first),
        "message": format!("You can review this tour after your trip on {}.", first.format("%B %-d, %Y")),
    })))
}

pub async fn eligibility(user: User, req: Req) -> Reply {
    let refusal = refusal(&req.app, &user, req.param("tour_id")).await?;
    let can_review = refusal.is_none();
    let mut data = refusal.unwrap_or_else(|| json!({}));
    data["canReview"] = can_review.into();
    Ok(reply::value(
        StatusCode::OK,
        &json!({ "success": true, "data": data }),
    ))
}

/// The rating in half stars, and the comment if one was sent.
fn sent_review(req: &Req) -> Result<Value, ApiError> {
    let bad = |text| message(StatusCode::BAD_REQUEST, text);
    let rating = req
        .sent("rating")
        .and_then(http::number)
        .filter(|rating| (0.5..=5.0).contains(rating));
    let rating = rating.ok_or_else(|| bad("Rating must be between 0.5 and 5"))?;
    let mut fields = json!({ "rating": (rating * 2.0).round() / 2.0, "status": "pending" });
    match req.sent("comment") {
        Some(comment @ (Value::Null | Value::String(_))) => fields["comment"] = comment.clone(),
        Some(_) => return Err(bad("Comment must be text")),
        None => {}
    }
    Ok(fields)
}

/// Everyone has one review per tour or business. A changed one waits for approval again.
async fn save(
    req: &Req,
    kind: &Kind,
    id: &str,
    user: &User,
    mut fields: Value,
    earlier: Option<String>,
) -> Reply {
    let (review, done) = match earlier {
        Some(review) => (
            db::update(&req.app.db, kind.reviews, &review, &fields)
                .await?
                .unwrap_or_default(),
            "Review updated successfully",
        ),
        None => {
            if !fields["comment"].is_string() {
                return Err(message(StatusCode::BAD_REQUEST, "Comment must be text"));
            }
            let column = if kind.reviews == TOUR.reviews {
                "tourId"
            } else {
                "businessPartnerId"
            };
            fields[column] = id.into();
            fields["userId"] = user.id.as_str().into();
            let review = db::insert(&req.app.db, kind.reviews, &fields).await?;
            (
                review,
                "Review added successfully. It will be visible after approval.",
            )
        }
    };
    recalculate(&req.app, kind, id).await?;
    let sql = format!(
        "update {} set views = views + 1 where id = $1",
        kind.subjects
    );
    sqlx::query(AssertSqlSafe(sql))
        .bind(id)
        .execute(&req.app.db)
        .await?;
    if kind.reviews == BUSINESS.reviews {
        let partner = subject(&req.app, kind, id).await?;
        let (name, rating) = (http::text(&partner["name"]), &fields["rating"]);
        notify::send(
            &req.app,
            notify::Note {
                to: &http::text(&partner["ownerId"]),
                from: Some(&user.id),
                kind: "business_review_received",
                title: "New Review Received",
                message: format!(
                    "Your business \"{name}\" received a new {}-star review.",
                    http::plain(rating)
                ),
                data: json!({ "businessPartnerId": id, "businessName": name, "rating": rating }),
            },
        )
        .await;
    }
    let subject = subject(&req.app, kind, id).await?;
    let data = with_rating(json!({ "review": review }), &subject);
    Ok(reply::value(
        StatusCode::OK,
        &json!({ "success": true, "message": done, "data": data }),
    ))
}

async fn earlier(
    req: &Req,
    kind: &Kind,
    id: &str,
    user: &User,
) -> Result<Option<String>, ApiError> {
    let sql = format!(
        "select id from {} where {} = $1 and user_id = $2",
        kind.reviews, kind.subject
    );
    Ok(sqlx::query_scalar(AssertSqlSafe(sql))
        .bind(id)
        .bind(&user.id)
        .fetch_optional(&req.app.db)
        .await?)
}

pub async fn add_to_tour(user: User, req: Req) -> Reply {
    let fields = sent_review(&req)?;
    let id = req.param("tour_id");
    subject(&req.app, &TOUR, id).await?;
    let earlier = earlier(&req, &TOUR, id, &user).await?;
    if earlier.is_none()
        && let Some(refusal) = refusal(&req.app, &user, id).await?
    {
        return Err(message(
            StatusCode::FORBIDDEN,
            &http::text(&refusal["message"]),
        ));
    }
    save(&req, &TOUR, id, &user, fields, earlier).await
}

pub async fn add_to_business(user: User, req: Req) -> Reply {
    let fields = sent_review(&req)?;
    let id = req.param("business_partner_id");
    // Owners approve their own listing's reviews, so a self-review would publish itself.
    if subject(&req.app, &BUSINESS, id).await?["ownerId"] == user.id.as_str() {
        return Err(message(
            StatusCode::FORBIDDEN,
            "You cannot review your own business",
        ));
    }
    let earlier = earlier(&req, &BUSINESS, id, &user).await?;
    save(&req, &BUSINESS, id, &user, fields, earlier).await
}

async fn pending_business(user: User, req: Req) -> Reply {
    user.allow(&PARTNERS)?;
    let page = page_from(&req, 10, 100);
    let owner = (!user.is_admin()).then_some(&user.id);
    let from = "from business_reviews r left join users u on u.id = r.user_id left join business_partners b on b.id = r.business_partner_id \
         where r.status = 'pending' and ($1::text is null or b.owner_id = $1)";
    let rows = format!(
        "select r.*, {WRITER}, b.name as business_name {from} order by r.created_at desc limit $2 offset $3"
    );
    let total = format!("select count(*) {from}");
    let (reviews, total) = tokio::try_join!(
        db::all(
            &req.app.db,
            sqlx::query(AssertSqlSafe(rows))
                .bind(owner)
                .bind(page.limit)
                .bind(page.offset())
        ),
        db::count(&req.app.db, sqlx::query(AssertSqlSafe(total)).bind(owner)),
    )?;
    Ok(waiting(&reviews, total, page))
}

/// Public. A review that isn't approved is only for its writer, the business owner and admins.
async fn business_detail(viewer: Option<Viewer>, req: Req) -> Reply {
    let id = req.param("review_id");
    tokio::spawn(count_views(req.app.clone(), &BUSINESS, vec![id.to_owned()]));
    let sql = format!(
        "select r.*, {WRITER}, b.name as business_name, b.slug as business_slug, b.owner_id from business_reviews r \
         left join users u on u.id = r.user_id left join business_partners b on b.id = r.business_partner_id where r.id = $1"
    );
    let review = db::first(&req.app.db, sqlx::query(AssertSqlSafe(sql)).bind(id)).await?;
    let mut review = review.ok_or_else(|| missing(&req))?;
    let owner = review["ownerId"].take();
    let insider = viewer.is_some_and(|viewer| {
        let id = viewer.id.as_str();
        viewer.is_admin || owner == id || review["userId"] == id
    });
    if review["status"] != "approved" && !insider {
        return Err(missing(&req));
    }
    if let Some(review) = review.as_object_mut() {
        review.remove("ownerId");
    }
    let reviews = with_replies(&req.app, &BUSINESS, vec![review]).await?;
    Ok(reply::value(StatusCode::OK, &reviews[0]))
}

async fn toggle_business_like(user: User, req: Req) -> Reply {
    let id = req.param("review_id");
    find(&req, &BUSINESS).await?;
    let removed =
        sqlx::query("delete from business_review_likes where review_id = $1 and user_id = $2")
            .bind(id)
            .bind(&user.id)
            .execute(&req.app.db)
            .await?
            .rows_affected()
            > 0;
    if removed {
        bump(
            &req.app,
            "update business_reviews set likes = greatest(likes - 1, 0) where id = $1",
            id,
        )
        .await?;
    } else {
        let fields = json!({ "reviewId": id, "userId": user.id });
        db::insert(&req.app.db, "business_review_likes", &fields).await?;
        bump(
            &req.app,
            "update business_reviews set likes = likes + 1 where id = $1",
            id,
        )
        .await?;
    }
    let done = if removed {
        "Review unliked successfully"
    } else {
        "Review liked successfully"
    };
    Ok(reply::value(
        StatusCode::OK,
        &json!({ "success": true, "message": done, "isLiked": !removed }),
    ))
}
