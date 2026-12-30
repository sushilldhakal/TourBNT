//! What a tour asks of the businesses in its itinerary: a request per business and date, their answers,
//! and what each business still has free. Bookings, tours, partners and operations all use it.

use std::collections::{HashMap, HashSet};

use axum::{
    Router,
    http::StatusCode,
    routing::{get, patch, post},
};
use chrono::{DateTime, Duration, NaiveDate, Utc};
use serde_json::{Value, json};
use sqlx::{AssertSqlSafe, PgConnection};

use crate::{
    app::{App, AppState},
    auth::User,
    db,
    http::{self, Reply, Req, created, failed, iso, ok},
    json::{self, is_truthy, str},
    notify::{self, Note},
    open_slots,
    promo::date,
    reply::ApiError,
};

const REQUESTS: &str = "itinerary_partner_requests";
/// Requests that take up a business's time or rooms.
pub const LIVE: &str = "('pending', 'held', 'confirmed', 'countered')";
/// The units a live request takes.
pub const TAKEN: &str = "case when status in ('pending', 'countered') then units_requested else coalesce(capacity_confirmed, 0) end";

/// The parts of a tour's address that belong to its suppliers.
pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/{tour_id}/logistics-status", get(status))
        .route("/{tour_id}/open-slots", get(open_slots::of_tour))
        .route(
            "/{tour_id}/open-applications/{application_id}/select",
            post(open_slots::select),
        )
        .route("/{tour_id}/itinerary-partners/{link_id}/request", post(ask))
        .route(
            "/{tour_id}/itinerary-partners/{link_id}/replace",
            patch(replace),
        )
        .route(
            "/{tour_id}/itinerary-requests/{request_id}/counter-response",
            patch(answer_counter),
        )
        .route(
            "/{tour_id}/itinerary-requests/{request_id}/reopen",
            post(reopen),
        )
}

// Dates

/// A planned start of a tour, with its own size if it has one.
#[derive(Clone, Debug)]
pub struct Departure {
    pub start: DateTime<Utc>,
    pub capacity: Option<f64>,
}

/// The start dates a tour has fixed. A flexible tour has none.
pub fn departures(tour_dates: &Value) -> Vec<Departure> {
    let start = |range: &Value| date(range["from"].as_str()?);
    match str(&tour_dates["scheduleType"]) {
        "multiple" => {
            let planned = tour_dates["departures"].as_array().into_iter().flatten();
            planned
                .filter_map(|departure| {
                    Some(Departure {
                        start: start(&departure["dateRange"])?,
                        capacity: departure["capacity"].as_f64(),
                    })
                })
                .collect()
        }
        "fixed" => start(&tour_dates["defaultDateRange"])
            .map(|start| Departure {
                start,
                capacity: None,
            })
            .into_iter()
            .collect(),
        _ => Vec::new(),
    }
}

/// Whether the tour itself fixed this day. Its suppliers are then asked beforehand, not per booking.
pub fn is_fixed(tour: &Value, day: DateTime<Utc>) -> bool {
    departures(&tour["tourDates"])
        .iter()
        .any(|departure| departure.start.date_naive() == day.date_naive())
}

/// The day of the itinerary with this id, and how many days into the trip it is.
pub fn day_of<'a>(itinerary: &'a Value, id: &Value) -> Option<(i64, &'a Value)> {
    let days = itinerary.as_array()?;
    let index = days.iter().position(|day| day["id"] == *id)?;
    Some((i64::try_from(index).ok()?, &days[index]))
}

/// When a day needs its partner of this role, if the seller set a time.
pub fn window(day: &Value, role: &Value) -> (Option<String>, Option<String>) {
    let mut partners = day["partners"].as_array().into_iter().flatten();
    let partner = partners.find(|partner| partner["role"] == *role);
    let time = |name: &str| {
        let time = str(&partner?[name]);
        (!time.is_empty()).then(|| time.to_owned())
    };
    (time("time"), time("endTime"))
}

pub fn after(start: DateTime<Utc>, days: i64) -> NaiveDate {
    let moved = Duration::try_days(days).and_then(|days| start.checked_add_signed(days));
    moved.unwrap_or(start).date_naive()
}

fn hours_from_now(hours: i64) -> String {
    iso(&(Utc::now() + Duration::hours(hours)))
}

fn respond_by() -> String {
    hours_from_now(72)
}

fn hold_until() -> String {
    hours_from_now(48)
}

/// Whether a business of this type can take this part of a day.
pub fn fits(role: &str, kind: &str) -> bool {
    match role {
        "transport" => kind == "transport",
        "accommodation" => matches!(kind, "hotel" | "guesthouse"),
        "guide" => kind == "guide",
        "meals" => kind == "restaurant",
        "other" => true,
        _ => false,
    }
}

// Capacity

/// SQL for what business `$1` has on `day`: that day's exception, else its daily capacity, else all its
/// rooms or vehicles together. Without the last one, a hotel that only lists its rooms has no room at all.
pub fn room_on(day: &str) -> String {
    format!(
        "coalesce((select capacity from business_partner_capacity_overrides where business_partner_id = $1 and date = {day}), \
           (select nullif(default_daily_capacity, 0) from business_partner_capacity where business_partner_id = $1), \
           (select greatest(0, sum(total_units) - coalesce((select sum(b.blocked_count) from business_partner_unit_type_blocks b \
               join business_partner_unit_types t on t.id = b.unit_type_id where t.business_partner_id = $1 and t.is_active and b.date = {day}), 0)) \
             from business_partner_unit_types where business_partner_id = $1 and is_active), 0)"
    )
}

/// What a business has left on a day, of one unit type if given.
pub async fn left(
    app: &App,
    partner: &str,
    day: &str,
    except: Option<&str>,
    unit_type: Option<&str>,
) -> Result<i64, ApiError> {
    let room = room_on("$2::date");
    let sql = format!(
        "select greatest(0, case when $4::text is not null \
             then greatest(0, coalesce((select total_units from business_partner_unit_types where id = $4), 0) \
               - (select coalesce(sum(blocked_count), 0) from business_partner_unit_type_blocks where unit_type_id = $4 and date = $2::date)) \
             else {room} end \
           - (select coalesce(sum({TAKEN}), 0) from {REQUESTS} where service_date = $2::date and status in {LIVE} \
               and case when $4::text is not null then unit_type_id = $4 else business_partner_id = $1 end \
               and ($3::text is null or id <> $3)))::int8"
    );
    let query = sqlx::query(AssertSqlSafe(sql));
    let query = query.bind(partner).bind(day).bind(except).bind(unit_type);
    Ok(db::count(&app.db, query).await?)
}

/// Whether a guide has nothing else between two times. Work without a time takes the whole day. Unanswered requests
/// don't count: two for the same time would block each other.
async fn is_time_free(
    app: &App,
    request: &Value,
    day: &str,
    start: &str,
    end: &str,
) -> Result<bool, ApiError> {
    let sql = format!(
        "select not exists (select 1 from ( \
             select start_time as s, end_time as e from business_partner_availability_blocks where business_partner_id = $1 and date = $2::date \
             union all select service_time, service_end_time from {REQUESTS} \
               where business_partner_id = $1 and service_date = $2::date and status in ('held', 'confirmed') and id <> $5) busy \
           where coalesce(s, '') = '' or coalesce(e, '') = '' or not (e collate \"C\" <= $3 or s collate \"C\" >= $4))"
    );
    let query = sqlx::query_scalar(AssertSqlSafe(sql))
        .bind(str(&request["businessPartnerId"]))
        .bind(day)
        .bind(start)
        .bind(end)
        .bind(str(&request["id"]));
    Ok(query.fetch_one(&app.db).await?)
}

/// Refuses when the business can't take `units` for this request on `day`. `doing` ends the message.
async fn check_room(
    app: &App,
    request: &Value,
    kind: &str,
    day: &str,
    time: &Value,
    units: f64,
    doing: &str,
) -> Result<(), ApiError> {
    if kind == "guide" {
        let (start, end) = (str(time), str(&request["serviceEndTime"]));
        // Without both times the work takes the whole day.
        if start.is_empty() || end.is_empty() {
            if is_time_free(app, request, day, "00:00", "24:00").await? {
                return Ok(());
            }
            return Err(ApiError::bad(format!("Not available on {day}")));
        }
        if !is_time_free(app, request, day, start, end).await? {
            return Err(ApiError::bad(format!(
                "Not available on {day} between {start} and {end}"
            )));
        }
        return Ok(());
    }
    let partner = str(&request["businessPartnerId"]);
    let unit_type = request["unitTypeId"].as_str().filter(|id| !id.is_empty());
    let left = left(app, partner, day, request["id"].as_str(), unit_type).await?;
    #[expect(clippy::cast_precision_loss, reason = "a count of rooms or seats")]
    if units > left as f64 {
        return Err(ApiError::bad(format!(
            "Only {left} available on {day} — cannot {doing} {units}"
        )));
    }
    Ok(())
}

// Shared steps

pub async fn may_manage(app: &App, tour: &str, user: &User) -> Result<(), ApiError> {
    if user.is_admin() || writes(app, tour, &user.id).await? {
        return Ok(());
    }
    Err(ApiError::forbidden("You do not have access to this tour"))
}

/// Whether the tour is this person's.
pub async fn writes(app: &App, tour: &str, user: &str) -> Result<bool, ApiError> {
    let query = sqlx::query_scalar(
        "select exists (select 1 from tour_authors where tour_id = $1 and user_id = $2)",
    );
    Ok(query.bind(tour).bind(user).fetch_one(&app.db).await?)
}

async fn find(app: &App, id: &str) -> Result<Value, ApiError> {
    let request = db::find(&app.db, REQUESTS, id).await?;
    request.ok_or(ApiError::NotFound("Request not found"))
}

/// Saves a step of a request, unless someone else changed it since `request` was read.
pub async fn change(app: &App, request: &Value, mut fields: Value) -> Result<Value, ApiError> {
    let version = request["version"].as_i64().unwrap_or_default();
    fields["version"] = (version + 1).into();
    let same = format!("{REQUESTS}.version = {version}");
    let saved = db::update_if(&app.db, REQUESTS, str(&request["id"]), &fields, &same).await?;
    saved.ok_or_else(|| {
        ApiError::conflict("This request was just updated by someone else — refresh and try again.")
    })
}

/// Adds `more` to the fields that end a counter-offer.
fn without_counter(more: Value) -> Value {
    let mut fields = json!({ "counterUnits": null, "counterDate": null, "counterTime": null, "counterNotes": null });
    if let (Some(fields), Value::Object(more)) = (fields.as_object_mut(), more) {
        fields.extend(more);
    }
    fields
}

/// One line of a request's history.
pub struct Event<'a> {
    pub request: &'a Value,
    pub from: &'a Value,
    pub to: &'a str,
    /// Null for the system.
    pub by: Option<&'a str>,
    pub role: &'a str,
    pub units: Value,
    pub notes: &'a Value,
}

impl Event<'_> {
    pub async fn save(self, app: &App) -> Result<(), ApiError> {
        let fields = json!({
            "requestId": self.request, "fromStatus": self.from, "toStatus": self.to, "actorId": self.by,
            "actorRole": self.role, "unitsAtEvent": self.units, "notes": self.notes,
        });
        db::insert(&app.db, "itinerary_request_events", &fields).await?;
        Ok(())
    }
}

/// Tells the businesses behind these new requests. A failure is only logged.
async fn tell_partners(app: &App, requests: &[String]) {
    let sent = sqlx::query(
        "insert into notifications (recipient_id, type, title, message, data) \
         select p.owner_id, 'itinerary_request_created', 'Availability requested', \
           format('\"%s\" needs you to confirm capacity for %s.', t.title, r.service_date), \
           jsonb_build_object('requestId', r.id, 'tourTitle', t.title, 'serviceDate', r.service_date) \
         from itinerary_partner_requests r join business_partners p on p.id = r.business_partner_id \
           join tours t on t.id = r.tour_id where r.id = any($1)",
    )
    .bind(requests)
    .execute(&app.db)
    .await;
    if let Err(error) = sent {
        tracing::error!(%error, "partners not told of a new request");
    }
}

async fn tour_title(app: &App, tour: &Value) -> Result<String, ApiError> {
    let title: Option<String> = sqlx::query_scalar("select title from tours where id = $1")
        .bind(str(tour))
        .fetch_optional(&app.db)
        .await?;
    Ok(title.unwrap_or_else(|| "a tour".to_owned()))
}

/// Tells someone what became of a request. `about` is the business when it answered, else the tour.
pub async fn tell(app: &App, to: &str, status: &str, about: &str, request: &Value) {
    let day = str(&request["serviceDate"]);
    let (title, message) = match status {
        "confirmed" => (
            "Availability confirmed",
            format!("{about} confirmed capacity for {day}."),
        ),
        "declined" => (
            "Availability declined",
            format!(
                "{about} could not confirm capacity for {day}. Check the tour's logistics status."
            ),
        ),
        "held" => (
            "Capacity held",
            format!(
                "Capacity is tentatively held for \"{about}\" on {day}, pending final confirmation."
            ),
        ),
        "countered" => (
            "Alternative offered",
            format!(
                "A different date, time, or quantity was proposed for \"{about}\" on {day}. Review and respond."
            ),
        ),
        "expired" => (
            "Request expired",
            format!(
                "The request for \"{about}\" on {day} went unanswered and expired. Send a new request or pick another supplier."
            ),
        ),
        _ => (
            "Replaced by agency",
            format!("You were replaced by another supplier for \"{about}\" on {day}."),
        ),
    };
    let named = if matches!(status, "confirmed" | "declined") {
        "partnerName"
    } else {
        "tourTitle"
    };
    notify::send(
        app,
        Note {
            to,
            from: None,
            kind: &format!("itinerary_request_{status}"),
            title,
            message,
            data: json!({ "requestId": request["id"], named: about, "serviceDate": day }),
        },
    )
    .await;
}

async fn tell_authors(app: &App, status: &str, about: &str, request: &Value) {
    let authors: Result<Vec<String>, _> =
        sqlx::query_scalar("select user_id from tour_authors where tour_id = $1")
            .bind(str(&request["tourId"]))
            .fetch_all(&app.db)
            .await;
    match authors {
        Ok(authors) => {
            for author in authors {
                tell(app, &author, status, about, request).await;
            }
        }
        Err(error) => tracing::error!(%error, "sellers not told about a request"),
    }
}

/// The tour's itinerary slots that name a registered business.
async fn links(app: &App, tour: &str) -> Result<Vec<Value>, ApiError> {
    let query = sqlx::query(
        "select l.*, p.name as partner_name, p.type::text as partner_type from tour_itinerary_partners l \
         join business_partners p on p.id = l.business_partner_id where l.tour_id = $1",
    );
    Ok(db::all(&app.db, query.bind(tour)).await?)
}

// Requests that follow from the tour's dates and its bookings

type Key = (String, String, String);

fn key(request: &Value) -> Key {
    let part = |name: &str| str(&request[name]).to_owned();
    (
        part("tourItineraryPartnerId"),
        part("serviceDate"),
        part("serviceTime"),
    )
}

/// Makes the requests match the tour's fixed dates after it was saved. A failure is only logged: the
/// tour itself is saved by then.
pub async fn reconcile(app: &App, tour: &Value) {
    if let Err(error) = follow_dates(app, tour).await {
        tracing::error!(
            ?error,
            tour = str(&tour["id"]),
            "supplier requests not updated"
        );
    }
}

async fn follow_dates(app: &App, tour: &Value) -> Result<(), ApiError> {
    let id = str(&tour["id"]);
    let now = Utc::now();
    let mut departures = departures(&tour["tourDates"]);
    departures.retain(|departure| departure.start > now);

    let mut wanted: Vec<Value> = Vec::new();
    let mut wanted_keys = HashSet::new();
    for link in links(app, id).await? {
        let Some((index, day)) = day_of(&tour["itinerary"], &link["dayId"]) else {
            continue;
        };
        let (time, end) = window(day, &link["role"]);
        for departure in &departures {
            let size = departure.capacity.or(tour["maxSize"].as_f64());
            let headcount = json::number(size.unwrap_or(0.0));
            let units = match &link["unitsRequested"] {
                Value::Null => &headcount,
                units => units,
            };
            let request = json!({
                "tourId": id, "tourItineraryPartnerId": link["id"], "businessPartnerId": link["businessPartnerId"],
                "role": link["role"], "serviceDate": after(departure.start, index).to_string(),
                "serviceTime": time, "serviceEndTime": end, "headcount": headcount, "unitsRequested": units,
                "unitTypeId": link["unitTypeId"], "respondByAt": respond_by(),
                "sourceDepartureDate": iso(&departure.start),
            });
            if wanted_keys.insert(key(&request)) {
                wanted.push(request);
            }
        }
    }

    let query = sqlx::query("select * from itinerary_partner_requests where tour_id = $1").bind(id);
    let existing = db::all(&app.db, query).await?;
    let by_key: HashMap<Key, &Value> = existing.iter().map(|row| (key(row), row)).collect();

    let (known, new): (Vec<Value>, Vec<Value>) = wanted
        .into_iter()
        .partition(|request| by_key.contains_key(&key(request)));
    for request in known {
        let old = by_key[&key(&request)];
        let changed = ["headcount", "unitsRequested", "unitTypeId"]
            .iter()
            .any(|field| old[field] != request[field]);
        if old["status"] == "pending" && changed {
            let fields = json!({ "headcount": request["headcount"], "unitsRequested": request["unitsRequested"], "unitTypeId": request["unitTypeId"] });
            db::update(&app.db, REQUESTS, str(&old["id"]), &fields).await?;
        }
    }
    if !new.is_empty() {
        let created = db::insert_all(&app.db, REQUESTS, &new).await?;
        let events: Vec<Value> = created
            .iter()
            .map(|request| {
                json!({ "requestId": request["id"], "toStatus": "pending", "actorRole": "system",
                    "unitsAtEvent": request["unitsRequested"], "notes": "Auto-generated from fixed departure" })
            })
            .collect();
        db::insert_all(&app.db, "itinerary_request_events", &events).await?;
        let ids: Vec<String> = created.iter().map(|row| http::text(&row["id"])).collect();
        tell_partners(app, &ids).await;
    }

    let stale: Vec<&str> = existing
        .iter()
        .filter(|row| {
            row["status"] == "pending"
                && !row["sourceDepartureDate"].is_null()
                && !wanted_keys.contains(&key(row))
        })
        .map(|row| str(&row["id"]))
        .collect();
    if !stale.is_empty() {
        sqlx::query("delete from itinerary_partner_requests where id = any($1)")
            .bind(&stale)
            .execute(&app.db)
            .await?;
    }
    Ok(())
}

pub fn headcount(people: &Value) -> i64 {
    let count = |name: &str| people[name].as_i64().unwrap_or(0);
    count("adults") + count("children")
}

/// Asks the suppliers of a flexible date for room for a new booking, together with the other bookings
/// that need them on the same day.
pub async fn follow_booking(app: &App, tour: &Value, booking: &Value) -> Result<(), ApiError> {
    let people = headcount(&booking["participants"]);
    let Some(start) = date(str(&booking["departureDate"])) else {
        return Ok(());
    };
    if people <= 0 || is_fixed(tour, start) {
        return Ok(());
    }
    for link in links(app, str(&tour["id"])).await? {
        let Some((index, day)) = day_of(&tour["itinerary"], &link["dayId"]) else {
            continue;
        };
        let (time, end) = window(day, &link["role"]);
        let service_date = after(start, index).to_string();
        let query = sqlx::query(
            "select * from itinerary_partner_requests where tour_itinerary_partner_id = $1 \
             and service_date = $2::date and service_time is not distinct from $3 limit 1",
        );
        let query = query.bind(str(&link["id"])).bind(&service_date).bind(&time);
        let existing = db::first(&app.db, query).await?;
        let request = match &existing {
            Some(request) => request.clone(),
            None => {
                let fields = json!({
                    "tourId": tour["id"], "tourItineraryPartnerId": link["id"], "businessPartnerId": link["businessPartnerId"],
                    "role": link["role"], "serviceDate": service_date, "serviceTime": time, "serviceEndTime": end,
                    "headcount": 0, "unitsRequested": 0, "unitTypeId": link["unitTypeId"], "respondByAt": respond_by(),
                });
                let request = db::insert(&app.db, REQUESTS, &fields).await?;
                let event = Event {
                    request: &request["id"],
                    from: &Value::Null,
                    to: "pending",
                    by: None,
                    role: "system",
                    units: 0.into(),
                    notes: &"Auto-generated from booking".into(),
                };
                event.save(app).await?;
                request
            }
        };
        let id = str(&request["id"]);
        sqlx::query(
            "insert into itinerary_request_booking_contributions (request_id, booking_id, headcount) \
             values ($1, $2, $3::int8::int4) on conflict do nothing",
        )
        .bind(id)
        .bind(str(&booking["id"]))
        .bind(people)
        .execute(&app.db)
        .await?;
        let total = total_people(app, id).await?;
        let ask_again = request["status"] == "confirmed"
            && total > request["capacityConfirmed"].as_i64().unwrap_or(0);
        let mut fields = json!({ "headcount": total, "unitsRequested": total });
        if ask_again {
            fields["status"] = "pending".into();
            fields["holdExpiresAt"] = Value::Null;
        }
        db::update(&app.db, REQUESTS, id, &fields).await?;
        if ask_again {
            let event = Event {
                request: &request["id"],
                from: &request["status"],
                to: "pending",
                by: None,
                role: "system",
                units: total.into(),
                notes:
                    &"Booking increased headcount past what was confirmed — reconfirmation needed"
                        .into(),
            };
            event.save(app).await?;
        }
        if ask_again || existing.is_none() {
            tell_partners(app, &[id.to_owned()]).await;
        }
    }
    Ok(())
}

async fn total_people(app: &App, request: &str) -> Result<i64, ApiError> {
    let query = sqlx::query(
        "select coalesce(sum(headcount), 0)::int8 from itinerary_request_booking_contributions where request_id = $1",
    );
    Ok(db::count(&app.db, query.bind(request)).await?)
}

/// Takes a cancelled booking's people off the requests. One nobody needs any more goes away.
pub async fn forget_booking(app: &App, booking: &str) -> Result<(), ApiError> {
    let requests: Vec<String> = sqlx::query_scalar(
        "delete from itinerary_request_booking_contributions where booking_id = $1 returning request_id",
    )
    .bind(booking)
    .fetch_all(&app.db)
    .await?;
    for id in requests {
        let total = total_people(app, &id).await?;
        let Some(request) = db::find(&app.db, REQUESTS, &id).await? else {
            continue;
        };
        if total == 0 && request["status"] == "pending" && request["sourceDepartureDate"].is_null()
        {
            sqlx::query("delete from itinerary_partner_requests where id = $1")
                .bind(&id)
                .execute(&app.db)
                .await?;
        } else {
            let fields = json!({ "headcount": total, "unitsRequested": total });
            db::update(&app.db, REQUESTS, &id, &fields).await?;
        }
    }
    Ok(())
}

/// Whether every supplier said yes for a fixed date, and every open slot has someone.
pub async fn is_confirmed(
    conn: &mut PgConnection,
    tour: &Value,
    day: DateTime<Utc>,
) -> Result<bool, ApiError> {
    let id = str(&tour["id"]);
    let query = sqlx::query(
        "select tour_itinerary_partner_id, service_date, status::text as status from itinerary_partner_requests \
         where tour_id = $1 and source_departure_date::date = $2",
    );
    let requests = db::all(&mut *conn, query.bind(id).bind(day.date_naive())).await?;
    if requests.iter().any(|row| row["status"] != "confirmed") {
        return Ok(false);
    }
    let query =
        sqlx::query("select * from tour_itinerary_partners where tour_id = $1 and open_for_all");
    let open = db::all(&mut *conn, query.bind(id)).await?;
    Ok(open.iter().all(|link| {
        day_of(&tour["itinerary"], &link["dayId"]).is_none_or(|(index, _)| {
            let service_date = after(day, index).to_string();
            requests.iter().any(|row| {
                row["tourItineraryPartnerId"] == link["id"]
                    && row["serviceDate"] == service_date.as_str()
            })
        })
    }))
}

// Answers

/// A business answers a request: `hold`, `confirm`, `decline` or `counter`.
pub async fn answer(
    app: &App,
    id: &str,
    user: &User,
    action: &str,
    body: &Value,
) -> Result<Value, ApiError> {
    let request = find(app, id).await?;
    let partner = db::find(
        &app.db,
        "business_partners",
        str(&request["businessPartnerId"]),
    )
    .await?;
    let partner = partner.ok_or(ApiError::NotFound("Business not found"))?;
    if !user.is_admin() && partner["ownerId"] != user.id.as_str() {
        return Err(ApiError::forbidden(
            "Not authorized to respond to this request",
        ));
    }
    let from = str(&request["status"]);
    let allowed: &[&str] = match action {
        "hold" | "counter" => &["pending"],
        "confirm" => &["pending", "held"],
        _ => &["pending", "held", "countered"],
    };
    if !allowed.contains(&from) {
        return Err(ApiError::bad(format!(
            "Cannot {action} a request that is currently {from}"
        )));
    }
    let given = |name: &str| body.get(name).unwrap_or(&Value::Null).clone();
    let notes = given("notes");
    let answered = json!({ "respondedAt": http::now(), "respondedBy": user.id });
    let (to, mut fields) = match action {
        "hold" | "confirm" => {
            let units = Some(given("units"))
                .filter(|units| !units.is_null())
                .and_then(|units| http::number(&units))
                .filter(|units| *units >= 0.0)
                .ok_or_else(|| ApiError::bad("units is required"))?;
            let (kind, day) = (str(&partner["type"]), str(&request["serviceDate"]));
            check_room(
                app,
                &request,
                kind,
                day,
                &request["serviceTime"],
                units,
                "commit",
            )
            .await?;
            if kind == "guide" {
                let limit: Option<i32> = sqlx::query_scalar(
                    "select default_daily_capacity from business_partner_capacity where business_partner_id = $1",
                )
                .bind(str(&partner["id"]))
                .fetch_optional(&app.db)
                .await?;
                if let Some(limit) = limit.filter(|limit| *limit != 0 && units > f64::from(*limit))
                {
                    return Err(ApiError::bad(format!(
                        "This exceeds your group-size limit of {limit}"
                    )));
                }
            }
            let hold = action == "hold";
            let until = hold.then(hold_until);
            let fields = json!({ "capacityConfirmed": json::number(units), "responseNotes": notes, "holdExpiresAt": until });
            (
                if hold { "held" } else { "confirmed" },
                without_counter(fields),
            )
        }
        "decline" => {
            let fields =
                json!({ "capacityConfirmed": null, "responseNotes": notes, "holdExpiresAt": null });
            ("declined", without_counter(fields))
        }
        _ => {
            let (units, day, time) = (
                given("counterUnits"),
                given("counterDate"),
                given("counterTime"),
            );
            if body.get("counterUnits").is_none() && !is_truthy(&day) && !is_truthy(&time) {
                return Err(ApiError::bad(
                    "Provide at least one of counterUnits, counterDate, or counterTime",
                ));
            }
            let fields = json!({ "counterUnits": units, "counterDate": day, "counterTime": time, "counterNotes": notes });
            ("countered", fields)
        }
    };
    fields["status"] = to.into();
    fields["respondedAt"] = answered["respondedAt"].clone();
    fields["respondedBy"] = answered["respondedBy"].clone();
    let units = match fields.get("capacityConfirmed") {
        Some(units) if !units.is_null() => units.clone(),
        _ => request["unitsRequested"].clone(),
    };
    let saved = change(app, &request, fields).await?;
    let event = Event {
        request: &request["id"],
        from: &request["status"],
        to,
        by: Some(&user.id),
        role: "partner",
        units,
        notes: &notes,
    };
    event.save(app).await?;
    let about = if matches!(to, "held" | "countered") {
        tour_title(app, &saved["tourId"]).await?
    } else {
        str(&partner["name"]).to_owned()
    };
    tell_authors(app, to, &about, &saved).await;
    Ok(saved)
}

async fn answer_counter(user: User, req: Req) -> Reply {
    let Some(accept) = req.field("accept").as_bool() else {
        return Err(failed(
            StatusCode::BAD_REQUEST,
            "accept (boolean) is required",
        ));
    };
    let app = &req.app;
    let request = find(app, req.param("request_id")).await?;
    may_manage(app, str(&request["tourId"]), &user).await?;
    if request["status"] != "countered" {
        return Err(ApiError::bad(format!(
            "Request is not awaiting a counter-offer response (currently {})",
            str(&request["status"])
        )));
    }
    let partner = db::find(
        &app.db,
        "business_partners",
        str(&request["businessPartnerId"]),
    )
    .await?;
    let partner = partner.unwrap_or_default();
    let offered = |counter: &str, asked: &str| match &request[counter] {
        Value::Null => request[asked].clone(),
        offer => offer.clone(),
    };
    let (to, fields) = if accept {
        let units = offered("counterUnits", "unitsRequested");
        let day = offered("counterDate", "serviceDate");
        let time = offered("counterTime", "serviceTime");
        let wanted = units.as_f64().unwrap_or(0.0);
        let kind = str(&partner["type"]);
        check_room(app, &request, kind, str(&day), &time, wanted, "accept").await?;
        let fields = json!({ "status": "held", "serviceDate": day, "serviceTime": time, "unitsRequested": units,
            "capacityConfirmed": units, "holdExpiresAt": hold_until() });
        ("held", fields)
    } else {
        let fields =
            json!({ "status": "declined", "capacityConfirmed": null, "holdExpiresAt": null });
        ("declined", fields)
    };
    let saved = change(app, &request, without_counter(fields)).await?;
    let notes = if accept {
        "Agency accepted counter-offer"
    } else {
        "Agency declined counter-offer"
    };
    let units = match &saved["capacityConfirmed"] {
        Value::Null => &saved["unitsRequested"],
        units => units,
    };
    let event = Event {
        request: &request["id"],
        from: &request["status"],
        to,
        by: Some(&user.id),
        role: "agency",
        units: units.clone(),
        notes: &notes.into(),
    };
    event.save(app).await?;
    if accept && !partner.is_null() {
        let title = tour_title(app, &saved["tourId"]).await?;
        tell(app, str(&partner["ownerId"]), "held", &title, &saved).await;
    }
    ok(saved, "Counter-offer response recorded successfully")
}

fn is_closed(request: &Value) -> bool {
    matches!(str(&request["status"]), "declined" | "expired")
}

/// What a request looks like when a business is asked afresh.
fn asked_again() -> Value {
    without_counter(
        json!({ "status": "pending", "capacityConfirmed": null, "holdExpiresAt": null,
        "respondByAt": respond_by(), "responseNotes": null }),
    )
}

async fn reopen(user: User, req: Req) -> Reply {
    let app = &req.app;
    let request = find(app, req.param("request_id")).await?;
    may_manage(app, str(&request["tourId"]), &user).await?;
    if !is_closed(&request) {
        return Err(ApiError::bad(format!(
            "Only a declined or expired request can be reopened (currently {})",
            str(&request["status"])
        )));
    }
    let saved = change(app, &request, asked_again()).await?;
    let event = Event {
        request: &request["id"],
        from: &request["status"],
        to: "pending",
        by: Some(&user.id),
        role: "agency",
        units: request["unitsRequested"].clone(),
        notes: &"Reopened by agency".into(),
    };
    event.save(app).await?;
    tell_partners(app, &[http::text(&request["id"])]).await;
    ok(saved, "Request reopened successfully")
}

async fn find_link(app: &App, id: &str) -> Result<Value, ApiError> {
    let link = db::find(&app.db, "tour_itinerary_partners", id).await?;
    link.ok_or(ApiError::NotFound("Itinerary partner link not found"))
}

async fn ask(user: User, req: Req) -> Reply {
    if !is_truthy(req.field("serviceDate")) {
        return Err(failed(StatusCode::BAD_REQUEST, "serviceDate is required"));
    }
    let request = ask_by_hand(&req.app, req.param("link_id"), &user, &req.body).await?;
    created(request, "Request sent successfully")
}

/// Asks a business for one date the seller chose: `serviceDate`, with `serviceTime` and
/// `serviceEndTime` if they matter.
pub async fn ask_by_hand(
    app: &App,
    link: &str,
    user: &User,
    when: &Value,
) -> Result<Value, ApiError> {
    let link = find_link(app, link).await?;
    if !is_truthy(&link["businessPartnerId"]) {
        return Err(ApiError::bad(
            "This day's partner is a free-typed name, not a registered business — link a real business first",
        ));
    }
    may_manage(app, str(&link["tourId"]), user).await?;
    let time = |name: &str| when[name].as_str().filter(|time| !time.is_empty());
    let day = http::text(&when["serviceDate"]);
    let taken: bool = sqlx::query_scalar(
        "select exists (select 1 from itinerary_partner_requests where tour_itinerary_partner_id = $1 \
         and service_date = $2::date and service_time is not distinct from $3)",
    )
    .bind(str(&link["id"]))
    .bind(&day)
    .bind(time("serviceTime"))
    .fetch_one(&app.db)
    .await?;
    if taken {
        return Err(ApiError::conflict(
            "A request already exists for this partner on this date",
        ));
    }
    let units = link["unitsRequested"].as_i64().unwrap_or(0);
    let fields = json!({
        "tourId": link["tourId"], "tourItineraryPartnerId": link["id"], "businessPartnerId": link["businessPartnerId"],
        "role": link["role"], "serviceDate": day, "serviceTime": time("serviceTime"), "serviceEndTime": time("serviceEndTime"),
        "headcount": units, "unitsRequested": units, "unitTypeId": link["unitTypeId"], "respondByAt": respond_by(),
    });
    let request = db::insert(&app.db, REQUESTS, &fields).await?;
    let event = Event {
        request: &request["id"],
        from: &Value::Null,
        to: "pending",
        by: Some(&user.id),
        role: "agency",
        units: units.into(),
        notes: &"Manually sent by agency".into(),
    };
    event.save(app).await?;
    tell_partners(app, &[http::text(&request["id"])]).await;
    Ok(request)
}

/// Gives a slot, and the requests still open for it, to another business.
async fn replace(user: User, req: Req) -> Reply {
    let (new, name) = (req.field("businessPartnerId"), req.field("name"));
    if !is_truthy(new) || !is_truthy(name) {
        return Err(failed(
            StatusCode::BAD_REQUEST,
            "businessPartnerId and name are required",
        ));
    }
    let done = replace_supplier(
        &req.app,
        req.param("link_id"),
        &user,
        &http::text(new),
        name,
    )
    .await?;
    ok(done, "Supplier replaced successfully")
}

pub async fn replace_supplier(
    app: &App,
    link: &str,
    user: &User,
    new: &str,
    name: &Value,
) -> Result<Value, ApiError> {
    let link = find_link(app, link).await?;
    may_manage(app, str(&link["tourId"]), user).await?;
    if link["businessPartnerId"] == new {
        return Err(ApiError::bad("Choose a different business"));
    }
    let partner = usable(
        app,
        new,
        "The replacement business is unknown or not available",
    )
    .await?;
    let (role, kind) = (str(&link["role"]), str(&partner["type"]));
    if !fits(role, kind) {
        return Err(ApiError::bad(format!(
            "A {kind} business can't fill the {role} slot"
        )));
    }
    let query = sqlx::query(
        "select * from itinerary_partner_requests where tour_itinerary_partner_id = $1 and status in ('pending', 'held', 'countered')",
    );
    let open = db::all(&app.db, query.bind(str(&link["id"]))).await?;
    // Coming dates they declined or never answered go along: usually why they are being replaced.
    let query = sqlx::query(
        "select * from itinerary_partner_requests where tour_itinerary_partner_id = $1 and status in ('declined', 'expired') \
         and business_partner_id <> $2 and service_date >= current_date",
    );
    let lost = db::all(&app.db, query.bind(str(&link["id"])).bind(new)).await?;
    for request in &open {
        let fields = json!({ "status": "declined", "capacityConfirmed": null, "holdExpiresAt": null, "responseNotes": "Replaced by agency" });
        change(app, request, without_counter(fields)).await?;
        let event = Event {
            request: &request["id"],
            from: &request["status"],
            to: "declined",
            by: Some(&user.id),
            role: "agency",
            units: 0.into(),
            notes: &"Replaced by agency".into(),
        };
        event.save(app).await?;
        let owner: Option<String> =
            sqlx::query_scalar("select owner_id from business_partners where id = $1")
                .bind(str(&request["businessPartnerId"]))
                .fetch_optional(&app.db)
                .await?;
        if let Some(owner) = owner {
            let title = tour_title(app, &link["tourId"]).await?;
            tell(app, &owner, "replaced", &title, request).await;
        }
    }
    let id = str(&link["id"]);
    let fields = json!({ "businessPartnerId": new, "name": name, "unitTypeId": null });
    db::update(&app.db, "tour_itinerary_partners", id, &fields).await?;
    // The tour's own itinerary names the supplier too. Left as it was, the page showed the old business and the next
    // save of the tour brought it back, deleting this link and its requests. An open day stays open.
    if link["openForAll"] != true {
        sqlx::query(
            "update tours set itinerary = ( \
               select jsonb_agg(case when d->>'id' = $2 and jsonb_typeof(d->'partners') = 'array' then jsonb_set(d, '{partners}', ( \
                 select coalesce(jsonb_agg(case when p->>'role' = $3 and coalesce(p->>'businessPartnerId', '') = coalesce($4, '') and (p ? 'businessPartnerId' or p->>'name' = $5) \
                   then (p - 'unitTypeId') || jsonb_build_object('businessPartnerId', $6::text, 'name', $7::text) else p end order by i), '[]'::jsonb) \
                 from jsonb_array_elements(d->'partners') with ordinality as partner(p, i))) \
                 else d end order by n) \
               from jsonb_array_elements(itinerary) with ordinality as day(d, n)) \
             where id = $1 and jsonb_typeof(itinerary) = 'array' and jsonb_array_length(itinerary) > 0",
        )
        .bind(str(&link["tourId"]))
        .bind(str(&link["dayId"]))
        .bind(role)
        .bind(link["businessPartnerId"].as_str())
        .bind(str(&link["name"]))
        .bind(new)
        .bind(http::text(name))
        .execute(&app.db)
        .await?;
        app.invalidate_tours(&[str(&link["tourId"]).to_owned()], None)
            .await;
    }
    for request in open.iter().chain(&lost) {
        if let Err(error) = hand_over(app, str(&request["id"]), user, new).await {
            tracing::error!(
                ?error,
                link = id,
                "supplier replaced, but a request was not passed on"
            );
        }
    }
    Ok(json!({ "tourItineraryPartnerId": id, "businessPartnerId": new, "name": name }))
}

/// An approved, active business, or `refusal`.
async fn usable(app: &App, id: &str, refusal: &'static str) -> Result<Value, ApiError> {
    db::find(&app.db, "business_partners", id)
        .await?
        .filter(|partner| partner["approvalStatus"] == "approved" && partner["isActive"] == true)
        .ok_or_else(|| ApiError::bad(refusal))
}

/// Asks another business instead of the one that said no or never answered.
pub async fn hand_over(app: &App, id: &str, user: &User, new: &str) -> Result<Value, ApiError> {
    let request = find(app, id).await?;
    may_manage(app, str(&request["tourId"]), user).await?;
    if !is_closed(&request) {
        return Err(ApiError::conflict(
            "Only a declined or expired request can be handed to another business",
        ));
    }
    if request["businessPartnerId"] == new {
        return Err(ApiError::bad("Choose a different business"));
    }
    usable(app, new, "That business is unknown or not available").await?;
    let taken: bool = sqlx::query_scalar(
        "select exists (select 1 from itinerary_partner_requests where tour_itinerary_partner_id = $1 \
         and business_partner_id = $2 and service_date = $3::date and id <> $4)",
    )
    .bind(str(&request["tourItineraryPartnerId"]))
    .bind(new)
    .bind(str(&request["serviceDate"]))
    .bind(id)
    .fetch_one(&app.db)
    .await?;
    if taken {
        return Err(ApiError::conflict(
            "That business already has a request for this date",
        ));
    }
    let mut fields = asked_again();
    fields["businessPartnerId"] = new.into();
    // It belongs to the previous business.
    fields["unitTypeId"] = Value::Null;
    change(app, &request, fields).await?;
    let event = Event {
        request: &request["id"],
        from: &request["status"],
        to: "pending",
        by: Some(&user.id),
        role: "agency",
        units: request["unitsRequested"].clone(),
        notes: &"Reassigned to another business by agency".into(),
    };
    event.save(app).await?;
    tell_partners(app, &[id.to_owned()]).await;
    Ok(json!({ "requestId": id, "businessPartnerId": new }))
}

/// Closes requests nobody answered in time and holds that ran out. Runs every 15 minutes.
pub async fn expire(app: &App) -> Result<(), ApiError> {
    let query = sqlx::query(
        "select * from itinerary_partner_requests where (status = 'held' and hold_expires_at < now()) \
         or (status in ('pending', 'countered') and respond_by_at < now())",
    );
    for request in db::all(&app.db, query).await? {
        let fields = json!({ "status": "expired", "capacityConfirmed": null, "holdExpiresAt": null, "respondByAt": null });
        // Refused when an answer came in just now: that one counts.
        if change(app, &request, without_counter(fields))
            .await
            .is_err()
        {
            continue;
        }
        let event = Event {
            request: &request["id"],
            from: &request["status"],
            to: "expired",
            by: None,
            role: "system",
            units: 0.into(),
            notes: &"Auto-expired: no response in time".into(),
        };
        event.save(app).await?;
        let title = tour_title(app, &request["tourId"]).await?;
        tell_authors(app, "expired", &title, &request).await;
    }
    Ok(())
}

// Overviews

async fn status(user: User, req: Req) -> Reply {
    let (app, tour) = (&req.app, req.param("tour_id"));
    may_manage(app, tour, &user).await?;
    let requests = sqlx::query(
        "select r.*, p.name as partner_name, p.type::text as partner_type, l.unit_type, \
           exists (select 1 from partner_deal_withdrawals w where w.request_id = r.id) as withdrew_after_confirm \
         from itinerary_partner_requests r join business_partners p on p.id = r.business_partner_id \
         left join tour_itinerary_partners l on l.id = r.tour_itinerary_partner_id and l.business_partner_id is not null \
         where r.tour_id = $1",
    );
    let events = sqlx::query(
        "select e.* from itinerary_request_events e join itinerary_partner_requests r on r.id = e.request_id \
         where r.tour_id = $1 order by e.created_at",
    );
    let mut items = db::all(&app.db, requests.bind(tour)).await?;
    let mut history: HashMap<String, Vec<Value>> = HashMap::new();
    for event in db::all(&app.db, events.bind(tour)).await? {
        let request = http::text(&event["requestId"]);
        history.entry(request).or_default().push(event);
    }
    for item in &mut items {
        let events = history.remove(str(&item["id"])).unwrap_or_default();
        item["events"] = events.into();
    }
    let asked: HashSet<String> = items
        .iter()
        .map(|item| http::text(&item["tourItineraryPartnerId"]))
        .collect();
    for link in links(app, tour).await? {
        if asked.contains(str(&link["id"])) {
            continue;
        }
        items.push(json!({
            "id": null, "tourId": tour, "tourItineraryPartnerId": link["id"], "businessPartnerId": link["businessPartnerId"],
            "role": link["role"], "serviceDate": null, "serviceTime": null, "headcount": 0,
            "unitsRequested": link["unitsRequested"].as_i64().unwrap_or(0), "unitType": link["unitType"], "status": null,
            "partnerName": link["partnerName"], "partnerType": link["partnerType"], "events": [],
        }));
    }
    ok(items, "Logistics status retrieved successfully")
}

/// A traveller's trip day by day, with who looks after them.
pub async fn timeline(app: &App, booking: &str, user: &User) -> Result<Value, ApiError> {
    let booking = db::find(&app.db, "bookings", booking).await?;
    let booking = booking.ok_or(ApiError::NotFound("Booking not found"))?;
    if !user.is_admin() && booking["userId"] != user.id.as_str() {
        return Err(ApiError::forbidden(
            "You do not have access to this booking",
        ));
    }
    let tour_id = str(&booking["tourId"]);
    let query = sqlx::query("select itinerary from tours where id = $1").bind(tour_id);
    let tour = db::first(&app.db, query).await?;
    let tour = tour.ok_or(ApiError::NotFound("Tour not found"))?;
    let start = date(str(&booking["departureDate"])).unwrap_or_default();
    let links = links(app, tour_id).await?;
    let days = tour["itinerary"].as_array().map_or(&[][..], Vec::as_slice);
    let dates: Vec<NaiveDate> = (0i64..)
        .take(days.len())
        .map(|day| after(start, day))
        .collect();
    let query = sqlx::query(
        "select * from itinerary_partner_requests where tour_id = $1 and service_date = any($2)",
    );
    let requests = db::all(&app.db, query.bind(tour_id).bind(&dates)).await?;

    let shown = days.iter().zip(&dates).enumerate().map(|(index, (day, date))| {
        let date = date.to_string();
        let partners = links.iter().filter(|link| is_truthy(&day["id"]) && link["dayId"] == day["id"]);
        let partners: Vec<Value> = partners
            .map(|link| {
                let request = requests
                    .iter()
                    .rfind(|row| row["tourItineraryPartnerId"] == link["id"] && row["serviceDate"] == date.as_str())
                    .unwrap_or(&Value::Null);
                let status = if request.is_null() { "unscheduled" } else { str(&request["status"]) };
                json!({
                    "role": link["role"], "businessPartnerId": link["businessPartnerId"], "businessPartnerName": link["partnerName"],
                    "unitType": link["unitType"], "status": status, "serviceTime": request["serviceTime"],
                    "serviceEndTime": request["serviceEndTime"], "holdExpiresAt": request["holdExpiresAt"], "respondByAt": request["respondByAt"],
                })
            })
            .collect();
        let text = |name: &str| if day[name].is_null() { json!("") } else { day[name].clone() };
        json!({ "dayId": day["id"], "dayIndex": index, "date": date, "title": text("title"),
            "description": text("description"), "destination": day["destination"], "partners": partners })
    });
    Ok(shown.collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_planned_dates_are_fixed() {
        let tour = json!({ "tourDates": { "scheduleType": "multiple", "departures": [
            { "dateRange": { "from": "2027-03-01T00:00:00.000Z" }, "capacity": 4 }, { "dateRange": { "from": "" } }, null] } });
        let found = departures(&tour["tourDates"]);
        assert_eq!(found.len(), 1);
        assert_eq!(found[0].capacity, Some(4.0));
        assert!(is_fixed(&tour, date("2027-03-01T18:00:00Z").unwrap()));
        assert!(!is_fixed(&tour, date("2027-03-02").unwrap()));
        assert!(
            departures(
                &json!({ "scheduleType": "flexible", "defaultDateRange": { "from": "2027-03-01" } })
            )
            .is_empty()
        );
    }

    #[test]
    fn a_day_gives_its_place_in_the_trip_and_its_times() {
        let itinerary = json!([{ "id": "a" }, { "id": "b", "partners": [{ "role": "guide", "time": "09:00", "endTime": "" }] }]);
        let (index, day) = day_of(&itinerary, &json!("b")).unwrap();
        assert_eq!(index, 1);
        assert_eq!(
            window(day, &json!("guide")),
            (Some("09:00".to_owned()), None)
        );
        assert!(day_of(&itinerary, &json!("c")).is_none());
        assert_eq!(
            after(date("2027-02-28").unwrap(), index).to_string(),
            "2027-03-01"
        );
    }
}
