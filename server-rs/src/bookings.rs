//! `/bookings`, and a tour's own bookings and free places.

use axum::{
    Router,
    http::StatusCode,
    routing::{get, patch, post},
};
use chrono::{DateTime, Duration, Utc};
use serde_json::{Value, json};
use sqlx::{AssertSqlSafe, PgConnection};

use crate::{
    app::{App, AppState},
    auth::{User, Viewer},
    db,
    email::{self, Notice},
    http::{self, Page, Reply, Req, contains, created, ok, text},
    json::{is_truthy, number, str},
    payouts,
    pricing::{self, Order, People, Price, cents},
    promo,
    query::strict_number,
    reply::ApiError,
    storage, suppliers,
};

const TABLE: &str = "bookings";
const STATUSES: [&str; 4] = ["pending", "confirmed", "cancelled", "completed"];
const PAYMENTS: [&str; 4] = ["unpaid", "partial", "paid", "refunded"];
const SELLERS: [&str; 2] = ["admin", "seller"];
const TOUR: &str = "t.id as \"tour.id\", t.title as \"tour.title\", t.code as \"tour.code\", t.cover_image as \"tour.cover_image\", t.price as \"tour.price\", t.location as \"tour.location\"";
const TRAVELLER: &str = "u.id as \"user.id\", u.name as \"user.name\", u.email as \"user.email\", u.phone as \"user.phone\"";
const FROM: &str =
    "from bookings b left join tours t on t.id = b.tour_id left join users u on u.id = b.user_id";
/// Bookings of the tours this seller writes; everything for an admin (`$1` is null).
const OWN: &str =
    "($1::text is null or b.tour_id in (select tour_id from tour_authors where user_id = $1))";
const NOT_FOUND: ApiError = ApiError::NotFound("Booking not found");

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(list).post(add))
        .route("/quote", post(quote))
        .route("/reference/{reference}", get(by_reference))
        .route("/my-bookings", get(mine))
        .route("/stats", get(stats))
        .route("/{booking_id}", get(detail).delete(cancel))
        .route("/{booking_id}/timeline", get(timeline))
        .route("/{booking_id}/invoice", get(invoice))
        .route("/{booking_id}/voucher", get(voucher))
        .route("/{booking_id}/status", patch(set_status))
        .route("/{booking_id}/payment", patch(set_payment))
}

/// Below `/tours`.
pub fn of_tours() -> Router<AppState> {
    Router::new()
        .route("/{tour_id}/availability", get(places_left))
        .route("/{tour_id}/bookings", get(of_tour))
}

fn id(req: &Req) -> &str {
    req.param("booking_id")
}

// Who may see one

async fn may_view(app: &App, booking: &Value, viewer: &Viewer) -> Result<bool, ApiError> {
    if viewer.is_admin
        || [&booking["userId"], &booking["sellerId"]]
            .iter()
            .any(|id| **id == *viewer.id)
    {
        return Ok(true);
    }
    suppliers::writes(app, str(&booking["tourId"]), &viewer.id).await
}

/// The booking with its tour and traveller, for the people it concerns.
async fn open(app: &App, id: &str, user: &User) -> Result<Value, ApiError> {
    let booking = show(app, "b.id", id).await?;
    let viewer = Viewer {
        id: user.id.clone(),
        is_admin: user.is_admin(),
    };
    if may_view(app, &booking, &viewer).await? {
        return Ok(booking);
    }
    Err(ApiError::forbidden(
        "You do not have access to this booking",
    ))
}

async fn show(app: &App, column: &str, value: &str) -> Result<Value, ApiError> {
    let query = format!("select b.*, {TOUR}, {TRAVELLER} {FROM} where {column} = $1");
    let booking = db::first(&app.db, sqlx::query(AssertSqlSafe(query)).bind(value)).await?;
    booking.ok_or(NOT_FOUND)
}

/// Travellers don't see the platform's cut or the seller's notes.
fn for_traveller(mut booking: Value) -> Value {
    if let Some(fields) = booking.as_object_mut() {
        for hidden in [
            "commissionRate",
            "commissionAmount",
            "sellerEarning",
            "notes",
        ] {
            fields.shift_remove(hidden);
        }
    }
    booking
}

/// Sellers may only touch bookings of tours they write.
async fn may_manage(app: &App, tour: &str, user: &User) -> Result<(), ApiError> {
    if user.is_admin() || suppliers::writes(app, tour, &user.id).await? {
        return Ok(());
    }
    Err(ApiError::forbidden(
        "You do not have access to bookings for this tour",
    ))
}

// Making one

async fn published(app: &App, tour: &Value) -> Result<Value, ApiError> {
    let tour = db::find(&app.db, "tours", &text(tour)).await?;
    tour.filter(|tour| tour["tourStatus"] == "Published")
        .ok_or(ApiError::NotFound("Tour not found"))
}

struct Places {
    left: i64,
    reason: Option<&'static str>,
}

/// Places left on a day. A fixed departure also needs every supplier to have said yes.
async fn places(
    conn: &mut PgConnection,
    tour: &Value,
    day: DateTime<Utc>,
) -> Result<Places, ApiError> {
    let start = day.date_naive().and_time(chrono::NaiveTime::MIN).and_utc();
    let query = sqlx::query(
        "select coalesce(sum(coalesce((participants->>'adults')::numeric, 0) + coalesce((participants->>'children')::numeric, 0)), 0)::int8 \
         from bookings where tour_id = $1 and departure_date >= $2 and departure_date < $3 and status in ('pending', 'confirmed')",
    );
    let query = query
        .bind(str(&tour["id"]))
        .bind(start)
        .bind(start.checked_add_signed(Duration::days(1)));
    let booked = db::count(&mut *conn, query).await?;
    let most = tour["maxSize"].as_i64().filter(|most| *most != 0);
    let left = (most.unwrap_or(10) - booked).max(0);
    let reason = if left == 0 {
        Some("sold_out")
    } else if suppliers::is_fixed(tour, day) && !suppliers::is_confirmed(conn, tour, day).await? {
        Some("logistics_pending")
    } else {
        None
    };
    Ok(Places { left, reason })
}

async fn places_left(req: Req) -> Reply {
    let app = &req.app;
    let failed = |message| http::failed(StatusCode::BAD_REQUEST, message);
    let day = req.query.text("date");
    let day = day.ok_or_else(|| failed("Date parameter is required"))?;
    let day = promo::date(day).ok_or_else(|| failed("Invalid date format"))?;
    let tour = published(app, &req.param("tour_id").into()).await?;
    let places = places(&mut *app.db.acquire().await?, &tour, day).await?;
    let mut data =
        json!({ "available": places.reason.is_none(), "remainingCapacity": places.left });
    if let Some(reason) = places.reason {
        data["reason"] = reason.into();
    }
    ok(data, "Tour availability checked successfully")
}

/// The price of an order, and the promo code used for it.
async fn price(
    app: &App,
    order: Order<'_>,
    code: &Value,
) -> Result<(Price, Option<Value>), ApiError> {
    let price = order.price()?;
    if !is_truthy(code) || text(code).trim().is_empty() {
        return Ok((price, None));
    }
    let (promo, amount) = promo::check(app, code, str(&order.tour["id"]), price.total).await?;
    let price = order.with_promo(price, str(&promo["code"]), amount)?;
    Ok((price, Some(promo)))
}

async fn quote(req: Req) -> Reply {
    let (tour, people) = (req.field("tourId"), req.field("participants"));
    if !is_truthy(tour) || !is_truthy(people) {
        return Err(ApiError::bad("tourId and participants are required"));
    }
    let people = People::read(people)?;
    let payment = pricing::payment_type(req.field("paymentType"))?;
    let tour = published(&req.app, tour).await?;
    let order = Order {
        tour: &tour,
        people,
        payment,
        option: str(req.field("pricingOptionId")),
    };
    let (price, _) = price(&req.app, order, req.field("promoCode")).await?;
    ok(price.json(), "Booking quoted")
}

/// `BK-<time>-<random>`: the random part keeps others from guessing one.
fn new_reference() -> String {
    const LETTERS: &[u8; 32] = b"ABCDEFGHJKMNPQRSTUVWXYZ23456789A";
    let mut time = Utc::now().timestamp_millis().unsigned_abs();
    let mut digits = Vec::new();
    while time > 0 {
        let digit = u32::try_from(time % 36).unwrap_or(0);
        digits.extend(char::from_digit(digit, 36));
        time /= 36;
    }
    let time: String = digits.iter().rev().map(char::to_ascii_uppercase).collect();
    let random = storage::random::<10>();
    let random: String = random
        .iter()
        .map(|byte| char::from(LETTERS[usize::from(byte % 31)]))
        .collect();
    format!("BK-{time}-{random}")
}

async fn add(viewer: Option<Viewer>, req: Req) -> Reply {
    let app = &req.app;
    let field = |name| req.field(name);
    if ["tourId", "departureDate", "participants", "contactInfo"]
        .iter()
        .any(|name| !is_truthy(field(name)))
    {
        return Err(ApiError::bad("Missing required booking information"));
    }
    let contact = field("contactInfo");
    if ["fullName", "email", "phone"]
        .iter()
        .any(|name| !is_truthy(&contact[*name]))
    {
        return Err(ApiError::bad("Contact name, email and phone are required"));
    }
    let people = People::read(field("participants"))?;
    let payment = pricing::payment_type(field("paymentType"))?;
    let day = promo::date(str(field("departureDate")));
    let day = day.ok_or_else(|| ApiError::bad("Departure date is not a valid date"))?;
    // Somewhere it is still yesterday.
    if day < Utc::now() - Duration::hours(36) {
        return Err(ApiError::bad("Departure date is in the past"));
    }
    let tour = published(app, field("tourId")).await?;
    let tour_id = str(&tour["id"]);
    let order = Order {
        tour: &tour,
        people,
        payment,
        option: str(field("pricingOptionId")),
    };
    let (price, promo) = price(app, order, field("promoCode")).await?;
    let guest = viewer.is_none().then(|| {
        let mut guest = json!({ "fullName": contact["fullName"], "email": contact["email"], "phone": contact["phone"] });
        if let Some(country) = contact.get("country") {
            guest["country"] = country.clone();
        }
        guest
    });
    let or_null = |name: &'static str| match field(name) {
        Value::Null => Value::Null,
        value => text(value).into(),
    };
    let mut fields = json!({
        "tourId": tour_id, "tourTitle": tour["title"], "tourCode": tour["code"], "userId": viewer.as_ref().map(|viewer| &viewer.id),
        "isGuestBooking": viewer.is_none(), "guestInfo": guest, "departureDate": http::iso(&day), "participants": people.json(), "travelers": [],
        "pricingOptionId": or_null("pricingOptionId"), "pricing": price.json(), "paymentType": payment, "contactName": text(&contact["fullName"]),
        "contactEmail": text(&contact["email"]), "contactPhone": text(&contact["phone"]), "specialRequests": or_null("specialRequests"),
        "bookingReference": new_reference(), "promoCode": promo.as_ref().map(|promo| &promo["code"]),
    });
    let share = payouts::share(app, tour_id, price.total).await?;
    if let (Some(fields), Value::Object(share)) = (fields.as_object_mut(), share) {
        fields.extend(share);
    }

    // One at a time per tour and day, so two people can't get the last place.
    let mut tx = app.db.begin().await?;
    sqlx::query("select pg_advisory_xact_lock(hashtext($1))")
        .bind(format!("booking:{tour_id}:{}", day.date_naive()))
        .execute(&mut *tx)
        .await?;
    let places = places(&mut tx, &tour, day).await?;
    if places.reason == Some("logistics_pending") {
        return Err(ApiError::bad(
            "This departure date is not yet bookable — the hotel/guide/transport/restaurant providers for this itinerary haven't all confirmed availability yet.",
        ));
    }
    if number(people.seats()).as_i64() > Some(places.left) {
        return Err(ApiError::bad(format!(
            "Insufficient capacity. Only {} spots remaining.",
            places.left
        )));
    }
    if let Some(promo) = &promo
        && !promo::redeem(&mut tx, str(&promo["id"])).await?
    {
        return Err(ApiError::bad(
            "This promo code has just reached its usage limit.",
        ));
    }
    let booking = db::insert(&mut *tx, TABLE, &fields).await?;
    tx.commit().await?;

    // The booking stands even when a supplier can't be asked now.
    if let Err(error) = suppliers::follow_booking(app, &tour, &booking).await {
        tracing::error!(?error, booking = %booking["id"], "suppliers not asked for a booking");
    }
    email::later(app, Notice::BookingCreated, str(&booking["id"]));
    created(for_traveller(booking), "Booking created successfully")
}

// Reading them

async fn list(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let page = req.page();
    let sort = req.sort(&["createdAt", "departureDate", "totalAmount"])?;
    let (sort, up) = sort.unwrap_or(("createdAt", false));
    let column = match sort {
        "departureDate" => "b.departure_date",
        "totalAmount" => "(b.pricing->>'totalPrice')::numeric",
        _ => "b.created_at",
    };
    let direction = if up { "asc" } else { "desc" };
    let one_of =
        |name, known: [&str; 4]| req.query.text(name).filter(|value| known.contains(value));
    let q = req.query.text("q").map(str::trim).filter(|q| !q.is_empty());
    let q = q.map(contains);
    let wanted = format!(
        "{OWN} and ($2::text is null or b.status::text = $2) and ($3::text is null or b.payment_status::text = $3) and ($4::text is null or b.tour_id = $4) \
         and ($5::text is null or b.booking_reference ilike $5 or b.contact_name ilike $5 or b.contact_email ilike $5 or b.tour_title ilike $5)"
    );
    let bound = |sql: String| {
        sqlx::query(AssertSqlSafe(sql))
            .bind((!user.is_admin()).then(|| user.id.clone()))
            .bind(one_of("status", STATUSES).map(str::to_owned))
            .bind(one_of("paymentStatus", PAYMENTS).map(str::to_owned))
            .bind(req.query.text("tourId").map(str::to_owned))
            .bind(q.clone())
    };
    let rows = format!(
        "select b.*, {TOUR}, {TRAVELLER}, {TRIP_OVER} as payout_due, (select name from users where id = b.seller_id) as seller_name, \
           (select status from payouts where id = b.payout_id) as payout_status \
         {FROM} where {wanted} order by {column} {direction} limit $6 offset $7",
        TRIP_OVER = payouts::TRIP_OVER
    );
    let total = format!("select count(*) from bookings b where {wanted}");
    let (rows, total) = tokio::try_join!(
        db::all(
            &req.app.db,
            bound(rows).bind(page.limit).bind(page.offset())
        ),
        db::count(&req.app.db, bound(total)),
    )?;
    page.reply(&rows, total, "Bookings retrieved successfully")
}

fn page(req: &Req) -> Page {
    let number = |name, usual: i64| {
        let sent = req.query.text(name).and_then(strict_number);
        let sent = sent.and_then(|sent| number(sent.floor()).as_i64());
        sent.filter(|sent| *sent != 0).unwrap_or(usual).max(1)
    };
    Page {
        page: number("page", 1),
        limit: number("limit", 10).min(100),
    }
}

async fn mine(user: User, req: Req) -> Reply {
    let page = page(&req);
    let status = req.query.text("status");
    let status = status.filter(|status| STATUSES.contains(status));
    let wanted = "b.user_id = $1 and ($2::text is null or b.status::text = $2)";
    let rows = format!(
        "select b.*, {TOUR}, null as \"user\" {FROM} where {wanted} order by b.created_at desc limit $3 offset $4"
    );
    let total = format!("select count(*) from bookings b where {wanted}");
    let bound = |sql: String| {
        sqlx::query(AssertSqlSafe(sql))
            .bind(user.id.clone())
            .bind(status.map(str::to_owned))
    };
    let (rows, total) = tokio::try_join!(
        db::all(
            &req.app.db,
            bound(rows).bind(page.limit).bind(page.offset())
        ),
        db::count(&req.app.db, bound(total)),
    )?;
    let rows: Vec<Value> = rows.into_iter().map(for_traveller).collect();
    page.reply(&rows, total, "User bookings retrieved successfully")
}

async fn of_tour(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let app = &req.app;
    let tour = req.param("tour_id");
    may_manage(app, tour, &user).await?;
    let page = page(&req);
    let rows = format!(
        "select b.*, null as tour, {TRAVELLER} from bookings b left join users u on u.id = b.user_id \
         where b.tour_id = $1 order by b.created_at desc limit $2 offset $3"
    );
    let rows = sqlx::query(AssertSqlSafe(rows))
        .bind(tour)
        .bind(page.limit)
        .bind(page.offset());
    let total = sqlx::query("select count(*) from bookings where tour_id = $1").bind(tour);
    let (rows, total) = tokio::try_join!(db::all(&app.db, rows), db::count(&app.db, total))?;
    page.reply(&rows, total, "Tour bookings retrieved successfully")
}

async fn detail(user: User, req: Req) -> Reply {
    let booking = open(&req.app, id(&req), &user).await?;
    let own = booking["userId"] == *user.id && !user.is_admin();
    let booking = if own { for_traveller(booking) } else { booking };
    ok(booking, "Booking retrieved successfully")
}

/// For guests: the reference together with the email address it was booked with.
async fn by_reference(viewer: Option<Viewer>, req: Req) -> Reply {
    let app = &req.app;
    let booking = show(app, "b.booking_reference", req.param("reference")).await?;
    let normal = |email: &str| email.trim().to_lowercase();
    let email = normal(req.query.text("email").unwrap_or_default());
    let known = !email.is_empty() && email == normal(str(&booking["contactEmail"]));
    let allowed = known
        || match &viewer {
            Some(viewer) => may_view(app, &booking, viewer).await?,
            None => false,
        };
    if !allowed {
        return Err(NOT_FOUND);
    }
    ok(for_traveller(booking), "Booking retrieved successfully")
}

async fn timeline(user: User, req: Req) -> Reply {
    ok(
        suppliers::timeline(&req.app, id(&req), &user).await?,
        "Booking timeline retrieved successfully",
    )
}

async fn stats(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let query = format!(
        "select b.status::text as status, count(*) as count, coalesce(sum((b.pricing->>'totalPrice')::numeric), 0)::float8 as total_revenue, \
           coalesce(sum(b.paid_amount), 0)::float8 as paid_revenue from bookings b where {OWN} group by b.status"
    );
    let query = sqlx::query(AssertSqlSafe(query)).bind((!user.is_admin()).then_some(&user.id));
    let rows = db::all(&req.app.db, query).await?;
    let rows: Vec<Value> = rows
        .iter()
        .map(|row| json!({ "_id": row["status"], "count": row["count"], "totalRevenue": row["totalRevenue"], "paidRevenue": row["paidRevenue"] }))
        .collect();
    ok(rows, "Booking statistics retrieved successfully")
}

async fn voucher(user: User, req: Req) -> Reply {
    let b = open(&req.app, id(&req), &user).await?;
    let customer = if b["user"].is_null() {
        &b["guestInfo"]
    } else {
        &b["user"]
    };
    let data = json!({
        "bookingReference": b["bookingReference"], "tour": b["tour"], "customer": customer, "departureDate": b["departureDate"],
        "participants": b["participants"], "travelers": b["travelers"], "pricing": b["pricing"], "status": b["status"],
        "contactInfo": { "name": b["contactName"], "email": b["contactEmail"], "phone": b["contactPhone"] },
    });
    ok(data, "Voucher data retrieved successfully")
}

// Changing them

async fn set_status(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let status = req.field("status");
    if !is_truthy(status) {
        return Err(ApiError::bad("Status is required"));
    }
    let known = STATUSES.iter().find(|known| *status == **known);
    let status = known
        .ok_or_else(|| ApiError::bad(format!("Status must be one of: {}", STATUSES.join(", "))))?;
    let booking = db::find(&req.app.db, TABLE, id(&req)).await?;
    let booking = booking.ok_or(NOT_FOUND)?;
    may_manage(&req.app, str(&booking["tourId"]), &user).await?;
    ok(
        change_status(&req.app, &booking, status, req.field("notes")).await?,
        "Booking status updated successfully",
    )
}

async fn change_status(
    app: &AppState,
    old: &Value,
    status: &str,
    notes: &Value,
) -> Result<Value, ApiError> {
    if old["status"] == "cancelled" && status != "cancelled" {
        return Err(ApiError::conflict(
            "A cancelled booking cannot be reopened. Please make a new booking.",
        ));
    }
    let mut fields = json!({ "status": status });
    match status {
        "confirmed" => fields["confirmedAt"] = http::now().into(),
        "cancelled" => fields["cancelledAt"] = http::now().into(),
        _ => {}
    }
    if is_truthy(notes) {
        let field = if status == "cancelled" {
            "cancellationReason"
        } else {
            "notes"
        };
        fields[field] = text(notes).into();
    }
    // The old status comes from the database's own list, so it is safe in the SQL.
    let unchanged = format!("bookings.status = '{}'", str(&old["status"]));
    let id = str(&old["id"]);
    let changed = db::update_if(&app.db, TABLE, id, &fields, &unchanged).await?;
    let booking = changed.ok_or_else(|| {
        ApiError::conflict("This booking was just changed. Reload it and try again.")
    })?;
    payouts::forget_booking(app, id).await?;
    let is_new = old["status"] != status;
    match status {
        "confirmed" if is_new => email::later(app, Notice::BookingConfirmed, id),
        "cancelled" => {
            if is_new {
                email::later(app, Notice::BookingCancelled, id);
                if let Some(code) = booking["promoCode"].as_str()
                    && let Err(error) = promo::release(app, code).await
                {
                    tracing::error!(?error, code, "promo use not given back");
                }
            }
            if let Err(error) = suppliers::forget_booking(app, id).await {
                tracing::error!(?error, id, "suppliers not told about a cancelled booking");
            }
        }
        _ => {}
    }
    let mut booking = show(app, "b.id", id).await?;
    booking["user"] = Value::Null;
    Ok(booking)
}

/// Only an admin: TourBnT collects the money, and a paid booking is paid out to its seller.
async fn set_payment(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let app = &req.app;
    let status = req.field("paymentStatus");
    if !is_truthy(status) {
        return Err(ApiError::bad("Payment status is required"));
    }
    if !PAYMENTS.iter().any(|known| *status == **known) {
        let known = PAYMENTS.join(", ");
        return Err(ApiError::bad(format!(
            "Payment status must be one of: {known}"
        )));
    }
    let old = db::find(&app.db, TABLE, id(&req)).await?;
    let old = old.ok_or(NOT_FOUND)?;
    let mut fields = json!({ "paymentStatus": status });
    let paid = req.field("paidAmount");
    if !paid.is_null() && *paid != "" {
        let paid = http::number(paid).filter(|paid| paid.is_finite() && *paid >= 0.0);
        let paid =
            paid.ok_or_else(|| ApiError::bad("Paid amount must be a number of 0 or more"))?;
        fields["paidAmount"] = number(paid);
    }
    if is_truthy(req.field("transactionId")) {
        fields["transactionId"] = text(req.field("transactionId")).into();
    }
    db::update(&app.db, TABLE, id(&req), &fields)
        .await?
        .ok_or(NOT_FOUND)?;
    payouts::forget_booking(app, id(&req)).await?;
    let booking = db::find(&app.db, TABLE, id(&req)).await?;
    let booking = booking.ok_or(NOT_FOUND)?;
    if old["paymentStatus"] != *status && (*status == "paid" || *status == "partial") {
        email::later(app, Notice::PaymentReceived, id(&req));
    }
    ok(booking, "Payment status updated successfully")
}

async fn cancel(user: User, req: Req) -> Reply {
    let booking = open(&req.app, id(&req), &user).await?;
    if booking["status"] == "cancelled" {
        return Err(ApiError::bad("Booking is already cancelled"));
    }
    let start = promo::date(str(&booking["departureDate"]));
    if start.is_some_and(|start| start - Utc::now() < Duration::hours(48)) {
        return Err(ApiError::bad(
            "Cancellation not allowed within 48 hours of departure",
        ));
    }
    let booking = change_status(&req.app, &booking, "cancelled", req.field("reason")).await?;
    ok(for_traveller(booking), "Booking cancelled successfully")
}

// The invoice

async fn invoice(user: User, req: Req) -> Reply {
    let app = &req.app;
    let b = open(app, id(&req), &user).await?;
    let tour_id = str(&b["tourId"]);
    let tour = db::find(&app.db, "tours", tour_id).await?;
    let seller = match b["sellerId"].as_str() {
        Some(seller) => Some(seller.to_owned()),
        None => payouts::seller_of(app, tour_id).await?,
    };
    let seller = match seller {
        Some(seller) => db::find(&app.db, "users", &seller).await?,
        None => None,
    };
    ok(
        write_invoice(&b, &tour.unwrap_or_default(), seller.as_ref()),
        "Invoice retrieved successfully",
    )
}

fn write_invoice(b: &Value, tour: &Value, seller: Option<&Value>) -> Value {
    let pricing = &b["pricing"];
    let amount = |value: &Value| value.as_f64().unwrap_or(0.0);
    let money = |value: f64| number(cents(value));
    let total = cents(amount(&pricing["totalPrice"]));
    let promo = cents(amount(&pricing["promo"]["amount"]));
    let before = total + promo;
    // Prices are stored after the promo; the lines show them before it.
    let undo = if total > 0.0 { before / total } else { 1.0 };
    let count = |name: &str| amount(&b["participants"][name]);
    let (adults, children, infants) = (count("adults"), count("children"), count("infants"));
    let title = tour["title"].as_str().unwrap_or(str(&b["tourTitle"]));
    let line = |what: String, count: f64, each: f64, sum: f64| json!({ "description": what, "quantity": number(count), "unitPrice": money(each), "amount": money(sum) });
    let mut lines = Vec::new();
    if tour["pricePerPerson"] == false {
        let people = adults + children + infants;
        let s = if people == 1.0 { "" } else { "s" };
        let what = format!("{title} (group price, {people} traveller{s})");
        lines.push(line(what, 1.0, before, before));
    } else {
        for (who, count, price) in [
            ("adult", adults, "adultPrice"),
            ("child", children, "childPrice"),
        ] {
            if count > 0.0 {
                let sum = cents(amount(&pricing[price]) * undo);
                lines.push(line(format!("{title}, {who}"), count, sum / count, sum));
            }
        }
        if infants > 0.0 {
            lines.push(line(
                format!("{title}, infant (travels free)"),
                infants,
                0.0,
                0.0,
            ));
        }
        // Rounding must not make the lines add up to something else.
        let drift = cents(
            before
                - lines
                    .iter()
                    .map(|line| amount(&line["amount"]))
                    .sum::<f64>(),
        );
        if let Some(first) = lines.first_mut() {
            first["amount"] = money(amount(&first["amount"]) + drift);
        }
    }
    let seller = seller.map(|seller| {
        let info = &seller["sellerInfo"];
        let name = if is_truthy(&info["companyName"]) {
            &info["companyName"]
        } else {
            &seller["name"]
        };
        let address = &info["businessAddress"];
        let address = ["address", "city", "state", "postalCode", "country"]
            .iter()
            .map(|part| text(&address[*part]))
            .filter(|part| !part.is_empty())
            .collect::<Vec<_>>()
            .join(", ");
        json!({
            "name": name, "email": seller["email"], "phone": seller["phone"], "taxId": http::or_null(&info["taxId"]),
            "registrationNumber": http::or_null(&info["companyRegistrationNumber"]), "address": http::or_null(&address.into()),
        })
    });
    let reference = str(&b["bookingReference"]);
    let paid = cents(amount(&b["paidAmount"]));
    let closed = b["status"] == "cancelled" || b["paymentStatus"] == "refunded";
    let due = if closed { 0.0 } else { (total - paid).max(0.0) };
    let currency = pricing["currency"]
        .as_str()
        .filter(|currency| !currency.is_empty());
    let promo = (!pricing["promo"].is_null())
        .then(|| json!({ "code": pricing["promo"]["code"], "amount": number(promo) }));
    json!({
        "invoiceNumber": format!("INV-{}", reference.strip_prefix("BK-").unwrap_or(reference)), "issuedAt": b["bookingDate"],
        "bookingId": b["id"], "bookingReference": reference, "status": b["status"], "paymentStatus": b["paymentStatus"],
        "paymentType": b["paymentType"], "paymentMethod": b["paymentMethod"], "transactionId": b["transactionId"],
        "paidAt": b["paymentDetails"]["paidAt"], "cancelledAt": b["cancelledAt"], "currency": currency.unwrap_or("USD"),
        "tour": { "title": title, "code": tour["code"].as_str().map_or_else(|| b["tourCode"].clone(), Value::from) },
        "departureDate": b["departureDate"], "participants": { "adults": number(adults), "children": number(children), "infants": number(infants) },
        "billTo": { "name": b["contactName"], "email": b["contactEmail"], "phone": b["contactPhone"], "country": b["guestInfo"]["country"] },
        "seller": seller, "lines": lines, "subtotal": money(before), "promo": promo, "total": number(total), "amountPaid": number(paid),
        "balanceDue": money(due), "depositPercentage": pricing["depositPercentage"],
        "amountDueNow": money(amount(&pricing["amountDueNow"])), "amountDueLater": money(amount(&pricing["amountDueLater"])),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn invoice_lines_add_up_to_the_subtotal() {
        let booking = json!({
            "bookingReference": "BK-A-B", "participants": { "adults": 3, "children": 0, "infants": 1 }, "paidAmount": 40,
            "pricing": { "adultPrice": 90, "childPrice": 0, "totalPrice": 90, "promo": { "code": "TEN", "amount": 10 } },
        });
        let invoice = write_invoice(&booking, &json!({ "title": "Trek" }), None);
        assert_eq!(invoice["invoiceNumber"], "INV-A-B");
        assert_eq!(
            (&invoice["subtotal"], &invoice["balanceDue"]),
            (&json!(100), &json!(50))
        );
        assert_eq!(invoice["lines"][0]["amount"], 100);
        assert_eq!(invoice["lines"][0]["unitPrice"], 33.33);
    }

    #[test]
    fn references_are_hard_to_guess() {
        let (one, two) = (new_reference(), new_reference());
        assert_ne!(one, two);
        assert_eq!(one.rsplit('-').next().map(str::len), Some(10));
    }
}
