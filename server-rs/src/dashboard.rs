//! `GET /dashboard/summary`: the numbers on the first dashboard page, for admins, sellers and businesses.

use axum::{Router, routing::get};
use serde_json::{Value, json};
use sqlx::AssertSqlSafe;

use crate::{
    app::{App, AppState},
    auth::User,
    db,
    http::{Reply, Req, ok},
    json::str,
    payouts::PAYABLE,
    reply::ApiError,
};

const BOOKINGS: &str = "count(*) as total, count(*) filter (where status = 'pending') as pending, count(*) filter (where status = 'confirmed') as confirmed, \
    count(*) filter (where status in ('pending', 'confirmed') and departure_date >= now() and departure_date < now() + interval '30 days') as upcoming, \
    coalesce(sum((pricing->>'totalPrice')::float8) filter (where status <> 'cancelled'), 0) as revenue, coalesce(sum(paid_amount), 0)::float8 as collected";
const RECENT: &str = "select id, booking_reference as reference, tour_title, contact_name, status, payment_status, departure_date, \
    (pricing->>'totalPrice')::float8 as total from bookings";
const MY_TOURS: &str = "(select tour_id from tour_authors where user_id = $1)";
/// People who asked to become a seller and have no answer yet.
const APPLIED: &str = "seller_info is not null and (seller_info->>'isApproved')::boolean is not true and seller_info->>'rejectionReason' is null";

pub fn routes() -> Router<AppState> {
    Router::new().route("/summary", get(summary))
}

async fn summary(user: User, req: Req) -> Reply {
    let app = &req.app;
    let data = if user.is_admin() {
        of_admin(app).await?
    } else if user.role == "seller" {
        let (mut seller, partners) =
            tokio::try_join!(of_seller(app, &user.id), businesses(app, &user.id))?;
        seller["partners"] = partners.into();
        seller
    } else {
        json!({ "kind": "partner", "partners": businesses(app, &user.id).await? })
    };
    ok(data, "Dashboard summary retrieved successfully")
}

async fn of_admin(app: &App) -> Result<Value, ApiError> {
    let counts = format!(
        "select (select jsonb_build_object('total', count(*), 'sellers', count(*) filter (where role = 'seller'), 'customers', count(*) filter (where role = 'user'), \
             'partners', count(*) filter (where role in ('guide', 'hotel', 'guesthouse', 'restaurant', 'transport', 'advertiser'))) from users) as users, \
           (select jsonb_build_object('total', count(*), 'published', count(*) filter (where tour_status = 'Published'), \
             'draft', count(*) filter (where tour_status = 'Draft')) from tours) as tours, \
           (select count(*) from reviews where status = 'pending') as pending_reviews, \
           (select jsonb_build_object('pending', count(*) filter (where approval_status = 'pending'), \
             'active', count(*) filter (where campaign_status = 'active' and approval_status = 'approved')) from advertisements) as ads, \
           (select jsonb_build_object('open', count(*) filter (where status in ('pending', 'held', 'countered')), \
             'problems', count(*) filter (where status in ('declined', 'expired'))) from itinerary_partner_requests) as supplier_requests, \
           (select count(distinct b.seller_id) from bookings b where {PAYABLE}) as payouts_due, \
           (select count(*) from subscribers) as subscribers"
    );
    let applied = format!(
        "select (select count(*) from users where {APPLIED}) as sellers, (select count(*) from business_partners where approval_status = 'pending') as partners"
    );
    let latest = format!(
        "select * from (select id, name, type::text as type, submitted_at from business_partners where approval_status = 'pending' \
           union all select id, coalesce(seller_info->>'companyName', name), 'seller', coalesce((seller_info->>'appliedAt')::timestamptz, created_at) from users where {APPLIED}) a \
         order by submitted_at desc limit 5"
    );
    let bookings = format!("select {BOOKINGS} from bookings");
    let recent = format!("{RECENT} order by created_at desc limit 5");
    let (mut data, mut applied, bookings, recent, latest) = tokio::try_join!(
        db::one(&app.db, sqlx::query(AssertSqlSafe(counts))),
        db::one(&app.db, sqlx::query(AssertSqlSafe(applied))),
        db::one(&app.db, sqlx::query(AssertSqlSafe(bookings))),
        db::all(&app.db, sqlx::query(AssertSqlSafe(recent))),
        db::all(&app.db, sqlx::query(AssertSqlSafe(latest))),
    )?;
    let waiting = |kind: &str| applied[kind].as_i64().unwrap_or(0);
    applied["total"] = (waiting("sellers") + waiting("partners")).into();
    data["kind"] = "admin".into();
    data["pendingApplications"] = applied;
    data["bookings"] = bookings;
    data["recentBookings"] = recent.into();
    data["latestApplications"] = latest.into();
    Ok(data)
}

async fn of_seller(app: &App, user: &str) -> Result<Value, ApiError> {
    let counts = format!(
        "select 'seller' as kind, (select jsonb_build_object('total', count(*), 'published', count(*) filter (where tour_status = 'Published'), \
             'draft', count(*) filter (where tour_status = 'Draft'), 'archived', count(*) filter (where tour_status = 'Archived'), \
             'views', coalesce(sum(views), 0)) from tours where id in {MY_TOURS}) as tours, \
           (select jsonb_build_object('pending', count(*) filter (where status = 'pending'), 'approved', count(*) filter (where status = 'approved'), \
             'average', floor(coalesce(avg(rating) filter (where status = 'approved'), 0)::float8 * 10 + 0.5) / 10) from reviews where tour_id in {MY_TOURS}) as reviews, \
           (select count(*) from conversations where type = 'enquiry' and status = 'open' and tour_id in {MY_TOURS}) as open_enquiries"
    );
    let bookings = format!("select {BOOKINGS} from bookings where tour_id in {MY_TOURS}");
    let upcoming = format!(
        "select b.tour_id, t.title, b.departure_date::date as departure, count(*) as bookings, \
           sum((b.participants->>'adults')::int + (b.participants->>'children')::int + (b.participants->>'infants')::int)::int as pax \
         from bookings b join tours t on t.id = b.tour_id \
         where b.tour_id in {MY_TOURS} and b.status in ('pending', 'confirmed') and b.departure_date >= now() \
         group by b.tour_id, t.title, b.departure_date::date order by b.departure_date::date limit 5"
    );
    let recent = format!("{RECENT} where tour_id in {MY_TOURS} order by created_at desc limit 5");
    let (mut data, bookings, upcoming, recent) = tokio::try_join!(
        db::one(&app.db, sqlx::query(AssertSqlSafe(counts)).bind(user)),
        db::one(&app.db, sqlx::query(AssertSqlSafe(bookings)).bind(user)),
        db::all(&app.db, sqlx::query(AssertSqlSafe(upcoming)).bind(user)),
        db::all(&app.db, sqlx::query(AssertSqlSafe(recent)).bind(user)),
    )?;
    data["bookings"] = bookings;
    data["upcomingDepartures"] = upcoming.into();
    data["recentBookings"] = recent.into();
    Ok(data)
}

/// Each business this person owns, with its open work.
async fn businesses(app: &App, user: &str) -> Result<Vec<Value>, ApiError> {
    let listings = sqlx::query(
        "select p.id, p.name, p.type, p.approval_status, p.rejection_reason, p.is_active, p.average_rating, p.approved_review_count as review_count, \
           p.views, p.logo, \
           (select jsonb_build_object('pending', count(*) filter (where status = 'pending'), 'held', count(*) filter (where status = 'held'), \
             'countered', count(*) filter (where status = 'countered'), 'confirmed', count(*) filter (where status = 'confirmed'), \
             'declined', count(*) filter (where status = 'declined'), 'expired', count(*) filter (where status = 'expired'), \
             'upcomingConfirmed', count(*) filter (where status = 'confirmed' and service_date >= current_date and service_date < current_date + 30)) \
             from itinerary_partner_requests r where r.business_partner_id = p.id) as requests, \
           (select jsonb_build_object('totalUnits', coalesce(sum(total_units), 0), 'types', count(*), \
             'unitLabel', coalesce((select unit_label from business_partner_capacity c where c.business_partner_id = p.id), 'unit')) \
             from business_partner_unit_types u where u.business_partner_id = p.id and u.is_active) as inventory, \
           (select count(*) from business_reviews b where b.business_partner_id = p.id and b.status = 'pending') as pending_reviews, \
           (select jsonb_build_object('total', count(*), 'active', count(*) filter (where campaign_status = 'active' and approval_status = 'approved'), \
             'pending', count(*) filter (where approval_status = 'pending'), 'impressions', coalesce(sum(impression_count), 0), \
             'clicks', coalesce(sum(click_count), 0), \
             'ctr', coalesce(floor(sum(click_count)::float8 / nullif(sum(impression_count), 0) * 1000 + 0.5) / 10, 0)) \
             from advertisements a where a.business_partner_id = p.id) as ads \
         from business_partners p where p.owner_id = $1 order by p.created_at",
    );
    let next = sqlx::query(
        "select r.* from business_partners p cross join lateral ( \
           select r.business_partner_id as partner_id, r.id, t.title as tour_title, r.role, r.service_date, r.service_time, r.units_requested, r.status, \
             r.respond_by_at, r.hold_expires_at from itinerary_partner_requests r join tours t on t.id = r.tour_id \
           where r.business_partner_id = p.id and r.status in ('pending', 'held', 'countered') order by r.service_date limit 5) r \
         where p.owner_id = $1 order by r.service_date",
    );
    let (mut listings, mut next) = tokio::try_join!(
        db::all(&app.db, listings.bind(user)),
        db::all(&app.db, next.bind(user)),
    )?;
    for listing in &mut listings {
        let id = str(&listing["id"]).to_owned();
        let mut mine: Vec<Value> = next
            .extract_if(.., |request| request["partnerId"] == *id)
            .collect();
        for request in mine.iter_mut().filter_map(Value::as_object_mut) {
            request.shift_remove("partnerId");
        }
        listing["nextRequests"] = mine.into();
    }
    Ok(listings)
}
