//! Promo codes (`/promo-codes`) and display-only exchange rates (`/currency/rates`).

use std::time::Duration;

use axum::{
    Router,
    http::{HeaderValue, header},
    routing::{get, patch},
};
use chrono::{DateTime, NaiveDate, Utc};
use serde_json::{Map, Value, json};
use sqlx::PgConnection;

use crate::{
    app::{App, AppState},
    auth::User,
    db,
    http::{self, Reply, Req, created, ok},
    json::is_truthy,
    pricing::cents,
    reply::ApiError,
};

pub fn promos() -> Router<AppState> {
    Router::new()
        .route("/", get(list).post(add))
        .route("/{id}", patch(edit).delete(remove))
}

pub fn currency() -> Router<AppState> {
    Router::new().route("/rates", get(rates))
}

const MANAGERS: [&str; 2] = ["admin", "seller"];

/// Upper case without spaces, which is how codes are stored.
pub fn normal(code: &Value) -> String {
    http::text(code).to_uppercase().split_whitespace().collect()
}

/// The code and what it takes off, if it can be used for this tour and price now.
pub async fn check(
    app: &App,
    code: &Value,
    tour: &str,
    subtotal: f64,
) -> Result<(Value, f64), ApiError> {
    let invalid = || ApiError::bad("This promo code is not valid.");
    let query = "select p.*, u.role as owner_role, exists (select 1 from tour_authors a where a.tour_id = $2 and a.user_id = p.owner_id) as own_tour \
         from promo_codes p join users u on u.id = p.owner_id where p.code = $1";
    let found = db::first(&app.db, sqlx::query(query).bind(normal(code)).bind(tour)).await?;
    let promo = found
        .filter(|promo| promo["isActive"] == true)
        .ok_or_else(invalid)?;
    let day = |name: &str| date(promo[name].as_str()?);
    let amount = |name: &str| promo[name].as_f64();
    let now = Utc::now();
    let tours = promo["tourIds"]
        .as_array()
        .filter(|tours| !tours.is_empty());
    let refusal = if day("startsAt").is_some_and(|start| now < start) {
        "This promo code is not active yet."
    } else if day("expiresAt").is_some_and(|end| now > end) {
        "This promo code has expired."
    } else if amount("maxUses").is_some_and(|most| amount("usedCount") >= Some(most)) {
        "This promo code has reached its usage limit."
    } else if tours.is_some_and(|tours| !tours.iter().any(|id| *id == tour))
        || (promo["ownerRole"] != "admin" && promo["ownTour"] != true)
    {
        "This promo code does not apply to this tour."
    } else {
        ""
    };
    if !refusal.is_empty() {
        return Err(ApiError::bad(refusal));
    }
    if let Some(least) = amount("minBookingAmount").filter(|least| subtotal < *least) {
        return Err(ApiError::bad(format!(
            "This promo code needs a booking of at least ${least:.2}."
        )));
    }
    let value = amount("discountValue").unwrap_or(0.0);
    let off = if promo["discountType"] == "percentage" {
        subtotal * value / 100.0
    } else {
        value
    };
    let most = amount("maxDiscountAmount").unwrap_or(f64::INFINITY);
    let off = cents(off.min(most).min(subtotal));
    if off <= 0.0 {
        return Err(invalid());
    }
    Ok((promo, off))
}

/// Counts one use; false when the last one has just gone.
pub async fn redeem(conn: &mut PgConnection, id: &str) -> Result<bool, ApiError> {
    let used = sqlx::query(
        "update promo_codes set used_count = used_count + 1, updated_at = now() where id = $1 and (max_uses is null or used_count < max_uses)",
    )
    .bind(id)
    .execute(conn)
    .await?;
    Ok(used.rows_affected() > 0)
}

/// Gives back the use of a cancelled booking.
pub async fn release(app: &App, code: &str) -> Result<(), ApiError> {
    sqlx::query("update promo_codes set used_count = greatest(used_count - 1, 0), updated_at = now() where code = $1")
        .bind(code)
        .execute(&app.db)
        .await?;
    Ok(())
}

fn is_blank(value: &Value) -> bool {
    value.is_null() || *value == json!("")
}

fn optional_number(value: &Value, field: &str, min: f64) -> Result<Value, ApiError> {
    if is_blank(value) {
        return Ok(Value::Null);
    }
    match http::number(value).filter(|number| number.is_finite() && *number >= min) {
        Some(number) => Ok(json!(number)),
        None => Err(ApiError::bad(format!("{field} is not a valid number."))),
    }
}

/// `new Date(text)` for the forms the API receives: a date, or a date and time with or without a zone.
pub fn date(text: &str) -> Option<DateTime<Utc>> {
    let text = text.trim();
    if let Ok(time) = DateTime::parse_from_rfc3339(text) {
        return Some(time.to_utc());
    }
    if let Ok(day) = text.parse::<NaiveDate>() {
        return day.and_hms_opt(0, 0, 0).map(|time| time.and_utc());
    }
    // A time without a zone is the server's local time, which is UTC.
    ["%Y-%m-%dT%H:%M:%S%.f", "%Y-%m-%dT%H:%M"]
        .iter()
        .find_map(|form| chrono::NaiveDateTime::parse_from_str(text, form).ok())
        .map(|time| time.and_utc())
}

fn optional_date(value: &Value, field: &str) -> Result<Value, ApiError> {
    if is_blank(value) {
        return Ok(Value::Null);
    }
    let time = match value {
        Value::Number(ms) => ms.as_i64().and_then(DateTime::from_timestamp_millis),
        other => date(&http::text(other)),
    };
    time.map(|time| http::iso(&time).into())
        .ok_or_else(|| ApiError::bad(format!("{field} is not a valid date.")))
}

/// Checks what was sent. With `current` (an edit), fields may be missing and rules that involve two fields
/// use the stored value of the other one.
async fn read(req: &Req, user: &User, current: Option<&Value>) -> Result<Value, ApiError> {
    let needed = |name: &str| current.is_none() || req.sent(name).is_some();
    let mut fields = Map::new();
    if needed("code") {
        let code = normal(req.field("code"));
        let valid = (3..=32).contains(&code.len())
            && code
                .bytes()
                .all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_' || b == b'-');
        if !valid {
            return Err(ApiError::bad(
                "Code must be 3–32 characters: letters, numbers, - or _.",
            ));
        }
        fields.insert("code".into(), code.into());
    }
    if needed("discountType") {
        let kind = req.field("discountType");
        if *kind != "percentage" && *kind != "fixed" {
            return Err(ApiError::bad(
                "discountType must be 'percentage' or 'fixed'.",
            ));
        }
        fields.insert("discountType".into(), kind.clone());
    }
    if needed("discountValue") {
        let value = optional_number(req.field("discountValue"), "discountValue", 0.01)?;
        if value.is_null() {
            return Err(ApiError::bad("discountValue is required."));
        }
        fields.insert("discountValue".into(), value);
    }
    let after = |fields: &Map<String, Value>, name: &str| {
        let stored = || current.map_or(Value::Null, |row| row[name].clone());
        fields.get(name).cloned().unwrap_or_else(stored)
    };
    let value = after(&fields, "discountValue").as_f64();
    if after(&fields, "discountType") == "percentage" && value.is_some_and(|value| value > 100.0) {
        return Err(ApiError::bad(
            "A percentage discount cannot be more than 100.",
        ));
    }

    if let Some(text) = req.sent("description") {
        let short = || http::text(text).chars().take(300).collect::<String>();
        fields.insert(
            "description".into(),
            if is_truthy(text) {
                short().into()
            } else {
                Value::Null
            },
        );
    }
    for (name, min) in [("maxDiscountAmount", 0.01), ("minBookingAmount", 0.0)] {
        if let Some(value) = req.sent(name) {
            fields.insert(name.into(), optional_number(value, name, min)?);
        }
    }
    for name in ["startsAt", "expiresAt"] {
        if let Some(value) = req.sent(name) {
            fields.insert(name.into(), optional_date(value, name)?);
        }
    }
    let (starts, expires) = (after(&fields, "startsAt"), after(&fields, "expiresAt"));
    // Both are UTC in the same format, so they compare as text.
    if let (Some(starts), Some(expires)) = (starts.as_str(), expires.as_str())
        && expires <= starts
    {
        return Err(ApiError::bad(
            "The expiry date must be after the start date.",
        ));
    }
    if let Some(value) = req.sent("maxUses") {
        let uses = optional_number(value, "maxUses", 1.0)?;
        if uses.as_f64().is_some_and(|uses| uses.fract() != 0.0) {
            return Err(ApiError::bad("maxUses is not a valid number."));
        }
        #[expect(
            clippy::cast_possible_truncation,
            reason = "checked to be whole; Postgres refuses it if too large"
        )]
        fields.insert(
            "maxUses".into(),
            uses.as_f64().map(|uses| uses as i64).into(),
        );
    }
    if let Some(value) = req.sent("isActive") {
        fields.insert(
            "isActive".into(),
            (*value == json!(true) || *value == "true").into(),
        );
    }
    if let Some(value) = req.sent("tourIds") {
        let ids = value
            .as_array()
            .into_iter()
            .flatten()
            .map(http::text)
            .filter(|id| !id.is_empty());
        let ids: Vec<String> = ids.collect();
        may_discount(&req.app, user, &ids).await?;
        fields.insert(
            "tourIds".into(),
            if ids.is_empty() {
                Value::Null
            } else {
                ids.into()
            },
        );
    }
    Ok(Value::Object(fields))
}

async fn may_discount(app: &App, user: &User, tours: &[String]) -> Result<(), ApiError> {
    if tours.is_empty() {
        return Ok(());
    }
    let (wanted, found, owned): (i64, i64, i64) = sqlx::query_as(
        "select (select count(distinct id) from unnest($1::text[]) id), \
           (select count(*) from tours where id = any($1)), \
           (select count(*) from tour_authors where user_id = $2 and tour_id = any($1))",
    )
    .bind(tours)
    .bind(&user.id)
    .fetch_one(&app.db)
    .await?;
    if found != wanted {
        return Err(ApiError::bad(
            "One or more of the selected tours do not exist.",
        ));
    }
    if !user.is_admin() && owned != wanted {
        return Err(ApiError::forbidden(
            "You can only create promo codes for your own tours.",
        ));
    }
    Ok(())
}

async fn list(user: User, req: Req) -> Reply {
    user.allow(&MANAGERS)?;
    let query = sqlx::query(
        "select * from promo_codes where $1::text is null or owner_id = $1 order by created_at desc",
    );
    let owner = (!user.is_admin()).then_some(&user.id);
    ok(
        db::all(&req.app.db, query.bind(owner)).await?,
        "Promo codes retrieved",
    )
}

fn name_taken(error: sqlx::Error) -> ApiError {
    if ApiError::is_duplicate(&error) {
        return ApiError::conflict("A promo code with that name already exists.");
    }
    error.into()
}

async fn add(user: User, req: Req) -> Reply {
    user.allow(&MANAGERS)?;
    let mut fields = read(&req, &user, None).await?;
    fields["ownerId"] = user.id.into();
    let promo = db::insert(&req.app.db, "promo_codes", &fields)
        .await
        .map_err(name_taken)?;
    created(promo, "Promo code created")
}

async fn owned(user: &User, req: &Req) -> Result<Value, ApiError> {
    user.allow(&MANAGERS)?;
    let query = sqlx::query("select * from promo_codes where id = $1").bind(req.param("id"));
    let promo = db::first(&req.app.db, query).await?;
    let promo = promo.ok_or(ApiError::NotFound("Promo code not found."))?;
    if !user.is_admin() && promo["ownerId"] != user.id.as_str() {
        return Err(ApiError::forbidden(
            "You can only change your own promo codes.",
        ));
    }
    Ok(promo)
}

async fn edit(user: User, req: Req) -> Reply {
    let current = owned(&user, &req).await?;
    let fields = read(&req, &user, Some(&current)).await?;
    let promo = db::update(&req.app.db, "promo_codes", req.param("id"), &fields)
        .await
        .map_err(name_taken)?;
    ok(promo.unwrap_or_default(), "Promo code updated")
}

async fn remove(user: User, req: Req) -> Reply {
    owned(&user, &req).await?;
    let id = req.param("id");
    sqlx::query("delete from promo_codes where id = $1")
        .bind(id)
        .execute(&req.app.db)
        .await?;
    ok(json!({ "id": id }), "Promo code deleted")
}

const RATES_KEY: &str = "currency:rates:v1";
/// Rough values for when no live rate was ever fetched. Not for billing: bookings are always in USD.
const ROUGH_RATES: [(&str, f64); 12] = [
    ("USD", 1.0),
    ("EUR", 0.92),
    ("GBP", 0.79),
    ("AUD", 1.52),
    ("CAD", 1.37),
    ("INR", 83.5),
    ("NPR", 133.5),
    ("SGD", 1.35),
    ("JPY", 150.0),
    ("CNY", 7.2),
    ("AED", 3.67),
    ("CHF", 0.88),
];

/// Live rates are kept for 12 hours. Without them: the last good ones, else the rough ones.
async fn rates(req: Req) -> Reply {
    let cached = req.app.cache.lookup(RATES_KEY).await.value;
    let cached = cached.and_then(|text| serde_json::from_str::<Value>(&text).ok());
    let rates = match cached {
        Some(rates) => rates,
        None => {
            let live = live_rates(&req.app).await;
            let mut last = req.app.last_rates.lock().await;
            let (rates, ttl) = match live {
                Some(live) => {
                    *last = Some(live.clone());
                    (live, 12 * 3600)
                }
                None => {
                    let rough = || {
                        dated(
                            ROUGH_RATES
                                .iter()
                                .map(|(code, rate)| ((*code).to_owned(), json!(rate)))
                                .collect(),
                            "fallback",
                        )
                    };
                    (last.clone().unwrap_or_else(rough), 300)
                }
            };
            req.app.cache.set(RATES_KEY, &rates.to_string(), ttl).await;
            rates
        }
    };
    let mut response = ok(rates, "Exchange rates")?;
    response.headers_mut().insert(
        header::CACHE_CONTROL,
        HeaderValue::from_static("public, max-age=3600"),
    );
    Ok(response)
}

fn dated(rates: Map<String, Value>, source: &str) -> Value {
    let now = http::now();
    json!({ "base": "USD", "rates": rates, "updatedAt": now, "source": source })
}

async fn live_rates(app: &App) -> Option<Value> {
    let request = app
        .web
        .get("https://open.er-api.com/v6/latest/USD")
        .timeout(Duration::from_secs(5));
    let answer: Value = request.send().await.ok()?.json().await.ok()?;
    if answer["result"] != "success" {
        return None;
    }
    let rates: Map<String, Value> = ROUGH_RATES
        .iter()
        .map(|(code, _)| ((*code).to_owned(), answer["rates"][code].clone()))
        .filter(|(_, rate)| rate.as_f64().is_some_and(|rate| rate > 0.0))
        .collect();
    (rates.contains_key("USD") && rates.len() >= 5).then(|| dated(rates, "live"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codes_are_stored_one_way() {
        assert_eq!(normal(&json!(" summer 10 ")), "SUMMER10");
        assert_eq!(normal(&Value::Null), "");
    }

    #[test]
    fn dates_are_read_with_and_without_a_time() {
        assert_eq!(
            date("2027-01-02").unwrap().to_rfc3339(),
            "2027-01-02T00:00:00+00:00"
        );
        assert_eq!(
            date("2027-01-02T03:00:00+02:00").unwrap().to_rfc3339(),
            "2027-01-02T01:00:00+00:00"
        );
        assert_eq!(
            date("2027-01-02T03:04").unwrap().to_rfc3339(),
            "2027-01-02T03:04:00+00:00"
        );
        assert!(date("soon").is_none());
    }

    #[test]
    fn numbers_below_the_minimum_are_refused() {
        assert_eq!(optional_number(&json!("5"), "x", 0.01).unwrap(), json!(5.0));
        assert_eq!(optional_number(&json!(""), "x", 0.01).unwrap(), Value::Null);
        assert!(optional_number(&json!(0), "x", 0.01).is_err());
        assert!(optional_number(&json!("abc"), "x", 0.01).is_err());
    }
}
