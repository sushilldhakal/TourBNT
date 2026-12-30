//! `/payouts`: what the platform keeps of a booking, and paying sellers the rest.

use axum::{
    Router,
    http::StatusCode,
    routing::{get, patch, post, put},
};
use serde_json::{Value, json};
use sqlx::{AssertSqlSafe, Row};

use crate::{
    app::{App, AppState},
    auth::User,
    db,
    email::{self, Notice},
    http::{self, Reply, Req, created, ok},
    json::{is_truthy, number, str},
    pricing::cents,
    reply::ApiError,
};

const TABLE: &str = "payouts";
const SELLERS: [&str; 2] = ["seller", "admin"];
const NOT_FOUND: ApiError = ApiError::NotFound("Payout not found.");
/// When the trip of booking `b` is over: a day after it leaves for each day it takes.
macro_rules! trip_over {
    () => {
        "(b.departure_date + interval '1 day' * coalesce((select greatest(1, \
            case when jsonb_typeof(t.itinerary) = 'array' then jsonb_array_length(t.itinerary) end, \
            case when t.tour_dates->>'days' ~ '^[0-9]{1,3}$' then (t.tour_dates->>'days')::int end) \
          from tours t where t.id = b.tour_id), 1))"
    };
}
pub const TRIP_OVER: &str = trip_over!();
/// Paid bookings `b` whose trip is over and that are in no payout yet.
pub const PAYABLE: &str = concat!(
    "b.payout_id is null and b.payment_status = 'paid' and b.status in ('confirmed', 'completed') \
     and b.seller_earning > 0 and ",
    trip_over!(),
    " < now()"
);

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", post(add))
        .route("/me/summary", get(summary))
        .route("/me", get(mine))
        .route("/admin/balances", get(balances))
        .route("/admin/all", get(all))
        .route("/admin/commission", get(commission).put(set_commission))
        .route(
            "/admin/sellers/{seller_id}/commission",
            put(set_seller_commission),
        )
        .route("/{payout_id}/pay", patch(pay))
        .route("/{payout_id}", get(statement).delete(remove))
}

// The platform's share

async fn usual_rate(app: &App) -> Result<f64, ApiError> {
    let saved: Option<Value> =
        sqlx::query_scalar("select value from app_settings where key = 'commission'")
            .fetch_optional(&app.db)
            .await?;
    let saved = saved.and_then(|saved| http::number(saved.get("defaultRate")?));
    Ok(saved
        .filter(|rate| (0.0..=100.0).contains(rate))
        .unwrap_or(app.config.commission_rate))
}

async fn rate_of(app: &App, seller: &str) -> Result<f64, ApiError> {
    let own: Option<Option<f64>> =
        sqlx::query_scalar("select commission_rate from users where id = $1")
            .bind(seller)
            .fetch_optional(&app.db)
            .await?;
    match own.flatten() {
        Some(rate) => Ok(rate),
        None => usual_rate(app).await,
    }
}

/// Who is paid for a tour: its first writer.
pub async fn seller_of(app: &App, tour: &str) -> Result<Option<String>, ApiError> {
    let query = "select user_id from tour_authors where tour_id = $1 order by user_id limit 1";
    Ok(sqlx::query_scalar(query)
        .bind(tour)
        .fetch_optional(&app.db)
        .await?)
}

/// Who earns what from a new booking. Kept with it, so a later rate changes nothing.
pub async fn share(app: &App, tour: &str, total: f64) -> Result<Value, ApiError> {
    let Some(seller) = seller_of(app, tour).await? else {
        return Ok(
            json!({ "sellerId": null, "commissionRate": null, "commissionAmount": 0, "sellerEarning": 0 }),
        );
    };
    let rate = rate_of(app, &seller).await?;
    let kept = cents(total * rate / 100.0);
    Ok(json!({
        "sellerId": seller, "commissionRate": number(rate), "commissionAmount": number(kept), "sellerEarning": number(cents(total - kept)),
    }))
}

fn percentage(value: &Value) -> Result<f64, ApiError> {
    let rate = (!value.is_null()).then(|| http::number(value)).flatten();
    rate.filter(|rate| (0.0..=100.0).contains(rate))
        .ok_or_else(|| ApiError::bad("Commission must be a percentage between 0 and 100."))
}

async fn commission(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let rate = usual_rate(&req.app).await?;
    ok(
        json!({ "defaultRate": number(rate) }),
        "Commission settings",
    )
}

async fn set_commission(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let value = json!({ "defaultRate": number(percentage(req.field("defaultRate"))?) });
    sqlx::query(
        "insert into app_settings (key, value) values ('commission', $1) on conflict (key) do update set value = $1, updated_at = now()",
    )
    .bind(&value)
    .execute(&req.app.db)
    .await?;
    ok(value, "Default commission updated")
}

async fn set_seller_commission(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let seller = req.param("seller_id");
    // Empty means the usual rate again.
    let rate = match req.field("rate") {
        Value::Null => Value::Null,
        Value::String(text) if text.is_empty() => Value::Null,
        rate => number(percentage(rate)?),
    };
    let fields = json!({ "commissionRate": rate });
    let changed = db::update(&req.app.db, "users", seller, &fields).await?;
    req.app.invalidate_user(seller, false).await;
    changed.ok_or(ApiError::NotFound("Seller not found."))?;
    ok(json!({ "rate": rate }), "Seller commission updated")
}

// What is owed

async fn summary(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let app = &req.app;
    let query = format!(
        "select coalesce(sum(b.seller_earning) filter (where {PAYABLE}), 0)::float8 as payable, count(*) filter (where {PAYABLE}) as payable_count, \
           coalesce(sum(b.seller_earning) filter (where {UPCOMING}), 0)::float8 as upcoming, count(*) filter (where {UPCOMING}) as upcoming_count, \
           (select coalesce(sum(amount) filter (where status = 'pending'), 0)::float8 from payouts where seller_id = $1) as waiting, \
           (select coalesce(sum(amount) filter (where status = 'paid'), 0)::float8 from payouts where seller_id = $1) as paid \
         from bookings b where b.seller_id = $1",
        UPCOMING = format_args!(
            "b.payout_id is null and b.payment_status = 'paid' and b.status in ('pending', 'confirmed', 'completed') \
            and b.seller_earning > 0 and {TRIP_OVER} >= now()"
        )
    );
    let query = sqlx::query(AssertSqlSafe(query)).bind(&user.id);
    let sums = db::one(&app.db, query).await?;
    let money = |name: &str| number(cents(sums[name].as_f64().unwrap_or(0.0)));
    let data = json!({
        "commissionRate": number(rate_of(app, &user.id).await?), "currency": "USD",
        "payable": { "amount": money("payable"), "bookings": sums["payableCount"] },
        "upcoming": { "amount": money("upcoming"), "bookings": sums["upcomingCount"] },
        "inPendingPayouts": money("waiting"), "paidOut": money("paid"),
    });
    ok(data, "Earnings summary")
}

async fn balances(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let query = format!(
        "select u.id as seller_id, u.name, u.email, u.commission_rate, sum(b.seller_earning)::float8 as amount, count(*) as bookings, \
           min({TRIP_OVER}) as due_since, u.seller_info->'bankDetails' as bank_details \
         from bookings b join users u on u.id = b.seller_id where {PAYABLE} group by u.id order by amount desc"
    );
    let mut rows = db::all(&req.app.db, sqlx::query(AssertSqlSafe(query))).await?;
    for row in &mut rows {
        row["amount"] = number(cents(row["amount"].as_f64().unwrap_or(0.0)));
    }
    ok(rows, "Seller balances")
}

// Payouts

async fn list(app: &App, seller: Option<&str>) -> Result<Vec<Value>, ApiError> {
    let query = "select p.*, u.name as seller_name, u.email as seller_email, u.seller_info->'bankDetails' as bank_details from payouts p join users u on u.id = p.seller_id \
         where $1::text is null or p.seller_id = $1 order by p.created_at desc";
    Ok(db::all(&app.db, sqlx::query(query).bind(seller)).await?)
}

async fn mine(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    ok(list(&req.app, Some(&user.id)).await?, "Payouts")
}

async fn all(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    ok(list(&req.app, None).await?, "All payouts")
}

async fn add(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    if !is_truthy(req.field("sellerId")) {
        let message = "sellerId is required";
        return Err(http::message(StatusCode::BAD_REQUEST, message));
    }
    let seller = http::text(req.field("sellerId"));
    let mut tx = req.app.db.begin().await?;
    let query = format!(
        "select b.id, b.seller_earning from bookings b where b.seller_id = $1 and {PAYABLE} for update"
    );
    let rows = sqlx::query(AssertSqlSafe(query))
        .bind(&seller)
        .fetch_all(&mut *tx)
        .await?;
    if rows.is_empty() {
        return Err(ApiError::bad("This seller has nothing payable right now."));
    }
    let mut bookings: Vec<String> = Vec::with_capacity(rows.len());
    let mut sum = 0.0;
    for row in &rows {
        bookings.push(row.try_get(0)?);
        sum += row.try_get::<f64, _>(1)?;
    }
    let notes = req.trimmed("notes");
    let fields = json!({
        "sellerId": seller, "amount": number(cents(sum)), "bookingCount": rows.len(), "createdBy": user.id, "notes": http::or_null(&notes.into()),
    });
    let payout = db::insert(&mut *tx, TABLE, &fields).await?;
    sqlx::query("update bookings set payout_id = $1, updated_at = now() where id = any($2)")
        .bind(str(&payout["id"]))
        .bind(bookings)
        .execute(&mut *tx)
        .await?;
    tx.commit().await?;
    created(payout, "Payout created")
}

async fn pay(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let app = &req.app;
    let id = req.param("payout_id");
    let reference = req.trimmed("reference");
    if reference.is_empty() {
        return Err(ApiError::bad(
            "Enter the transfer reference (bank transaction id) for this payout.",
        ));
    }
    db::find(&app.db, TABLE, id).await?.ok_or(NOT_FOUND)?;
    let fields = json!({ "status": "paid", "reference": reference, "paidAt": http::now() });
    let paid = db::update_if(&app.db, TABLE, id, &fields, "payouts.status <> 'paid'").await?;
    let paid = paid.ok_or_else(|| ApiError::bad("This payout is already marked as paid."))?;
    email::later(app, Notice::PayoutPaid, id);
    ok(paid, "Payout marked as paid")
}

/// Takes a booking that is no longer payable out of a payout that hasn't been sent yet.
pub async fn forget_booking(app: &App, booking: &str) -> Result<(), ApiError> {
    let mut tx = app.db.begin().await?;
    let payout: Option<String> = sqlx::query_scalar(
        "select p.id from payouts p join bookings b on b.payout_id = p.id \
         where b.id = $1 and p.status = 'pending' \
           and not (b.payment_status = 'paid' and b.status in ('confirmed', 'completed')) for update of p",
    )
    .bind(booking)
    .fetch_optional(&mut *tx)
    .await?;
    let Some(payout) = payout else {
        return Ok(());
    };
    sqlx::query("update bookings set payout_id = null, updated_at = now() where id = $1")
        .bind(booking)
        .execute(&mut *tx)
        .await?;
    for query in [
        "update payouts p set amount = b.amount, booking_count = b.count, updated_at = now() \
         from (select round(sum(seller_earning)::numeric, 2) as amount, count(*) as count from bookings where payout_id = $1) b \
         where p.id = $1 and b.count > 0",
        "delete from payouts where id = $1 and not exists (select 1 from bookings where payout_id = $1)",
    ] {
        sqlx::query(query).bind(&payout).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    Ok(())
}

async fn remove(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let id = req.param("payout_id");
    let mut tx = req.app.db.begin().await?;
    let status: Option<String> =
        sqlx::query_scalar("select status from payouts where id = $1 for update")
            .bind(id)
            .fetch_optional(&mut *tx)
            .await?;
    if status.ok_or(NOT_FOUND)? == "paid" {
        return Err(ApiError::bad("A paid payout cannot be deleted."));
    }
    for query in [
        "update bookings set payout_id = null, updated_at = now() where payout_id = $1",
        "delete from payouts where id = $1",
    ] {
        sqlx::query(query).bind(id).execute(&mut *tx).await?;
    }
    tx.commit().await?;
    ok(json!({ "id": id }), "Payout deleted")
}

async fn statement(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let app = &req.app;
    let id = req.param("payout_id");
    let query = "select p.*, u.name as seller_name, u.email as seller_email from payouts p join users u on u.id = p.seller_id where p.id = $1";
    let payout = db::first(&app.db, sqlx::query(query).bind(id)).await?;
    let mut payout = payout.ok_or(NOT_FOUND)?;
    if !user.is_admin() && payout["sellerId"] != *user.id {
        return Err(ApiError::forbidden("You can only view your own payouts."));
    }
    let query = "select id, booking_reference, tour_title, departure_date, contact_name, (pricing->>'totalPrice')::float8 as total, \
           commission_rate, commission_amount, seller_earning from bookings where payout_id = $1 order by departure_date";
    payout["items"] = db::all(&app.db, sqlx::query(query).bind(id)).await?.into();
    ok(payout, "Payout statement")
}
