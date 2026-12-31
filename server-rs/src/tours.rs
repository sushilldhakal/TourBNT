//! Public tour lists: `/tours`, `/tours/search`, `/tours/latest` and friends, and `/tour-search`.

use std::collections::HashMap;

use axum::{
    extract::{Request, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use base64::{Engine, prelude::BASE64_URL_SAFE_NO_PAD};
use chrono::{DateTime, NaiveDate, SecondsFormat, Utc};
use serde::Serialize;
use serde_json::json;
use sqlx::{AssertSqlSafe, FromRow, PgPool, Postgres, QueryBuilder};

use crate::{
    app::AppState,
    http::contains,
    json::{Float, Json, Timestamp},
    query::{Query, strict_number},
    reply::{self, ApiError, FieldError},
};

const LIST_TTL_SECONDS: u32 = 60;
const RETRIEVED: &str = "Tours retrieved successfully";
const DEFAULT_LIMIT: i64 = 10;
const MAX_LIMIT: i64 = 100;

/// The columns of [`Tour`]: everything but the large texts and lists that only the tour page shows.
pub const TOUR_COLUMNS: &str = "tours.id, title, code, tours.description, excerpt, tour_status::text as tour_status, \
    cover_image, file, destination_id, location, fixed_departures, discount, pricing_options, pricing_groups, \
    tour_dates, enquiry, average_rating, approved_review_count, review_count, is_special_offer, views, \
    booking_count, price, price_per_person, min_size, max_size, group_size, sale_enabled, sale_price, \
    price_lock_date, pricing_options_enabled, fixed_departure, multiple_dates, payment_options, \
    tours.created_at, tours.updated_at";

/// How many days a tour lasts, when the seller gave a sensible number.
pub const TOUR_DAYS: &str = "(case when tours.tour_dates->>'days' ~ '^[0-9]{1,3}$' then (tours.tour_dates->>'days')::int end)";

#[derive(Debug, FromRow, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Tour {
    pub id: String,
    pub title: String,
    code: String,
    description: String,
    excerpt: Option<String>,
    tour_status: String,
    cover_image: Option<String>,
    file: Option<String>,
    destination_id: Option<String>,
    location: Option<Json>,
    fixed_departures: Option<Json>,
    discount: Option<Json>,
    pricing_options: Option<Json>,
    pricing_groups: Option<Json>,
    tour_dates: Option<Json>,
    enquiry: bool,
    average_rating: Float,
    approved_review_count: i32,
    review_count: i32,
    is_special_offer: bool,
    views: i32,
    booking_count: i32,
    price: Option<Float>,
    price_per_person: bool,
    min_size: i32,
    max_size: i32,
    group_size: Option<i32>,
    sale_enabled: bool,
    sale_price: Option<Float>,
    price_lock_date: Option<Timestamp>,
    pricing_options_enabled: bool,
    fixed_departure: bool,
    multiple_dates: bool,
    payment_options: Option<Json>,
    created_at: Timestamp,
    updated_at: Timestamp,
}

#[derive(Clone, Debug, FromRow, Serialize)]
pub struct Author {
    #[serde(skip)]
    tour_id: String,
    id: String,
    name: String,
    roles: String,
}

#[derive(Clone, Debug, FromRow, Serialize)]
pub struct Category {
    #[serde(skip)]
    tour_id: String,
    id: String,
    name: String,
    description: String,
}

/// Authors and categories of one tour.
#[derive(Debug, Default, Serialize)]
pub struct Relations {
    author: Vec<Author>,
    category: Vec<Category>,
}

#[derive(Debug, Serialize)]
struct ListedTour {
    #[serde(flatten)]
    tour: Tour,
    #[serde(flatten)]
    relations: Relations,
}

/// Authors and categories for a set of tours, by tour id.
pub async fn relations(
    db: &PgPool,
    tour_ids: &[String],
) -> Result<HashMap<String, Relations>, sqlx::Error> {
    let mut by_tour: HashMap<String, Relations> = HashMap::new();
    if tour_ids.is_empty() {
        return Ok(by_tour);
    }
    let authors = sqlx::query_as::<_, Author>(
        "select tour_authors.tour_id, users.id, users.name, users.role::text as roles \
         from tour_authors join users on tour_authors.user_id = users.id where tour_authors.tour_id = any($1)",
    )
    .bind(tour_ids)
    .fetch_all(db);
    let categories = sqlx::query_as::<_, Category>(
        "select tour_categories.tour_id, c.id, c.name, c.description \
         from tour_categories join global_categories c on tour_categories.category_id = c.id \
         where tour_categories.tour_id = any($1)",
    )
    .bind(tour_ids)
    .fetch_all(db);
    let (authors, categories) = tokio::try_join!(authors, categories)?;
    for author in authors {
        by_tour
            .entry(author.tour_id.clone())
            .or_default()
            .author
            .push(author);
    }
    for category in categories {
        by_tour
            .entry(category.tour_id.clone())
            .or_default()
            .category
            .push(category);
    }
    Ok(by_tour)
}

/// The published tours of one seller, newest first.
pub async fn published_by(db: &PgPool, author: &str) -> Result<impl Serialize + use<>, ApiError> {
    let sql = format!(
        "select {TOUR_COLUMNS} from tours where tour_status = 'Published' \
         and id in (select tour_id from tour_authors where user_id = $1) order by tours.created_at desc"
    );
    let query = sqlx::query_as(AssertSqlSafe(sql)).bind(author);
    Ok(with_relations(db, query.fetch_all(db).await?).await?)
}

async fn with_relations(db: &PgPool, tours: Vec<Tour>) -> Result<Vec<ListedTour>, sqlx::Error> {
    let ids: Vec<String> = tours.iter().map(|tour| tour.id.clone()).collect();
    let mut by_tour = relations(db, &ids).await?;
    Ok(tours
        .into_iter()
        .map(|tour| ListedTour {
            relations: by_tour.remove(&tour.id).unwrap_or_default(),
            tour,
        })
        .collect())
}

// ---------------------------------------------------------------------------
// Handlers
// ---------------------------------------------------------------------------

/// A ported list, and how its reply is cached.
#[derive(Clone, Copy)]
enum List {
    All,
    Search(Checks),
    Top(Top),
}

/// `/tours/search` refuses bad numbers; `/tour-search` ignores them.
#[derive(Clone, Copy)]
enum Checks {
    Strict,
    Lenient,
}

#[derive(Clone, Copy)]
enum Top {
    Latest,
    Rating,
    Discounted,
    SpecialOffers,
}

pub async fn list(State(app): State<AppState>, request: Request) -> Response {
    cached(app, request, "tours:public", List::All).await
}
pub async fn search(State(app): State<AppState>, request: Request) -> Response {
    cached(app, request, "tours-search", List::Search(Checks::Strict)).await
}
pub async fn tour_search(State(app): State<AppState>, request: Request) -> Response {
    cached(app, request, "tour-search", List::Search(Checks::Lenient)).await
}
pub async fn tour_search_latest(State(app): State<AppState>, request: Request) -> Response {
    cached(app, request, "tour-search-latest", List::Top(Top::Latest)).await
}
pub async fn latest(State(app): State<AppState>, request: Request) -> Response {
    cached(app, request, "tours-latest", List::Top(Top::Latest)).await
}
pub async fn by_rating(State(app): State<AppState>, request: Request) -> Response {
    cached(app, request, "tours-by-rating", List::Top(Top::Rating)).await
}
pub async fn discounted(State(app): State<AppState>, request: Request) -> Response {
    cached(app, request, "tours-discounted", List::Top(Top::Discounted)).await
}
pub async fn special_offers(State(app): State<AppState>, request: Request) -> Response {
    cached(
        app,
        request,
        "tours-special-offers",
        List::Top(Top::SpecialOffers),
    )
    .await
}

async fn cached(app: AppState, request: Request, prefix: &str, list: List) -> Response {
    let Some(query) = Query::parse(request.uri().query()) else {
        return ApiError::bad("Send each query parameter once.").into_response();
    };
    let url = request
        .uri()
        .path_and_query()
        .map_or("", |url| url.as_str());
    let key = format!("route:{prefix}:{url}");
    let found = app.cache.reply(&key).await;
    if let Some(body) = found.value {
        return reply::text(request.headers(), body);
    }

    let body = match list {
        List::All => match sort(&query) {
            Ok(sort) => all_tours(&app.db, &query, sort).await,
            Err(field) => return invalid_sort(field),
        },
        List::Search(checks) => search_tours(&app.db, &query, checks).await,
        List::Top(top) => top_tours(&app.db, top, limit(&query)).await,
    };
    match body {
        Ok(body) => {
            app.cache
                .store_reply(&key, body.clone(), LIST_TTL_SECONDS, found.epoch.as_deref())
                .await;
            reply::text(request.headers(), body)
        }
        Err(error) => error.into_response(),
    }
}

// ---------------------------------------------------------------------------
// /tours
// ---------------------------------------------------------------------------

#[derive(Clone, Copy, Debug, PartialEq)]
struct Sort {
    column: &'static str,
    direction: &'static str,
}

const NEWEST_FIRST: Sort = Sort {
    column: "tours.created_at",
    direction: "desc",
};
const SORT_FIELDS: [&str; 5] = ["createdAt", "price", "title", "views", "rating"];

fn sort_column(field: &str) -> Option<&'static str> {
    Some(match field {
        "createdAt" => "tours.created_at",
        "price" => "price",
        "title" => "title",
        "views" => "views",
        "rating" => "average_rating",
        _ => return None,
    })
}

/// `?sort=&order=` (ascending by default, unknown fields refused), else `?sortBy=&sortOrder=`
/// (descending by default, unknown fields ignored).
fn sort(query: &Query) -> Result<Sort, &str> {
    if let Some(field) = query.text("sort") {
        let descending = query
            .text("order")
            .is_some_and(|order| order.eq_ignore_ascii_case("desc"));
        return Ok(Sort {
            column: sort_column(field).ok_or(field)?,
            direction: if descending { "desc" } else { "asc" },
        });
    }
    Ok(Sort {
        column: query
            .text("sortBy")
            .and_then(sort_column)
            .unwrap_or(NEWEST_FIRST.column),
        direction: if query.text("sortOrder") == Some("asc") {
            "asc"
        } else {
            "desc"
        },
    })
}

fn invalid_sort(field: &str) -> Response {
    reply::value(
        StatusCode::BAD_REQUEST,
        &json!({ "error": {
            "code": "INVALID_SORT_FIELD",
            "message": format!("Invalid sort field: {field}"),
            "details": { "allowedFields": SORT_FIELDS, "providedField": field },
            "timestamp": Utc::now().to_rfc3339_opts(SecondsFormat::Millis, true),
            "path": "/",
        }}),
    )
}

async fn all_tours(db: &PgPool, query: &Query, sort: Sort) -> Result<String, ApiError> {
    let page = query.integer("page").filter(|page| *page > 0).unwrap_or(1);
    let limit = match query.text("limit") {
        Some(limit) if limit.eq_ignore_ascii_case("all") => MAX_LIMIT,
        _ => query
            .integer("limit")
            .filter(|limit| *limit > 0)
            .unwrap_or(DEFAULT_LIMIT)
            .min(MAX_LIMIT),
    };

    let filter = |sql: &mut QueryBuilder<Postgres>| {
        sql.push(" where (price_lock_date is null or price_lock_date > now()) and tour_status = 'Published'");
        if let Some(destination) = query.text("destination") {
            sql.push(" and destination_id = ")
                .push_bind(destination.to_owned());
        }
        // Visitors only ever see published tours, so asking for another status finds nothing.
        if matches!(query.text("status"), Some("Draft" | "Archived")) {
            sql.push(" and false");
        }
        if let Some(category) = query.text("category") {
            sql.push(
                " and tours.id in (select tour_id from tour_categories join global_categories c \
                 on category_id = c.id where c.name ilike ",
            )
            .push_bind(contains(category))
            .push(")");
        }
    };

    // With `?cursor=` the page starts after the last row seen, so late pages cost the same as the first.
    if let Some(cursor) = query.raw("cursor")
        && sort == NEWEST_FIRST
    {
        let mut sql = QueryBuilder::new(format!("select {TOUR_COLUMNS} from tours"));
        filter(&mut sql);
        if let Some((created_at, id)) = decode_cursor(cursor) {
            sql.push(" and (tours.created_at, tours.id) < (")
                .push_bind(created_at)
                .push(", ")
                .push_bind(id)
                .push(")");
        }
        sql.push(" order by tours.created_at desc, tours.id desc limit ")
            .push_bind(limit + 1);
        let mut tours: Vec<Tour> = sql.build_query_as().fetch_all(db).await?;
        let page_size = usize::try_from(limit).unwrap_or(usize::MAX);
        let has_more = tours.len() > page_size;
        tours.truncate(page_size);
        let next = tours.last().filter(|_| has_more).map(encode_cursor);
        let items = with_relations(db, tours).await?;
        return paginated(
            &items,
            &Pagination {
                page: 1,
                limit,
                total_items: None,
                total_pages: None,
                next_cursor: Some(next),
            },
        );
    }

    let mut sql = QueryBuilder::new(format!("select {TOUR_COLUMNS} from tours"));
    filter(&mut sql);
    sql.push(format!(
        " order by {} {}, tours.id limit ",
        sort.column, sort.direction
    ));
    sql.push_bind(limit)
        .push(" offset ")
        .push_bind((page - 1).saturating_mul(limit));
    let mut count = QueryBuilder::new("select count(*) from tours");
    filter(&mut count);
    page_of(db, sql, count, page, limit).await
}

fn encode_cursor(tour: &Tour) -> String {
    BASE64_URL_SAFE_NO_PAD.encode(format!("{}|{}", tour.created_at.iso(), tour.id))
}

fn decode_cursor(cursor: &str) -> Option<(DateTime<Utc>, String)> {
    let text = String::from_utf8(BASE64_URL_SAFE_NO_PAD.decode(cursor).ok()?).ok()?;
    let (created_at, id) = text.split_once('|')?;
    let created_at = DateTime::parse_from_rfc3339(created_at)
        .ok()?
        .with_timezone(&Utc);
    (!id.is_empty()).then(|| (created_at, id.to_owned()))
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

async fn search_tours(db: &PgPool, query: &Query, checks: Checks) -> Result<String, ApiError> {
    if matches!(checks, Checks::Strict) {
        check_search(query)?;
    }
    let page = query.integer("page").unwrap_or(1).max(1);
    let limit = limit(query);
    let (start, end) = (date(query, "startDate"), date(query, "endDate"));

    let filter = |sql: &mut QueryBuilder<Postgres>| {
        sql.push(" where tour_status = 'Published'");
        if let Some(keyword) = query.text("keyword") {
            let pattern = contains(keyword);
            sql.push(" and (title ilike ").push_bind(pattern.clone());
            sql.push(" or description ilike ")
                .push_bind(pattern.clone());
            sql.push(" or outline ilike ").push_bind(pattern).push(")");
        }
        if let Some(destination) = query.text("destination") {
            sql.push(" and destination_id = ")
                .push_bind(destination.to_owned());
        }
        for (name, condition) in [
            ("minPrice", " and price >= "),
            ("maxPrice", " and price <= "),
            ("rating", " and average_rating >= "),
        ] {
            if let Some(number) = query.float(name) {
                sql.push(condition).push_bind(number);
            }
        }
        if start.is_some() || end.is_some() {
            travelling_between(sql, start, end);
        }
        for (name, comparison) in [("minDays", " >= "), ("maxDays", " <= ")] {
            if let Some(days) = query.integer(name) {
                sql.push(format!(" and {TOUR_DAYS}{comparison}"))
                    .push_bind(days);
            }
        }
        if let Some(guests) = query.integer("guests") {
            // A tour without a group limit has room for everyone.
            sql.push(" and (max_size <= 0 or max_size >= ")
                .push_bind(guests)
                .push(")");
        }
        if let Some(category) = query.text("category") {
            sql.push(" and tours.id in (select tour_id from tour_categories where category_id = ")
                .push_bind(category.to_owned())
                .push(")");
        }
    };

    let mut sql = QueryBuilder::new(format!("select {TOUR_COLUMNS} from tours"));
    filter(&mut sql);
    sql.push(" order by tours.created_at desc, tours.id limit ")
        .push_bind(limit);
    sql.push(" offset ")
        .push_bind((page - 1).saturating_mul(limit));
    let mut count = QueryBuilder::new("select count(*) from tours");
    filter(&mut count);
    page_of(db, sql, count, page, limit).await
}

/// Keeps tours with a departure inside the window. A tour without departures matches on its overall
/// date range, or always when it has none (bookable any time).
fn travelling_between(
    sql: &mut QueryBuilder<Postgres>,
    start: Option<NaiveDate>,
    end: Option<NaiveDate>,
) {
    const DEPARTURES: &str = "coalesce(tour_dates->'departures', '[]'::jsonb)";
    const RANGE: &str = "coalesce(tour_dates->'dateRange', tour_dates->'defaultDateRange')";
    let day = |value: &str| format!("nullif(left({value}, 10), '')::date");
    let (from, to) = (day("d->'dateRange'->>'from'"), day("d->'dateRange'->>'to'"));
    let (range_from, range_to) = (
        day(&format!("{RANGE}->>'from'")),
        day(&format!("{RANGE}->>'to'")),
    );
    let start = start.unwrap_or(NaiveDate::from_ymd_opt(1, 1, 1).unwrap_or(NaiveDate::MIN));
    let end = end.unwrap_or(NaiveDate::from_ymd_opt(9999, 12, 31).unwrap_or(NaiveDate::MAX));

    sql.push(format!(
        " and ((jsonb_typeof({DEPARTURES}) = 'array' and exists (select 1 from jsonb_array_elements({DEPARTURES}) d where {from} <= "
    ));
    sql.push_bind(end)
        .push(format!(" and coalesce({to}, {from}) >= "))
        .push_bind(start);
    sql.push(format!(
        ")) or ((jsonb_typeof({DEPARTURES}) <> 'array' or jsonb_array_length({DEPARTURES}) = 0) \
         and ({RANGE}->>'from' is null or ({range_from} <= "
    ));
    sql.push_bind(end)
        .push(format!(" and coalesce({range_to}, "))
        .push_bind(end)
        .push(") >= ")
        .push_bind(start);
    sql.push("))))");
}

/// A real date at the start of the value; anything else is ignored.
fn date(query: &Query, key: &str) -> Option<NaiveDate> {
    let day = query.text(key)?.get(..10)?;
    let shaped = day.bytes().enumerate().all(|(index, byte)| match index {
        4 | 7 => byte == b'-',
        _ => byte.is_ascii_digit(),
    });
    shaped
        .then(|| NaiveDate::parse_from_str(day, "%Y-%m-%d").ok())
        .flatten()
}

fn check_search(query: &Query) -> Result<(), ApiError> {
    let number = |key| query.text(key).map(strict_number);
    let (min, max) = (number("minPrice"), number("maxPrice"));
    let mut errors = Vec::new();
    let invalid = |price: Option<Option<f64>>| {
        price.is_some_and(|price| price.is_none_or(|price| price < 0.0))
    };
    if invalid(min) {
        errors.push(FieldError {
            field: "minPrice",
            message: "Minimum price must be a non-negative number",
        });
    }
    if invalid(max) {
        errors.push(FieldError {
            field: "maxPrice",
            message: "Maximum price must be a non-negative number",
        });
    }
    if let (Some(Some(min)), Some(Some(max))) = (min, max)
        && min > max
    {
        errors.push(FieldError {
            field: "priceRange",
            message: "Minimum price cannot be greater than maximum price",
        });
    }
    if number("rating")
        .is_some_and(|rating| rating.is_none_or(|rating| !(0.0..=5.0).contains(&rating)))
    {
        errors.push(FieldError {
            field: "rating",
            message: "Rating must be between 0 and 5",
        });
    }
    if !errors.is_empty() {
        return Err(ApiError::Validation {
            message: "Validation failed",
            errors,
        });
    }

    let refuse = |field, message| {
        Err(ApiError::Validation {
            message,
            errors: vec![FieldError { field, message }],
        })
    };
    if query.text("page").is_some() && query.integer("page").is_none_or(|page| page < 1) {
        return refuse("page", "Page must be a positive integer");
    }
    if query.text("limit").is_some_and(|limit| limit != "all")
        && query
            .integer("limit")
            .is_none_or(|limit| !(1..=MAX_LIMIT).contains(&limit))
    {
        return refuse("limit", "Limit must be between 1 and 100, or \"all\"");
    }
    Ok(())
}

/// 1 to 100; missing, zero or nonsense means 10.
fn limit(query: &Query) -> i64 {
    query
        .integer("limit")
        .filter(|limit| *limit != 0)
        .unwrap_or(DEFAULT_LIMIT)
        .clamp(1, MAX_LIMIT)
}

// ---------------------------------------------------------------------------
// Latest, by rating, discounted, special offers
// ---------------------------------------------------------------------------

async fn top_tours(db: &PgPool, top: Top, limit: i64) -> Result<String, ApiError> {
    let (condition, order) = match top {
        Top::Latest => ("", "tours.created_at"),
        Top::Rating => (" and review_count > 0", "average_rating"),
        Top::Discounted => (
            " and (discount->>'discountEnabled')::boolean is true",
            "tours.created_at",
        ),
        Top::SpecialOffers => (" and is_special_offer", "tours.created_at"),
    };
    let sql = format!(
        "select {TOUR_COLUMNS} from tours where tour_status = 'Published'{condition} order by {order} desc, tours.id limit $1"
    );
    let tours = sqlx::query_as(AssertSqlSafe(sql))
        .bind(limit)
        .fetch_all(db)
        .await?;
    reply::success(&with_relations(db, tours).await?, RETRIEVED)
}

// ---------------------------------------------------------------------------
// Paginated replies
// ---------------------------------------------------------------------------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Pagination {
    page: i64,
    limit: i64,
    total_items: Option<i64>,
    total_pages: Option<i64>,
    /// `Some(None)` is a cursor request with nothing after it, sent as `null`.
    #[serde(skip_serializing_if = "Option::is_none")]
    next_cursor: Option<Option<String>>,
}

async fn page_of(
    db: &PgPool,
    mut rows: QueryBuilder<Postgres>,
    mut count: QueryBuilder<Postgres>,
    page: i64,
    limit: i64,
) -> Result<String, ApiError> {
    let (tours, total) = tokio::try_join!(
        rows.build_query_as::<Tour>().fetch_all(db),
        count.build_query_scalar::<i64>().fetch_one(db),
    )?;
    let items = with_relations(db, tours).await?;
    let pages = (total + limit - 1) / limit;
    paginated(
        &items,
        &Pagination {
            page,
            limit,
            total_items: Some(total),
            total_pages: Some(pages),
            next_cursor: None,
        },
    )
}

fn paginated(items: &[ListedTour], pagination: &Pagination) -> Result<String, ApiError> {
    #[derive(Serialize)]
    struct Body<'a> {
        success: bool,
        items: &'a [ListedTour],
        pagination: &'a Pagination,
        message: &'static str,
    }
    Ok(serde_json::to_string(&Body {
        success: true,
        items,
        pagination,
        message: RETRIEVED,
    })?)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn query(raw: &str) -> Query {
        Query::parse(Some(raw)).unwrap()
    }

    #[test]
    fn dates_must_be_real() {
        assert_eq!(
            date(&query("d=2026-02-28T10:00:00Z"), "d"),
            NaiveDate::from_ymd_opt(2026, 2, 28)
        );
        for bad in [
            "2026-13-45",
            "2026-02-30",
            "tomorrow",
            "2026-2-3",
            "20é6-02-02x",
        ] {
            assert_eq!(
                date(&query(&format!("d={bad}")), "d"),
                None,
                "input {bad:?}"
            );
        }
    }

    #[test]
    fn sorting_defaults_match_node() {
        assert_eq!(sort(&query("")), Ok(NEWEST_FIRST));
        assert_eq!(
            sort(&query("sort=price")),
            Ok(Sort {
                column: "price",
                direction: "asc"
            })
        );
        assert_eq!(sort(&query("sort=evil;--")), Err("evil;--"));
        assert_eq!(sort(&query("sortBy=evil")), Ok(NEWEST_FIRST));
    }

    #[test]
    fn search_numbers_are_checked() {
        assert!(check_search(&query("minPrice=10&maxPrice=20&rating=5&limit=all")).is_ok());
        for bad in [
            "minPrice=-1",
            "maxPrice=abc",
            "minPrice=9&maxPrice=2",
            "rating=6",
            "page=0",
            "limit=101",
        ] {
            assert!(check_search(&query(bad)).is_err(), "input {bad:?}");
        }
    }

    #[test]
    fn a_cursor_survives_the_round_trip() {
        let cursor = BASE64_URL_SAFE_NO_PAD.encode("2026-12-26T12:30:22.408Z|abc");
        assert_eq!(decode_cursor(&cursor).unwrap().1, "abc");
        assert!(decode_cursor("garbage").is_none());
    }
}
