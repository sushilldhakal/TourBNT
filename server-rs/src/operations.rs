//! `/operations`: what needs a seller's or admin's attention, and changing the suppliers of one day.

use std::collections::HashMap;

use axum::{
    Router,
    routing::{get, post},
};
use chrono::Utc;
use serde_json::{Map, Value, json};
use sqlx::AssertSqlSafe;

use crate::{
    app::{App, AppState},
    auth::User,
    db,
    http::{Page, Reply, Req, contains, ok},
    json::{is_truthy, str},
    query::strict_number,
    reply::{self, ApiError},
    suppliers, timeline, tour_edit,
};

const SELLERS: [&str; 2] = ["admin", "seller"];
const STATUSES: [&str; 6] = [
    "pending",
    "held",
    "confirmed",
    "countered",
    "declined",
    "expired",
];
const ROLES: [&str; 5] = ["transport", "accommodation", "guide", "meals", "other"];
/// Parts of a day that can be changed here.
const MANAGED: [&str; 4] = ["accommodation", "meals", "transport", "guide"];
const TYPES: [&str; 5] = ["hotel", "guesthouse", "restaurant", "guide", "transport"];

const REQUESTS: &str = "from itinerary_partner_requests r join tours t on t.id = r.tour_id \
    join business_partners p on p.id = r.business_partner_id left join business_partner_unit_types u on u.id = r.unit_type_id";
const FOUND: &str = "($1::text is null or r.status::text = $1) and ($2::text is null or r.role::text = $2) \
    and ($3::text is null or t.title ilike $3 or t.code ilike $3 or p.name ilike $3)";

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/attention", get(attention))
        .route("/epg", get(timeline::show))
        .route("/supplier-options", get(options))
        .route("/tours/{tour_id}/days/{day_key}", get(day).patch(edit_day))
        .route("/requests/{request_id}/reassign", post(reassign))
        .route("/summary", get(summary))
        .route("/requests", get(requests))
        .route("/trips", get(trips))
        .route("/suppliers", get(list_suppliers))
}

fn page(req: &Req) -> Page {
    let number = |name, otherwise| {
        let number = req.query.text(name).and_then(strict_number);
        #[expect(clippy::cast_possible_truncation, reason = "an odd page saturates")]
        number
            .map(|n| n as i64)
            .filter(|n| *n != 0)
            .unwrap_or(otherwise)
    };
    Page {
        page: number("page", 1).max(1),
        limit: number("limit", 10).clamp(1, 100),
    }
}

fn trimmed<'a>(req: &'a Req, name: &str) -> Option<&'a str> {
    let text = req.query.text(name).map(str::trim);
    text.filter(|text| !text.is_empty())
}

fn one_of<'a>(req: &'a Req, name: &str, known: &[&str]) -> Option<&'a str> {
    trimmed(req, name).filter(|value| known.contains(value))
}

/// `{ status: count }` from rows with a `name` and a `value`.
fn tally(rows: Vec<Value>) -> Value {
    let pairs = rows
        .into_iter()
        .map(|mut row| (str(&row["name"]).to_owned(), row["value"].take()));
    Value::Object(pairs.collect())
}

fn list(page: Page, items: Vec<Value>, total: i64, more: Value) -> Reply {
    let mut body = json!({ "success": true, "items": items, "pagination": page.meta(total) });
    if let (Some(body), Value::Object(more)) = (body.as_object_mut(), more) {
        body.extend(more);
    }
    Ok(reply::value(axum::http::StatusCode::OK, &body))
}

async fn summary(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let query = sqlx::query(
        "select (select count(distinct tour_id) from bookings where status in ('pending', 'confirmed') and departure_date >= now()) as active_trips, \
           (select jsonb_build_object('hotels', count(*) filter (where type in ('hotel', 'guesthouse')), 'restaurants', count(*) filter (where type = 'restaurant'), \
             'guides', count(*) filter (where type = 'guide'), \
             'vehicles', (select coalesce(sum(u.total_units), 0) from business_partner_unit_types u join business_partners v on v.id = u.business_partner_id \
               where v.type = 'transport' and v.approval_status = 'approved' and v.is_active and u.is_active)) \
             from business_partners where approval_status = 'approved' and is_active) as partner_counts, \
           (select jsonb_build_object('missingConfirmations', count(*) filter (where status in ('pending', 'held', 'countered')), \
             'hotelUnavailable', count(*) filter (where role = 'accommodation' and status in ('declined', 'expired')), \
             'transportMissing', count(*) filter (where role = 'transport' and status in ('declined', 'expired')), \
             'guidesCancelled', count(*) filter (where role = 'guide' and status = 'declined'), \
             'bookingsConfirmed', (select count(*) from bookings where status = 'confirmed')) from itinerary_partner_requests) as alerts",
    );
    ok(
        db::one(&req.app.db, query).await?,
        "Operations summary retrieved successfully",
    )
}

async fn requests(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let (app, page) = (&req.app, page(&req));
    let (status, role) = (
        one_of(&req, "status", &STATUSES),
        one_of(&req, "role", &ROLES),
    );
    let q = trimmed(&req, "q").map(contains);
    let rows = format!(
        "select r.id, r.tour_id, t.title as tour_title, t.code as tour_code, p.id as partner_id, p.name as partner_name, p.type as partner_type, \
           r.role, r.service_date, r.service_time, r.headcount, r.units_requested, u.name as unit_type, r.status, r.capacity_confirmed, \
           r.response_notes, r.counter_units, r.counter_date, r.counter_notes, r.hold_expires_at, r.respond_by_at, r.updated_at \
         {REQUESTS} where {FOUND} order by r.service_date, r.created_at desc limit $4 offset $5"
    );
    let total = format!("select count(*) {REQUESTS} where {FOUND}");
    let rows = sqlx::query(AssertSqlSafe(rows))
        .bind(status)
        .bind(role)
        .bind(&q)
        .bind(page.limit)
        .bind(page.offset());
    let total = sqlx::query(AssertSqlSafe(total))
        .bind(status)
        .bind(role)
        .bind(&q);
    let counts =
        "select status as name, count(*) as value from itinerary_partner_requests group by status";
    let (rows, total, counts) = tokio::try_join!(
        db::all(&app.db, rows),
        db::count(&app.db, total),
        db::all(&app.db, sqlx::query(counts)),
    )?;
    list(page, rows, total, json!({ "counts": tally(counts) }))
}

async fn trips(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let (app, page) = (&req.app, page(&req));
    let q = trimmed(&req, "q").map(contains);
    let trips = "from (select tour_id, departure_date::date as departure, count(*) as bookings, \
          sum((participants->>'adults')::int + (participants->>'children')::int + (participants->>'infants')::int)::int as pax, \
          sum(coalesce((pricing->>'totalPrice')::float8, 0)) as revenue, count(*) filter (where status = 'confirmed') as confirmed_bookings \
        from bookings where status in ('pending', 'confirmed') and departure_date >= now() group by tour_id, departure_date::date) b \
        join tours t on t.id = b.tour_id";
    let found = "($1::text is null or t.title ilike $1 or t.code ilike $1)";
    let rows = format!(
        "select b.tour_id, t.title, t.code, t.cover_image, d.name as destination, b.departure, b.bookings, b.pax, b.revenue, b.confirmed_bookings, \
           r.total as requests_total, r.confirmed as requests_confirmed, r.problems as requests_problem \
         {trips} left join global_destinations d on d.id = t.destination_id \
         cross join lateral (select count(*) as total, count(*) filter (where status = 'confirmed') as confirmed, \
           count(*) filter (where status in ('declined', 'expired')) as problems from itinerary_partner_requests where tour_id = b.tour_id) r \
         where {found} order by b.departure limit $2 offset $3"
    );
    let total = format!("select count(*) {trips} where {found}");
    let rows = sqlx::query(AssertSqlSafe(rows))
        .bind(&q)
        .bind(page.limit)
        .bind(page.offset());
    let (rows, total) = tokio::try_join!(
        db::all(&app.db, rows),
        db::count(&app.db, sqlx::query(AssertSqlSafe(total)).bind(&q)),
    )?;
    list(page, rows, total, json!({}))
}

async fn list_suppliers(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let (app, page) = (&req.app, page(&req));
    let kind = one_of(&req, "type", &TYPES);
    let q = trimmed(&req, "q").map(contains);
    let found = "where p.approval_status = 'approved' and p.type in ('hotel', 'guesthouse', 'restaurant', 'guide', 'transport') \
        and ($1::text is null or p.type::text = $1) and ($2::text is null or p.name ilike $2)";
    let rows = format!(
        "select p.id, p.name, p.type, p.address->>'city' as city, p.average_rating, p.is_active, p.phone, p.email, \
           coalesce((select sum(total_units) from business_partner_unit_types u where u.business_partner_id = p.id and u.is_active), 0)::int as total_units, \
           coalesce((select unit_label from business_partner_capacity c where c.business_partner_id = p.id), 'unit') as unit_label, \
           r.open as open_requests, r.confirmed as confirmed_requests, r.problems as problem_requests \
         from business_partners p cross join lateral (select count(*) filter (where status in ('pending', 'held', 'countered')) as open, \
           count(*) filter (where status = 'confirmed') as confirmed, count(*) filter (where status in ('declined', 'expired')) as problems \
           from itinerary_partner_requests where business_partner_id = p.id) r \
         {found} order by r.open desc, p.name limit $3 offset $4"
    );
    let total = format!("select count(*) from business_partners p {found}");
    let rows = sqlx::query(AssertSqlSafe(rows))
        .bind(kind)
        .bind(&q)
        .bind(page.limit)
        .bind(page.offset());
    let counts = "select type as name, count(*) as value from business_partners where approval_status = 'approved' group by type";
    let (rows, total, counts) = tokio::try_join!(
        db::all(&app.db, rows),
        db::count(
            &app.db,
            sqlx::query(AssertSqlSafe(total)).bind(kind).bind(&q)
        ),
        db::all(&app.db, sqlx::query(counts)),
    )?;
    list(page, rows, total, json!({ "counts": tally(counts) }))
}

/// Coming requests that are not settled, for the tours this person runs.
async fn attention(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let (app, page) = (&req.app, page(&req));
    let status = one_of(&req, "status", &STATUSES).filter(|status| *status != "confirmed");
    let (role, tour) = (one_of(&req, "role", &ROLES), trimmed(&req, "tourId"));
    let q = trimmed(&req, "q").map(contains);
    let seller = (!user.is_admin()).then_some(&user.id);
    let open = "r.status <> 'confirmed' and r.service_date >= current_date and t.tour_status = 'Published' \
        and ($1::text is null or r.tour_id in (select tour_id from tour_authors where user_id = $1))";
    let found = "($2::text is null or r.status::text = $2) and ($3::text is null or r.role::text = $3) \
        and ($4::text is null or t.title ilike $4 or t.code ilike $4 or p.name ilike $4) and ($5::text is null or r.tour_id = $5)";
    let rows = format!(
        "select r.id, r.tour_id, t.title as tour_title, t.code as tour_code, t.destination_id as tour_destination_id, r.tour_itinerary_partner_id, \
           p.id as business_partner_id, p.name as partner_name, p.type as partner_type, p.phone as partner_phone, p.email as partner_email, \
           r.role, r.service_date, r.service_time, r.headcount, r.units_requested, coalesce(u.name, l.unit_type) as unit_type, r.status, r.response_notes, \
           r.counter_units, r.counter_date, r.counter_time, r.counter_notes, r.hold_expires_at, r.respond_by_at, \
           r.service_date - current_date as days_until, \
           coalesce((select sum(headcount) from itinerary_request_booking_contributions c where c.request_id = r.id), 0)::int as booked_travellers \
         {REQUESTS} left join tour_itinerary_partners l on l.id = r.tour_itinerary_partner_id where {open} and {found} \
         order by r.service_date, case r.status when 'declined' then 0 when 'expired' then 1 when 'countered' then 2 when 'pending' then 3 else 4 end, \
           r.service_time nulls first, t.title limit $6 offset $7"
    );
    let total = format!("select count(*) {REQUESTS} where {open} and {found}");
    let counts = format!(
        "select r.status as name, count(*) as value, count(*) filter (where r.service_date < current_date + 7) as soon {REQUESTS} where {open} group by r.status"
    );
    let tours =
        format!("select distinct t.id, t.title, t.code {REQUESTS} where {open} order by t.title");
    let filter = |sql: String| {
        let query = sqlx::query(AssertSqlSafe(sql)).bind(seller).bind(status);
        query.bind(role).bind(&q).bind(tour)
    };
    let (rows, total, counts, tours) = tokio::try_join!(
        db::all(&app.db, filter(rows).bind(page.limit).bind(page.offset())),
        db::count(&app.db, filter(total)),
        db::all(&app.db, sqlx::query(AssertSqlSafe(counts)).bind(seller)),
        db::all(&app.db, sqlx::query(AssertSqlSafe(tours)).bind(seller)),
    )?;
    let soon: i64 = counts.iter().filter_map(|row| row["soon"].as_i64()).sum();
    let more = json!({ "counts": tally(counts), "within7Days": soon, "tours": tours });
    list(page, rows, total, more)
}

/// Businesses that can fill each part of a day.
async fn options(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let place = req.query.text("destinationId");
    let mut options = Map::new();
    for role in MANAGED {
        let kinds: Vec<&str> = TYPES
            .into_iter()
            .filter(|kind| suppliers::fits(role, kind))
            .collect();
        let query = sqlx::query(
            "select id, name, type, average_rating as rating, array_remove(destination_id || array(select destination_id from business_partner_destinations d \
               where d.business_partner_id = p.id and d.destination_id is distinct from p.destination_id), null) as destination_ids \
             from business_partners p where approval_status = 'approved' and is_active and type::text = any($1) \
               and ($2::text is null or destination_id = $2 or exists (select 1 from business_partner_destinations d where d.business_partner_id = p.id and d.destination_id = $2)) \
             order by average_rating desc, name limit 300",
        );
        let rows = db::all(&req.app.db, query.bind(kinds).bind(place)).await?;
        options.insert(role.to_owned(), rows.into());
    }
    ok(
        json!({ "destinationId": place, "options": options }),
        "Suppliers retrieved successfully",
    )
}

/// The tour, and which of its days `key` names: a day's id, or `idx:` and its position.
async fn find_day(app: &App, tour: &str, key: &str) -> Result<(Value, usize), ApiError> {
    let query = sqlx::query("select id, title, destination_id, itinerary from tours where id = $1");
    let tour = db::first(&app.db, query.bind(tour))
        .await?
        .ok_or(ApiError::NotFound("Tour not found"))?;
    let days = tour["itinerary"].as_array().map_or(&[][..], Vec::as_slice);
    let index = match key.strip_prefix("idx:") {
        Some(index) => index.parse().ok(),
        None => days.iter().position(|day| day["id"] == key),
    };
    let index = index.filter(|index| days.get(*index).is_some_and(is_truthy));
    let index = index.ok_or(ApiError::NotFound("Itinerary day not found"))?;
    Ok((tour, index))
}

/// Where a day takes place: what was chosen for it, else a place its text names, else the tour's.
async fn place_of(app: &App, day: &Value, tour: &Value) -> Result<Value, ApiError> {
    let places: Vec<(String, String)> = sqlx::query_as(
        "select id, name from global_destinations where approval_status = 'approved' and is_active order by char_length(name) desc",
    )
    .fetch_all(&app.db)
    .await?;
    let by_id = |id: &Value| places.iter().find(|(known, _)| *id == **known);
    let text = str(&day["destination"]).to_lowercase();
    let named = || {
        places
            .iter()
            .find(|(_, name)| text.contains(&name.to_lowercase()))
    };
    let found = by_id(&day["destinationId"])
        .map(|place| (place, "day"))
        .or_else(|| named().map(|place| (place, "text")))
        .or_else(|| by_id(&tour["destinationId"]).map(|place| (place, "tour")));
    Ok(match found {
        Some(((id, name), source)) => json!({ "id": id, "name": name, "source": source }),
        None => json!({}),
    })
}

async fn day(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let (app, tour_id, key) = (&req.app, req.param("tour_id"), req.param("day_key"));
    suppliers::may_manage(app, tour_id, &user).await?;
    let (tour, index) = find_day(app, tour_id, key).await?;
    let day = &tour["itinerary"][index];
    let place = place_of(app, day, &tour).await?;
    let id = day["id"].as_str().filter(|id| !id.is_empty());
    let counts: Vec<(String, i64, i64)> = sqlx::query_as(
        "select l.business_partner_id, count(*) filter (where r.status <> 'confirmed'), count(*) filter (where r.status = 'confirmed') \
         from tour_itinerary_partners l join itinerary_partner_requests r on r.tour_itinerary_partner_id = l.id \
         where l.tour_id = $1 and l.day_id = $2 and l.business_partner_id is not null and r.service_date >= $3 \
           and r.status in ('pending', 'held', 'countered', 'confirmed') group by l.business_partner_id",
    )
    .bind(tour_id)
    .bind(id)
    .bind(Utc::now().date_naive())
    .fetch_all(&app.db)
    .await?;
    let counts: HashMap<&str, (i64, i64)> = counts
        .iter()
        .map(|(id, live, confirmed)| (id.as_str(), (*live, *confirmed)))
        .collect();
    let partners = day["partners"].as_array().into_iter().flatten().map(|partner| {
        let (live, confirmed) = counts
            .get(str(&partner["businessPartnerId"]))
            .copied()
            .unwrap_or_default();
        json!({
            "role": partner["role"], "name": partner["name"], "businessPartnerId": partner["businessPartnerId"],
            "openForAll": partner["openForAll"] == true, "unitsRequested": partner["unitsRequested"], "unitType": partner["unitType"],
            "liveRequests": live, "confirmedRequests": confirmed,
        })
    });
    let partners: Vec<Value> = partners.collect();
    let date = req.query.text("date").and_then(|date| date.get(..10));
    let date = date.and_then(|date| chrono::NaiveDate::parse_from_str(date, "%Y-%m-%d").ok());
    let closed = sqlx::query(
        "select r.id as request_id, r.role, r.status, r.business_partner_id, p.name as partner_name from itinerary_partner_requests r \
         join tour_itinerary_partners l on l.id = r.tour_itinerary_partner_id join business_partners p on p.id = r.business_partner_id \
         where l.tour_id = $1 and l.day_id = $2 and r.service_date = $3 and r.status in ('declined', 'expired')",
    );
    let closed = db::all(&app.db, closed.bind(tour_id).bind(id).bind(date)).await?;
    let data = json!({
        "tourId": tour_id, "tourTitle": tour["title"], "closedRequests": closed, "dayId": id, "dayKey": key, "dayNumber": index + 1,
        "title": str(&day["title"]), "place": str(&day["destination"]), "destinationId": place["id"], "destinationName": place["name"],
        "destinationSource": place["source"], "partners": partners,
    });
    ok(data, "Itinerary day retrieved successfully")
}

async fn edit_day(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let (app, tour_id) = (&req.app, req.param("tour_id"));
    suppliers::may_manage(app, tour_id, &user).await?;
    let (mut tour, index) = find_day(app, tour_id, req.param("day_key")).await?;
    let mut day = tour["itinerary"][index].clone();
    let Some(wanted) = req.field("partners").as_array() else {
        return Err(ApiError::bad("partners must be a list"));
    };
    let place = match req.sent("destinationId") {
        None => place_of(app, &day, &tour).await?["id"].clone(),
        Some(id) if !is_truthy(id) => Value::Null,
        Some(id) => {
            let known: Option<String> = sqlx::query_scalar(
                "select id from global_destinations where id = $1 and approval_status = 'approved'",
            )
            .bind(id.as_str())
            .fetch_optional(&app.db)
            .await?;
            known
                .ok_or_else(|| ApiError::bad("Unknown destination"))?
                .into()
        }
    };
    let old: Vec<Value> = day["partners"].as_array().cloned().unwrap_or_default();
    let is_managed = |partner: &Value| MANAGED.contains(&str(&partner["role"]));
    let (managed, others): (Vec<Value>, Vec<Value>) = old.into_iter().partition(is_managed);
    let same = |a: &Value, b: &Value| {
        a["role"] == b["role"] && a["businessPartnerId"] == b["businessPartnerId"]
    };
    let (mut kept, mut added): (Vec<Value>, Vec<Value>) = (Vec::new(), Vec::new());
    for input in wanted {
        if !is_managed(input) {
            let role = input
                .get("role")
                .map_or("undefined".to_owned(), crate::http::text);
            return Err(ApiError::bad(format!(
                "Role \"{role}\" cannot be edited here"
            )));
        }
        let role = str(&input["role"]);
        let Some(id) = input["businessPartnerId"]
            .as_str()
            .filter(|id| !id.is_empty())
        else {
            let existing = managed.iter().find(|partner| {
                partner["role"] == role
                    && !is_truthy(&partner["businessPartnerId"])
                    && if input["openForAll"] == true {
                        partner["openForAll"] == true
                    } else {
                        partner["name"] == input["name"]
                    }
            });
            let existing =
                existing.ok_or_else(|| ApiError::bad(format!("Choose a supplier for {role}")))?;
            kept.push(existing.clone());
            continue;
        };
        if kept.iter().any(|partner| same(partner, input)) {
            continue;
        }
        if let Some(unchanged) = managed.iter().find(|partner| same(partner, input)) {
            kept.push(unchanged.clone());
            continue;
        }
        let partner = supplier(app, id, role, &place).await?;
        added.push(partner.clone());
        kept.push(partner);
    }
    let removed: Vec<&Value> = managed
        .iter()
        .filter(|old| {
            is_truthy(&old["businessPartnerId"]) && !kept.iter().any(|new| same(new, old))
        })
        .collect();
    if let Some(id) = day["id"].as_str().filter(|id| !id.is_empty()) {
        swap_suppliers(app, &user, &tour, id, &removed, added).await?;
    }
    if let Some(day) = day.as_object_mut() {
        if let Some(text) = req.field("place").as_str() {
            let text: String = text.trim().chars().take(200).collect();
            day.insert("destination".to_owned(), text.into());
        }
        if place.is_null() {
            day.shift_remove("destinationId");
        } else {
            day.insert("destinationId".to_owned(), place);
        }
        kept.extend(others);
        day.insert("partners".to_owned(), kept.into());
    }
    let mut itinerary = tour["itinerary"].take();
    itinerary[index] = day;
    tour_edit::set_itinerary(app, &user, tour_id, itinerary).await?;
    self::day(user, req).await
}

/// A business that may take this part of a day, as an itinerary partner.
async fn supplier(app: &App, id: &str, role: &str, place: &Value) -> Result<Value, ApiError> {
    let query = sqlx::query(
        "select id, name, type, approval_status = 'approved' and is_active as usable, \
           $2::text is null or destination_id is not distinct from $2 \
             or exists (select 1 from business_partner_destinations d where d.business_partner_id = p.id and d.destination_id = $2) as serves \
         from business_partners p where id = $1",
    );
    let partner = db::first(&app.db, query.bind(id).bind(place.as_str()))
        .await?
        .filter(|partner| partner["usable"] == true)
        .ok_or_else(|| ApiError::bad("That supplier is not available"))?;
    let (name, kind) = (str(&partner["name"]), str(&partner["type"]));
    if !suppliers::fits(role, kind) {
        return Err(ApiError::bad(format!(
            "{name} is a {kind}, which can't fill the {role} slot"
        )));
    }
    if partner["serves"] != true {
        return Err(ApiError::bad(format!(
            "{name} does not serve the destination chosen for this day"
        )));
    }
    Ok(json!({ "role": role, "name": name, "businessPartnerId": id }))
}

/// Hands open requests of a removed supplier to the one added for the same part of the day, or tells
/// them they are off. Refuses when a removed supplier has already confirmed.
async fn swap_suppliers(
    app: &App,
    user: &User,
    tour: &Value,
    day: &str,
    removed: &[&Value],
    mut added: Vec<Value>,
) -> Result<(), ApiError> {
    if removed.is_empty() {
        return Ok(());
    }
    let query = sqlx::query(
        "select l.id, l.role, l.business_partner_id, (select count(*) from itinerary_partner_requests r \
           where r.tour_itinerary_partner_id = l.id and r.status = 'confirmed' and r.service_date >= $3) as confirmed \
         from tour_itinerary_partners l where l.tour_id = $1 and l.day_id = $2",
    );
    let query = query.bind(str(&tour["id"])).bind(day);
    let links = db::all(&app.db, query.bind(Utc::now().date_naive())).await?;
    let pairs: Vec<(&Value, &Value)> = removed
        .iter()
        .filter_map(|old| {
            let link = links.iter().find(|link| {
                link["role"] == old["role"] && link["businessPartnerId"] == old["businessPartnerId"]
            })?;
            Some((*old, link))
        })
        .collect();
    for (old, link) in &pairs {
        if let Some(count) = link["confirmed"].as_i64().filter(|count| *count > 0) {
            let s = if count == 1 { "" } else { "s" };
            return Err(ApiError::conflict(format!(
                "{} has already confirmed {count} upcoming date{s} for this day. Ask them to withdraw, or cancel that request, before replacing them.",
                str(&old["name"])
            )));
        }
    }
    for (old, link) in pairs {
        let id = str(&link["id"]);
        if let Some(at) = added.iter().position(|new| new["role"] == old["role"]) {
            let new = added.remove(at);
            let partner = str(&new["businessPartnerId"]);
            suppliers::replace_supplier(app, id, user, partner, &new["name"]).await?;
            continue;
        }
        let query = sqlx::query(
            "select r.id, r.service_date, p.owner_id from itinerary_partner_requests r join business_partners p on p.id = r.business_partner_id \
             where r.tour_itinerary_partner_id = $1 and r.status in ('pending', 'held', 'countered')",
        );
        for request in db::all(&app.db, query.bind(id)).await? {
            let owner = str(&request["ownerId"]);
            suppliers::tell(app, owner, "replaced", str(&tour["title"]), &request).await;
        }
    }
    Ok(())
}

async fn reassign(user: User, req: Req) -> Reply {
    user.allow(&SELLERS)?;
    let new = req
        .field("businessPartnerId")
        .as_str()
        .filter(|id| !id.is_empty())
        .ok_or_else(|| ApiError::bad("businessPartnerId is required"))?;
    let done = suppliers::hand_over(&req.app, req.param("request_id"), &user, new).await?;
    ok(done, "Request sent to the new business")
}
