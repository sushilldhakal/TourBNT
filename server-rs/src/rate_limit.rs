//! Limits on requests and login tries per visitor. Counts are kept in Redis, so every server shares them.

use std::{net::IpAddr, sync::LazyLock, time::Duration};

use axum::{
    extract::{Request, State},
    http::{HeaderMap, HeaderValue, StatusCode},
    middleware::Next,
    response::Response,
};
use ipnet::IpNet;
use serde_json::json;

use crate::{
    app::{App, AppState},
    http, reply,
};

const WINDOW: Duration = Duration::from_secs(15 * 60);

/// Cloudflare's published ranges, <https://www.cloudflare.com/ips>. Keep equal to the list in
/// `server/src/config/trustProxy.ts`.
static CLOUDFLARE: LazyLock<Vec<IpNet>> = LazyLock::new(|| {
    [
        "173.245.48.0/20",
        "103.21.244.0/22",
        "103.22.200.0/22",
        "103.31.4.0/22",
        "141.101.64.0/18",
        "108.162.192.0/18",
        "190.93.240.0/20",
        "188.114.96.0/20",
        "197.234.240.0/22",
        "198.41.128.0/17",
        "162.158.0.0/15",
        "104.16.0.0/13",
        "104.24.0.0/14",
        "172.64.0.0/13",
        "131.0.72.0/22",
        "2400:cb00::/32",
        "2606:4700::/32",
        "2803:f800::/32",
        "2405:b500::/32",
        "2405:8100::/32",
        "2a06:98c0::/29",
        "2c0f:f248::/32",
    ]
    .iter()
    .map(|range| range.parse().expect("the listed ranges are valid"))
    .collect()
});

/// Every request counts against the general limit.
pub async fn limit(State(app): State<AppState>, request: Request, next: Next) -> Response {
    // No forwarded address means the call came from this machine: the website rendering a page.
    let Some(visitor) = visitor(request.headers()) else {
        return next.run(request).await;
    };
    let path = request.uri().path().trim_start_matches("/api").to_owned();
    let message = "Too many requests, please try again later";
    let allowed = app.config.general_rate_limit;
    counted(
        &app,
        &format!("rl:general:{visitor}"),
        allowed,
        message,
        &path,
        next.run(request),
    )
    .await
}

/// Logins and everything around them allow only a few tries.
pub async fn logins(State(app): State<AppState>, request: Request, next: Next) -> Response {
    let visitor = visitor(request.headers()).unwrap_or_else(|| "127.0.0.1".to_owned());
    let path = request.uri().path().to_owned();
    let message = "Too many authentication attempts, please try again later";
    let allowed = if app.config.development { 100 } else { 10 };
    counted(
        &app,
        &format!("rl:auth:{visitor}"),
        allowed,
        message,
        &path,
        next.run(request),
    )
    .await
}

async fn counted(
    app: &App,
    key: &str,
    allowed: i64,
    message: &str,
    path: &str,
    answer: impl Future<Output = Response>,
) -> Response {
    let (hits, ttl) = match app.cache.count_hit(key, WINDOW).await {
        Ok(count) => count,
        Err(error) => {
            tracing::warn!(%error, "rate limit skipped, Redis did not answer");
            return answer.await;
        }
    };
    let reset = (ttl.max(0) + 999) / 1000;
    let mut response = if hits > allowed {
        let visitor = key.splitn(3, ':').last().unwrap_or_default();
        app.metrics.too_many(path, visitor);
        let mut refused = reply::value(
            StatusCode::TOO_MANY_REQUESTS,
            &json!({ "error": {
                "code": "RATE_LIMIT_EXCEEDED",
                "message": message,
                "details": { "retryAfter": WINDOW.as_secs(), "limit": allowed, "windowMs": WINDOW.as_secs() * 1000 },
                "timestamp": http::now(),
                "path": path,
            }}),
        );
        refused
            .headers_mut()
            .insert("retry-after", HeaderValue::from(reset));
        refused
    } else {
        answer.await
    };
    let headers = response.headers_mut();
    // The login limit is stricter and has written its own already.
    if headers.contains_key("ratelimit-limit") {
        return response;
    }
    if let Ok(policy) = HeaderValue::from_str(&format!("{allowed};w={}", WINDOW.as_secs())) {
        headers.insert("ratelimit-policy", policy);
    }
    headers.insert("ratelimit-limit", HeaderValue::from(allowed));
    headers.insert(
        "ratelimit-remaining",
        HeaderValue::from((allowed - hits).max(0)),
    );
    headers.insert("ratelimit-reset", HeaderValue::from(reset));
    response
}

/// The visitor's address: the last forwarded one that isn't a proxy of ours or Cloudflare. Earlier entries
/// are whatever the client typed, so they are never used. A proxy such as Traefik may forward only
/// Cloudflare's address; Cloudflare itself then says who the visitor is.
pub fn visitor(headers: &HeaderMap) -> Option<String> {
    let forwarded: Vec<&str> = headers
        .get_all("x-forwarded-for")
        .iter()
        .filter_map(|value| value.to_str().ok())
        .flat_map(|value| value.split(','))
        .map(str::trim)
        .filter(|address| !address.is_empty())
        .collect();
    let untrusted = forwarded.iter().rev().find(|address| !is_trusted(address));
    let from_cloudflare = || {
        forwarded
            .iter()
            .rev()
            .find(|address| is_cloudflare(address))?;
        headers.get("cf-connecting-ip")?.to_str().ok()
    };
    untrusted
        .copied()
        .or_else(from_cloudflare)
        .or(forwarded.first().copied())
        .map(str::to_owned)
}

/// Private addresses are the proxies and containers in front of this server.
fn is_trusted(address: &str) -> bool {
    let ours = address
        .parse()
        .is_ok_and(|ip: IpAddr| match ip.to_canonical() {
            IpAddr::V4(ip) => ip.is_loopback() || ip.is_private(),
            IpAddr::V6(ip) => ip.is_loopback() || ip.is_unique_local(),
        });
    ours || is_cloudflare(address)
}

fn is_cloudflare(address: &str) -> bool {
    address.parse().is_ok_and(|ip: IpAddr| {
        let ip = ip.to_canonical();
        CLOUDFLARE.iter().any(|range| range.contains(&ip))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn visitor_of(forwarded: &str) -> Option<String> {
        let mut headers = HeaderMap::new();
        headers.insert("x-forwarded-for", forwarded.parse().unwrap());
        visitor(&headers)
    }

    #[test]
    fn a_typed_address_is_not_believed() {
        assert_eq!(
            visitor_of("1.1.1.1, 203.0.113.9, 172.64.0.1").as_deref(),
            Some("203.0.113.9")
        );
        assert_eq!(visitor_of("203.0.113.9").as_deref(), Some("203.0.113.9"));
        assert_eq!(visitor(&HeaderMap::new()), None);
    }

    #[test]
    fn cloudflares_word_counts_only_when_it_forwarded_the_request() {
        let mut headers = HeaderMap::new();
        headers.insert("cf-connecting-ip", "198.51.100.7".parse().unwrap());
        for (forwarded, expected) in [
            ("172.64.0.1, 10.0.1.5", "198.51.100.7"),
            ("203.0.113.9, 172.18.0.2", "203.0.113.9"),
            ("10.0.1.5", "10.0.1.5"),
        ] {
            headers.insert("x-forwarded-for", forwarded.parse().unwrap());
            assert_eq!(visitor(&headers).as_deref(), Some(expected));
        }
    }
}
