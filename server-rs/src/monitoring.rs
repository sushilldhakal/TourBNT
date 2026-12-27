//! `/monitoring`: what this server answered in the last hour, kept in memory.

use std::{
    collections::{BTreeSet, HashMap, VecDeque},
    sync::Mutex,
    time::{Duration, Instant},
};

use axum::{Router, extract::State, http::StatusCode, routing::get};
use serde_json::{Value, json};

use crate::{
    app::AppState,
    auth::User,
    http::{self, Reply, Req, ok, with_status},
    json::number,
};

const KEEP: Duration = Duration::from_secs(60 * 60);
const MINUTE: Duration = Duration::from_secs(60);
/// Old entries go first beyond this, so a flood can't fill the memory.
const MOST: usize = 100_000;
const SLOW: Duration = Duration::from_secs(5);
/// How often the share of failed requests is checked.
const CHECK_EVERY: Duration = Duration::from_secs(30);

struct Answered {
    at: Instant,
    method: String,
    path: String,
    status: u16,
    took: Duration,
}

struct TooMany {
    at: Instant,
    path: String,
    visitor: String,
}

#[derive(Default)]
struct Seen {
    answered: VecDeque<Answered>,
    too_many: VecDeque<TooMany>,
    checked: Option<Instant>,
}

#[derive(Default)]
pub struct Metrics(Mutex<Seen>);

impl Metrics {
    fn seen(&self) -> std::sync::MutexGuard<'_, Seen> {
        self.0.lock().expect("no code panics with this lock")
    }

    pub fn answered(&self, method: &str, path: &str, status: u16, took: Duration) {
        if took > SLOW {
            tracing::warn!(method, path, ?took, "slow request");
        }
        let now = Instant::now();
        let mut seen = self.seen();
        while seen.answered.len() >= MOST
            || seen.answered.front().is_some_and(|old| now - old.at > KEEP)
        {
            seen.answered.pop_front();
        }
        seen.answered.push_back(Answered {
            at: now,
            method: method.to_owned(),
            path: path.to_owned(),
            status,
            took,
        });
        if seen
            .checked
            .is_some_and(|checked| now - checked < CHECK_EVERY)
        {
            return;
        }
        seen.checked = Some(now);
        let recent = seen.answered.iter().rev();
        let recent = recent.take_while(|answered| now - answered.at < 15 * MINUTE);
        let (all, failed) = recent.fold((0, 0), |(all, failed), answered| {
            (all + 1, failed + usize::from(answered.status >= 500))
        });
        if all >= 10 && failed * 10 > all {
            tracing::error!(failed, all, "more than a tenth of recent requests failed");
        }
    }

    pub fn too_many(&self, path: &str, visitor: &str) {
        tracing::warn!(path, visitor, "rate limit reached");
        let now = Instant::now();
        let mut seen = self.seen();
        while seen.too_many.len() >= MOST
            || seen.too_many.front().is_some_and(|old| now - old.at > KEEP)
        {
            seen.too_many.pop_front();
        }
        seen.too_many.push_back(TooMany {
            at: now,
            path: path.to_owned(),
            visitor: visitor.to_owned(),
        });
    }

    fn report(&self, window: Duration) -> Report {
        let now = Instant::now();
        let seen = self.seen();
        let recent: Vec<&Answered> = seen
            .answered
            .iter()
            .filter(|answered| now - answered.at < window)
            .collect();
        let failed = recent
            .iter()
            .filter(|answered| answered.status >= 400)
            .count();
        let millis = |answered: &Answered| answered.took.as_secs_f64() * 1000.0;
        let mean = |sum: f64, count: usize| if count == 0 { 0.0 } else { sum / count as f64 };
        let error_rate = mean(failed as f64 * 100.0, recent.len());
        let average = mean(
            recent.iter().map(|answered| millis(answered)).sum(),
            recent.len(),
        );

        let mut routes: HashMap<String, (usize, f64, usize, BTreeSet<u16>)> = HashMap::new();
        for answered in &recent {
            let route = routes
                .entry(format!("{} {}", answered.method, answered.path))
                .or_default();
            route.0 += 1;
            route.1 += millis(answered);
            if answered.status >= 400 {
                route.2 += 1;
                route.3.insert(answered.status);
            }
        }
        let mut routes: Vec<_> = routes.into_iter().collect();
        routes.sort_by(|a, b| b.1.0.cmp(&a.1.0).then_with(|| a.0.cmp(&b.0)));
        let top: Vec<Value> = routes
            .iter()
            .take(10)
            .map(|(route, (count, sum, ..))| {
                json!({ "endpoint": route, "count": count, "avgResponseTime": mean(*sum, *count) })
            })
            .collect();
        routes.sort_by_key(|(_, (_, _, failed, _))| std::cmp::Reverse(*failed));
        let errors: Vec<Value> = routes
            .iter()
            .filter(|(_, (_, _, failed, _))| *failed > 0)
            .take(10)
            .map(|(route, (_, _, failed, codes))| {
                let codes: Vec<String> = codes.iter().map(|code| format!("HTTP {code}")).collect();
                json!({ "endpoint": route, "count": failed, "errors": codes })
            })
            .collect();

        let mut visitors: HashMap<&str, (usize, BTreeSet<&str>)> = HashMap::new();
        let mut violations = 0;
        for refused in seen
            .too_many
            .iter()
            .filter(|refused| now - refused.at < window)
        {
            let visitor = visitors.entry(&refused.visitor).or_default();
            visitor.0 += 1;
            visitor.1.insert(&refused.path);
            violations += 1;
        }
        let mut visitors: Vec<_> = visitors.into_iter().collect();
        visitors.sort_by_key(|(_, (count, _))| std::cmp::Reverse(*count));
        let visitors: Vec<Value> = visitors
            .iter()
            .map(|(ip, (count, paths))| json!({ "ip": ip, "count": count, "endpoints": paths }))
            .collect();

        let mut slowest = recent.clone();
        slowest.sort_by_key(|answered| std::cmp::Reverse(answered.took));
        let slowest: Vec<Value> = slowest
            .iter()
            .take(10)
            .map(|answered| json!({ "endpoint": answered.path, "method": answered.method, "responseTime": number(millis(answered).round()) }))
            .collect();
        let shown_rate = if recent.is_empty() {
            "0%".to_owned()
        } else {
            format!("{error_rate:.2}%")
        };
        Report {
            error_rate,
            metrics: json!({
                "summary": {
                    "totalRequests": recent.len(), "successfulRequests": recent.len() - failed, "failedRequests": failed, "errorRate": shown_rate,
                    "averageResponseTime": number(average.round()), "rateLimitViolations": violations,
                },
                "topEndpoints": top, "errorsByEndpoint": errors, "rateLimitViolationsByIp": visitors, "slowestEndpoints": slowest,
            }),
        }
    }
}

struct Report {
    error_rate: f64,
    metrics: Value,
}

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/health", get(health))
        .route("/dashboard", get(dashboard))
}

async fn dashboard(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let minutes = req.query.integer("window").filter(|minutes| *minutes != 0);
    let minutes = minutes.unwrap_or(15);
    let window = u32::try_from(minutes.clamp(0, 60)).unwrap_or(0);
    let report = req.app.metrics.report(MINUTE * window);
    let data = json!({ "timeWindow": format!("{minutes} minutes"), "metrics": report.metrics });
    ok(data, "Metrics retrieved successfully")
}

async fn health(State(app): State<AppState>) -> Reply {
    let report = app.metrics.report(5 * MINUTE);
    let status = match report.error_rate {
        rate if rate > 25.0 => "unhealthy",
        rate if rate > 10.0 => "degraded",
        _ => "healthy",
    };
    let memory = memory();
    let summary = &report.metrics["summary"];
    let data = json!({
        "status": status, "timestamp": http::now(), "uptime": app.started.elapsed().as_secs_f64(),
        "memory": { "used": memory, "total": memory, "unit": "MB" },
        "recentMetrics": { "requests": summary["totalRequests"], "errorRate": summary["errorRate"], "avgResponseTime": summary["averageResponseTime"] },
    });
    let code = if status == "healthy" {
        StatusCode::OK
    } else {
        StatusCode::SERVICE_UNAVAILABLE
    };
    with_status(code, data, &format!("Health check: {status}"))
}

/// Megabytes this process uses; Linux only.
fn memory() -> Option<u64> {
    let status = std::fs::read_to_string("/proc/self/status").ok()?;
    let line = status
        .lines()
        .find_map(|line| line.strip_prefix("VmRSS:"))?;
    let kilobytes: u64 = line.split_whitespace().next()?.parse().ok()?;
    Some(kilobytes / 1024)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn failures_are_counted_by_route() {
        let metrics = Metrics::default();
        for status in [200, 200, 404, 500] {
            metrics.answered("GET", "/a", status, Duration::from_millis(10));
        }
        metrics.answered("GET", "/b", 200, Duration::from_millis(40));
        metrics.too_many("/a", "203.0.113.9");
        let report = metrics.report(MINUTE);
        let metrics = report.metrics;
        assert_eq!(metrics["summary"]["errorRate"], "40.00%");
        assert_eq!(metrics["summary"]["averageResponseTime"], 16);
        assert_eq!(
            metrics["errorsByEndpoint"],
            json!([{ "endpoint": "GET /a", "count": 2, "errors": ["HTTP 404", "HTTP 500"] }])
        );
        assert_eq!(metrics["slowestEndpoints"][0]["endpoint"], "/b");
        assert_eq!(metrics["rateLimitViolationsByIp"][0]["count"], 1);
    }
}
