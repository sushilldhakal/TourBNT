//! Routes, shared state and the headers every reply carries.

use std::{
    sync::Arc,
    time::{Duration, Instant},
};

use axum::{
    Router,
    body::Body,
    extract::{Request, State},
    http::{HeaderMap, HeaderValue, Method, StatusCode, Uri, header},
    middleware::{self, Next},
    response::{Html, Response},
    routing::get,
};
use serde_json::{Value, json};
use sqlx::{PgPool, postgres::PgPoolOptions};
use tokio::sync::Mutex;
use tower_http::{
    CompressionLevel, catch_panic::CatchPanicLayer, compression::CompressionLayer,
    normalize_path::NormalizePath,
};

use crate::{
    ads, agencies, ai,
    auth::{self, NewCookies},
    bookings,
    cache::Cache,
    catalog,
    config::Config,
    conversations, dashboard, email, gallery, health, home, inbox, invalidate, library, logins,
    monitoring::{self, Metrics},
    newsletters, operations, partners, passkeys, payouts, posts, presets, promo, rate_limit,
    reply::{self, ApiError},
    reviews, route_map, suppliers, tour_detail, tour_edit, tours, users,
};

pub type AppState = Arc<App>;

pub struct App {
    pub config: Config,
    pub db: PgPool,
    pub cache: Cache,
    pub started: Instant,
    /// Null when no mail login is set.
    pub mailer: Option<email::Mailer>,
    /// For calls to other services.
    pub web: reqwest::Client,
    /// The last live exchange rates, for when the source is down.
    pub last_rates: Mutex<Option<Value>>,
    pub live_ads: ads::Live,
    pub resting_ai: ai::Resting,
    pub metrics: Metrics,
}

impl App {
    /// Connections to Postgres and Redis open on first use, so the server starts even if one is down.
    pub fn new(config: Config) -> anyhow::Result<AppState> {
        let db = PgPoolOptions::new()
            .max_connections(config.database_pool_max)
            // Opening a connection is slow on the remote database: keep some ready.
            .min_connections(2)
            .idle_timeout(None)
            .acquire_timeout(Duration::from_secs(10))
            .connect_lazy(&config.database_url)?;
        Ok(Arc::new(Self {
            db,
            cache: Cache::new(&config.redis_url)?,
            started: Instant::now(),
            mailer: config.smtp.as_ref().map(email::mailer).transpose()?,
            web: reqwest::Client::new(),
            last_rates: Mutex::new(None),
            live_ads: Mutex::new(None),
            resting_ai: ai::Resting::default(),
            metrics: Metrics::default(),
            config,
        }))
    }
}

pub fn router(state: AppState) -> Router {
    let few_tries = middleware::from_fn_with_state(state.clone(), rate_limit::logins);
    let api = Router::new()
        .route("/health", get(health::health))
        .route("/home", get(home::home))
        .route("/tour-search", get(tours::tour_search))
        .route("/tour-search/latest", get(tours::tour_search_latest))
        .route("/tours", get(tours::list))
        .route("/tours/search", get(tours::search))
        .route("/tours/latest", get(tours::latest))
        .route("/tours/by-rating", get(tours::by_rating))
        .route("/tours/discounted", get(tours::discounted))
        .route("/tours/special-offers", get(tours::special_offers))
        .route("/tours/{tour_id}", get(tour_detail::detail))
        .route("/tours/{tour_id}/business", get(agencies::of_tour))
        .route("/tours/{tour_id}/route-map", get(route_map::of_tour))
        .nest(
            "/tours",
            suppliers::routes()
                .merge(tour_edit::routes())
                .merge(bookings::of_tours()),
        )
        .nest("/bookings", bookings::routes())
        .nest("/payouts", payouts::routes())
        .nest("/newsletters", newsletters::routes())
        .nest("/monitoring", monitoring::routes())
        .nest("/ai", ai::routes())
        .nest("/generate", ai::older())
        .nest("/agencies", agencies::routes())
        .nest("/business-partners", partners::routes())
        .nest("/posts", posts::posts())
        .nest("/comments", posts::comments())
        .nest("/faqs", library::faqs())
        .nest("/facts", library::facts())
        .nest("/notifications", inbox::notifications())
        .nest("/subscribers", inbox::subscribers())
        .nest("/promo-codes", promo::promos())
        .nest("/currency", promo::currency())
        .nest("/reviews", reviews::tour_reviews())
        .nest("/business-reviews", reviews::business_reviews())
        .route(
            "/tours/{tour_id}/reviews",
            get(reviews::of_tour).post(reviews::add_to_tour),
        )
        .route(
            "/tours/{tour_id}/reviews/eligibility",
            get(reviews::eligibility),
        )
        .route("/tours/{tour_id}/rating", get(reviews::tour_rating))
        .route(
            "/business-partners/{business_partner_id}/reviews",
            get(reviews::of_business).post(reviews::add_to_business),
        )
        .nest(
            "/users",
            users::routes()
                .merge(presets::routes())
                .merge(logins::older().route_layer(few_tries.clone())),
        )
        .nest("/auth", logins::auth().route_layer(few_tries.clone()))
        .nest(
            "/auth/passkeys",
            passkeys::routes().merge(passkeys::logins().route_layer(few_tries)),
        )
        .nest("/operations", operations::routes())
        .nest("/dashboard", dashboard::routes())
        .nest("/ads", ads::routes())
        .nest("/conversations", conversations::routes())
        .nest("/gallery", gallery::routes())
        .nest("/global", catalog::routes());
    let routes = Router::new()
        .nest("/api/v1", api)
        .nest("/api/v2/tours", tour_edit::version_2())
        .route("/", get(hello))
        .route("/api-docs", get(async || Html(include_str!("docs.html"))))
        .route(
            "/api-docs.json",
            get(async || {
                let kind = [(header::CONTENT_TYPE, "application/json")];
                (kind, include_str!("docs.json"))
            }),
        )
        .method_not_allowed_fallback(unknown)
        .fallback(unknown)
        // A bug in one request answers 500 instead of dropping the connection.
        .layer(CatchPanicLayer::custom(|_| {
            reply::error(
                StatusCode::INTERNAL_SERVER_ERROR,
                "Internal Server Error",
                "SERVER_ERROR",
            )
        }))
        .layer(middleware::from_fn_with_state(
            state.clone(),
            rate_limit::limit,
        ))
        .layer(middleware::from_fn_with_state(
            state.clone(),
            common_headers,
        ))
        .layer(CompressionLayer::new().quality(CompressionLevel::Precise(4)))
        .with_state(state);
    // `/tours/` is `/tours`, as in Express.
    Router::new()
        .fallback_service(NormalizePath::trim_trailing_slash(routes))
        // axum adds it for known paths; Express never sent it.
        .layer(middleware::map_response(async |mut response: Response| {
            response.headers_mut().remove(header::ALLOW);
            response
        }))
}

async fn hello() -> Response {
    let body = json!({ "message": "Hello, this is TourBnT APIs" });
    reply::value(StatusCode::OK, &body)
}

async fn unknown(method: Method, uri: Uri) -> ApiError {
    ApiError::missing(format!("Route {method} {} not found", uri.path()))
}

/// A browser asking whether the website may send a request.
fn preflight(request: &HeaderMap) -> Response {
    let mut response = Response::new(Body::empty());
    *response.status_mut() = StatusCode::NO_CONTENT;
    let headers = response.headers_mut();
    let methods = HeaderValue::from_static("GET,HEAD,PUT,PATCH,POST,DELETE");
    headers.insert(header::ACCESS_CONTROL_ALLOW_METHODS, methods);
    let vary = HeaderValue::from_static("Origin, Access-Control-Request-Headers");
    headers.insert(header::VARY, vary);
    for (asked, answer) in [
        (header::ORIGIN, header::ACCESS_CONTROL_ALLOW_ORIGIN),
        (
            header::ACCESS_CONTROL_REQUEST_HEADERS,
            header::ACCESS_CONTROL_ALLOW_HEADERS,
        ),
    ] {
        if let Some(value) = request.get(asked) {
            headers.insert(answer, value.clone());
        }
    }
    response
}

/// The security and cross-origin headers every reply has.
async fn common_headers(State(app): State<AppState>, mut request: Request, next: Next) -> Response {
    let started = Instant::now();
    let origin = request.headers().get(header::ORIGIN).cloned();
    let allowed = &app.config.allowed_origins;
    if let Some(origin) = &origin
        && !allowed.iter().any(|allowed| origin == allowed.as_str())
    {
        return reply::error(
            StatusCode::FORBIDDEN,
            "Not allowed by CORS",
            "FORBIDDEN_ERROR",
        );
    }
    let cookies = NewCookies::default();
    request.extensions_mut().insert(cookies.clone());
    let readable = matches!(*request.method(), Method::GET | Method::HEAD);
    let path = request.uri().path().to_owned();
    let request_headers = request.headers().clone();
    let method = request.method().clone();
    if method == Method::OPTIONS {
        let mut response = preflight(&request_headers);
        add_headers(response.headers_mut());
        return response;
    }
    let leaves = ["/api/v1/users/view-as", "/api/v1/users/logout"].contains(&path.as_str());
    let mut response = if !readable && !leaves && auth::viewing(&request_headers, &app).is_some() {
        reply::error(
            StatusCode::FORBIDDEN,
            "You are viewing someone else's account, so nothing can be changed. Reload the page and press Stop first.",
            "FORBIDDEN_ERROR",
        )
    } else {
        next.run(request).await
    };
    app.metrics.answered(
        method.as_str(),
        &path,
        response.status().as_u16(),
        started.elapsed(),
    );
    if !readable && response.status().as_u16() < 400 {
        invalidate::after_write(&app, &path).await;
    }
    let tag = response
        .headers()
        .get(header::ETAG)
        .and_then(|tag| tag.to_str().ok());
    if readable
        && response.status() == StatusCode::OK
        && tag.is_some_and(|tag| reply::is_fresh(&request_headers, tag))
    {
        *response.status_mut() = StatusCode::NOT_MODIFIED;
        *response.body_mut() = Body::empty();
        response.headers_mut().remove(header::CONTENT_TYPE);
        response.headers_mut().remove(header::CONTENT_LENGTH);
    }
    let headers = response.headers_mut();
    for cookie in cookies
        .0
        .lock()
        .expect("cookie list lock is never poisoned")
        .drain(..)
    {
        headers.append(header::SET_COOKIE, cookie);
    }
    headers.insert(header::VARY, HeaderValue::from_static("Origin"));
    add_headers(headers);
    if let Some(origin) = origin {
        headers.insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, origin);
    }
    response
}

fn add_headers(headers: &mut HeaderMap) {
    for (name, value) in [
        ("cross-origin-opener-policy", "same-origin"),
        ("cross-origin-resource-policy", "cross-origin"),
        ("origin-agent-cluster", "?1"),
        ("referrer-policy", "no-referrer"),
        ("strict-transport-security", "max-age=31536000"),
        ("x-content-type-options", "nosniff"),
        ("x-dns-prefetch-control", "off"),
        ("x-download-options", "noopen"),
        ("x-frame-options", "SAMEORIGIN"),
        ("x-permitted-cross-domain-policies", "none"),
        ("x-xss-protection", "0"),
        ("access-control-allow-credentials", "true"),
    ] {
        headers.insert(name, HeaderValue::from_static(value));
    }
}
