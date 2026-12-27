//! `/operations/epg`: every departure of a set of tours as a row on a calendar, with its days, guests
//! and supplier trouble. A business sees the same rows, cut down to its own services.

use std::{
    cmp::Ordering,
    collections::{BTreeSet, HashSet},
    sync::LazyLock,
};

use chrono::{Datelike, Days, Months, NaiveDate, Utc};
use regex::Regex;
use serde_json::{Value, json};
use sqlx::AssertSqlSafe;

use crate::{
    app::App,
    auth::User,
    db,
    http::{Reply, Req, ok},
    json::{is_truthy, number, str},
    reply::ApiError,
};

/// Days loaded around the window, so a tour that starts before it still shows.
const MARGIN: u64 = 75;
const MAX_DAYS: i64 = 120;
const MAX_REPEATS: usize = 120;
const MAX_ROWS: usize = 400;
const STATUSES: [&str; 9] = [
    "all",
    "running",
    "upcoming",
    "starting-today",
    "ending-today",
    "completed",
    "cancelled",
    "delayed",
    "attention",
];

const TOURS: &str = "select t.id, t.title, t.code, t.tour_status, t.max_size, t.itinerary, t.tour_dates, d.name as destination \
    from tours t left join global_destinations d on d.id = t.destination_id where t.tour_status in ('Published', 'Archived')";
const REQUESTS: &str = "select r.id, r.tour_id, r.status, r.role, p.id as partner_id, p.name as partner_name, r.service_date, \
      r.service_time, r.service_end_time, r.headcount, r.units_requested, r.capacity_confirmed, u.name as unit_type, \
      r.source_departure_date::date as source_departure_date, r.counter_date \
    from itinerary_partner_requests r join business_partners p on p.id = r.business_partner_id \
    left join business_partner_unit_types u on u.id = r.unit_type_id";

struct Window<'a> {
    from: NaiveDate,
    to: NaiveDate,
    today: NaiveDate,
    status: &'a str,
    q: Option<String>,
    destination: Option<&'a str>,
    guide: Option<&'a str>,
    transport: Option<&'a str>,
}

impl<'a> Window<'a> {
    fn read(req: &'a Req) -> Result<Self, ApiError> {
        let text = |name| {
            let text = req.query.text(name).map(str::trim);
            text.filter(|text| !text.is_empty())
        };
        let day = |name: &'static str, otherwise: NaiveDate| match text(name) {
            None => Ok(otherwise),
            Some(day) => {
                exact_day(day).ok_or_else(|| ApiError::bad(format!("{name} must be YYYY-MM-DD")))
            }
        };
        let today = day("today", Utc::now().date_naive())?;
        let from = day("from", later(today, -1))?;
        let to = day("to", later(today, 13))?;
        if from > to {
            return Err(ApiError::bad("from must be on or before to"));
        }
        if (to - from).num_days() + 1 > MAX_DAYS {
            return Err(ApiError::bad(format!(
                "Date window cannot exceed {MAX_DAYS} days"
            )));
        }
        let status = req.query.text("status").unwrap_or("all");
        Ok(Self {
            from,
            to,
            today,
            status: if STATUSES.contains(&status) {
                status
            } else {
                "all"
            },
            q: text("q").map(str::to_lowercase),
            destination: text("destination"),
            guide: text("guide"),
            transport: text("transport"),
        })
    }
}

fn exact_day(text: &str) -> Option<NaiveDate> {
    (text.len() == 10)
        .then(|| NaiveDate::parse_from_str(text, "%Y-%m-%d").ok())
        .flatten()
}

/// The day a stored date or time starts with.
fn day_in(value: &Value) -> Option<NaiveDate> {
    exact_day(value.as_str()?.get(..10)?)
}

/// `days` after `day`, or `day` itself past the end of the calendar.
fn later(day: NaiveDate, days: i64) -> NaiveDate {
    let by = Days::new(days.unsigned_abs());
    let moved = if days < 0 {
        day.checked_sub_days(by)
    } else {
        day.checked_add_days(by)
    };
    moved.unwrap_or(day)
}

pub async fn show(user: User, req: Req) -> Reply {
    user.allow(&[
        "admin",
        "seller",
        "hotel",
        "guesthouse",
        "restaurant",
        "guide",
        "transport",
    ])?;
    let window = Window::read(&req)?;
    let sells = user.is_admin() || user.role == "seller";
    if req.query.text("scope") == Some("partner") || !sells {
        return of_business(&req.app, &user, &window).await;
    }
    let app = &req.app;
    let tours = format!(
        "{TOURS} and ($1 or t.id in (select tour_id from tour_authors where user_id = $2))"
    );
    let query = sqlx::query(AssertSqlSafe(tours))
        .bind(user.is_admin())
        .bind(&user.id);
    let tours = db::all(&app.db, query).await?;
    let requests =
        format!("{REQUESTS} where r.tour_id = any($1) and r.service_date between $2 and $3");
    let ids: Vec<&str> = tours.iter().map(|tour| str(&tour["id"])).collect();
    let query = sqlx::query(AssertSqlSafe(requests))
        .bind(&ids)
        .bind(before(&window))
        .bind(later(window.to, 75));
    let (bookings, requests) = tokio::try_join!(bookings(app, &ids, &window), async {
        Ok(db::all(&app.db, query).await?)
    })?;
    let mut rows = project(&tours, &bookings, &requests, &window, false);
    rows["scope"] = "all".into();
    ok(rows, "Tour timeline retrieved successfully")
}

fn before(window: &Window<'_>) -> NaiveDate {
    window
        .from
        .checked_sub_days(Days::new(MARGIN))
        .unwrap_or(window.from)
}

async fn of_business(app: &App, user: &User, window: &Window<'_>) -> Reply {
    let query = sqlx::query("select id, name, type from business_partners where owner_id = $1");
    let partners = db::all(&app.db, query.bind(&user.id)).await?;
    let requests = format!("{REQUESTS} where p.owner_id = $1 and r.service_date between $2 and $3");
    let query = sqlx::query(AssertSqlSafe(requests))
        .bind(&user.id)
        .bind(before(window))
        .bind(later(window.to, 75));
    let requests = db::all(&app.db, query).await?;
    let ids: Vec<&str> = requests
        .iter()
        .map(|request| str(&request["tourId"]))
        .collect();
    let tours = format!("{TOURS} and t.id = any($1)");
    let query = sqlx::query(AssertSqlSafe(tours)).bind(&ids);
    let (tours, bookings) = tokio::try_join!(
        async { Ok(db::all(&app.db, query).await?) },
        bookings(app, &ids, window)
    )?;
    let mut rows = project(&tours, &bookings, &requests, window, true);
    rows["scope"] = "partner".into();
    rows["partners"] = partners.into();
    ok(rows, "Partner operations retrieved successfully")
}

/// Bookings and travellers per tour, day and status.
async fn bookings(app: &App, tours: &[&str], window: &Window<'_>) -> Result<Vec<Value>, ApiError> {
    let query = sqlx::query(
        "select tour_id, departure_date::date as departure_date, status, count(*) as bookings, \
           coalesce(sum(coalesce((participants->>'adults')::int, 0) + coalesce((participants->>'children')::int, 0) \
             + coalesce((participants->>'infants')::int, 0)), 0)::int as pax \
         from bookings where tour_id = any($1) and departure_date::date between $2 and $3 \
         group by tour_id, departure_date::date, status",
    );
    let query = query.bind(tours).bind(before(window)).bind(window.to);
    Ok(db::all(&app.db, query).await?)
}

/// One planned start of a tour.
struct Start {
    key: String,
    label: String,
    day: NaiveDate,
    capacity: Value,
}

struct Row {
    body: Value,
    start: NaiveDate,
    end: NaiveDate,
    cancelled: bool,
    attention: bool,
    delayed: bool,
    title: String,
    guides: Vec<String>,
    transports: Vec<String>,
    destinations: Vec<String>,
    search: String,
}

impl Row {
    fn is(&self, status: &str, today: NaiveDate) -> bool {
        match status {
            "all" => true,
            "cancelled" => self.cancelled,
            _ if self.cancelled => false,
            "running" => self.start <= today && today <= self.end,
            "upcoming" => self.start > today,
            "starting-today" => self.start == today,
            "ending-today" => self.end == today,
            "completed" => self.end < today,
            "delayed" => self.delayed,
            _ => self.attention,
        }
    }

    /// What needs someone now comes first.
    fn rank(&self, today: NaiveDate) -> u8 {
        let running = self.is("running", today);
        match () {
            () if running && (self.attention || self.delayed) => 0,
            () if running => 1,
            () if self.is("upcoming", today) => 3,
            () if self.cancelled => 5,
            () => 4,
        }
    }
}

/// With `own`, `requests` are one owner's: only their departures and services are shown.
fn project(
    tours: &[Value],
    bookings: &[Value],
    requests: &[Value],
    window: &Window<'_>,
    own: bool,
) -> Value {
    let mut rows = Vec::new();
    for tour in tours {
        let bookings: Vec<&Value> = of(bookings, tour).collect();
        let requests: Vec<&Value> = of(requests, tour).collect();
        let plan: Vec<&Value> = tour["itinerary"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|day| day.is_object())
            .collect();
        let length = match plan.len() {
            0 => tour["tourDates"]["days"]
                .as_f64()
                .filter(|days| *days != 0.0),
            #[expect(clippy::cast_precision_loss, reason = "a tour has few days")]
            days => Some(days as f64),
        };
        let length = length.unwrap_or(1.0).max(1.0);
        let mut starts = planned(&tour["tourDates"], length, window);
        let mut seen: HashSet<NaiveDate> = starts.iter().map(|start| start.day).collect();
        for day in bookings.iter().filter_map(|b| day_in(&b["departureDate"])) {
            if seen.insert(day) {
                starts.push(Start {
                    key: format!("booked:{day}"),
                    label: "Booked departure".to_owned(),
                    day,
                    capacity: Value::Null,
                });
            }
        }
        for start in starts {
            let end = last_day(start.day, length);
            if start.day > window.to || end < window.from {
                continue;
            }
            let linked: Vec<&Value> = requests
                .iter()
                .copied()
                .filter(|request| belongs(request, start.day, end))
                .collect();
            if own && linked.is_empty() {
                continue;
            }
            let booked = bookings
                .iter()
                .copied()
                .filter(|booking| day_in(&booking["departureDate"]) == Some(start.day));
            rows.push(row(
                tour, &plan, &start, end, length, booked, &linked, window, own,
            ));
        }
    }

    if let Some(q) = &window.q {
        rows.retain(|row| row.search.contains(q));
    }
    let facet = |names: fn(&Row) -> &Vec<String>| -> Vec<&String> {
        let mut names: Vec<&String> = rows
            .iter()
            .flat_map(names)
            .collect::<BTreeSet<_>>()
            .into_iter()
            .collect();
        names.sort_by(|a, b| by_name(a, b));
        names
    };
    let facets = json!({
        "destinations": facet(|row| &row.destinations),
        "guides": facet(|row| &row.guides),
        "transports": facet(|row| &row.transports),
    });
    let has = |names: &[String], wanted: Option<&str>| {
        wanted.is_none_or(|wanted| names.iter().any(|name| name == wanted))
    };
    rows.retain(|row| {
        has(&row.destinations, window.destination)
            && has(&row.guides, window.guide)
            && has(&row.transports, window.transport)
    });
    let today = window.today;
    let counts: serde_json::Map<String, Value> = STATUSES
        .iter()
        .map(|status| {
            let count = rows.iter().filter(|row| row.is(status, today)).count();
            ((*status).to_owned(), count.into())
        })
        .collect();
    rows.retain(|row| row.is(window.status, today));
    rows.sort_by(|a, b| {
        a.rank(today)
            .cmp(&b.rank(today))
            .then(a.start.cmp(&b.start))
            .then_with(|| by_name(&a.title, &b.title))
    });
    let matched = rows.len();
    let dates: Vec<NaiveDate> = window
        .from
        .iter_days()
        .take_while(|day| *day <= window.to)
        .collect();
    let departures: Vec<Value> = rows
        .into_iter()
        .take(MAX_ROWS)
        .map(|row| row.body)
        .collect();
    json!({
        "from": window.from, "to": window.to, "today": today, "dates": dates,
        "truncated": matched > MAX_ROWS, "totalMatched": matched,
        "counts": counts, "facets": facets, "departures": departures,
    })
}

fn of<'a>(rows: &'a [Value], tour: &'a Value) -> impl Iterator<Item = &'a Value> {
    rows.iter().filter(|row| row["tourId"] == tour["id"])
}

/// Alphabetical as people read it: case only decides between otherwise equal names.
fn by_name(a: &str, b: &str) -> Ordering {
    a.to_lowercase()
        .cmp(&b.to_lowercase())
        .then_with(|| b.cmp(a))
}

fn last_day(start: NaiveDate, length: f64) -> NaiveDate {
    #[expect(clippy::cast_possible_truncation, reason = "a tour has few days")]
    later(start, length as i64 - 1)
}

fn belongs(request: &Value, start: NaiveDate, end: NaiveDate) -> bool {
    match day_in(&request["sourceDepartureDate"]) {
        Some(day) => day == start,
        None => day_in(&request["serviceDate"]).is_some_and(|day| start <= day && day <= end),
    }
}

#[expect(clippy::too_many_arguments, reason = "one caller, a few lines away")]
fn row<'a>(
    tour: &Value,
    plan: &[&Value],
    start: &Start,
    end: NaiveDate,
    length: f64,
    booked: impl Iterator<Item = &'a Value>,
    requests: &[&Value],
    window: &Window<'_>,
    own: bool,
) -> Row {
    let count = |value: &Value| value.as_i64().unwrap_or(0);
    let (mut guests, mut bookings, mut dropped) = (0, 0, 0);
    for booking in booked {
        if booking["status"] == "cancelled" {
            dropped += count(&booking["bookings"]);
        } else {
            guests += count(&booking["pax"]);
            bookings += count(&booking["bookings"]);
        }
    }
    let days: Vec<Value> = plan
        .iter()
        .enumerate()
        .map(|(index, day)| {
            let date = later(start.day, i64::try_from(index).unwrap_or(0));
            let today: Vec<&Value> = requests
                .iter()
                .copied()
                .filter(|request| day_in(&request["serviceDate"]) == Some(date))
                .collect();
            itinerary_day(day, index, date, &today, own)
        })
        .collect();
    let any = |statuses: &[&str]| {
        requests
            .iter()
            .any(|request| statuses.contains(&str(&request["status"])))
    };
    let cancelled = dropped > 0 && bookings == 0;
    let (attention, delayed) = (any(&["declined", "expired"]), any(&["countered"]));
    let today = window.today;
    let status = match () {
        () if cancelled => "cancelled",
        () if attention => "attention",
        () if delayed => "delayed",
        () if today < start.day => "upcoming",
        () if today > end => "completed",
        () => "running",
    };
    let issues: Vec<String> = requests
        .iter()
        .filter(|request| ["declined", "expired", "countered"].contains(&str(&request["status"])))
        .take(3)
        .map(|request| {
            let role = match str(&request["role"]) {
                "transport" => "Transport",
                "accommodation" => "Hotel",
                "guide" => "Guide",
                "meals" => "Meals",
                "other" => "Activity",
                role => role,
            };
            let who = str(&request["partnerName"]);
            let who = if who.is_empty() {
                String::new()
            } else {
                format!(": {who}")
            };
            format!("{role} {}{who}", str(&request["status"]))
        })
        .collect();
    let current = (start.day <= today && today <= end).then(|| (today - start.day).num_days() + 1);
    let stop = |number: Option<i64>| {
        let index = number.and_then(|number| usize::try_from(number).ok());
        index.and_then(|index| days.get(index)).cloned()
    };
    let today_stop = stop(current.map(|day| day - 1));
    let next_stop = stop(current.or((today < start.day).then_some(0)));
    let names = |first: &Value, field: &str| {
        let mut names: Vec<String> = Vec::new();
        for name in std::iter::once(first).chain(days.iter().map(|day| &day[field])) {
            let name = str(name);
            if !name.is_empty() && !names.iter().any(|known| known == name) {
                names.push(name.to_owned());
            }
        }
        names
    };
    let guides = names(&Value::Null, "guide");
    let transports = names(&Value::Null, "transport");
    let destinations = names(&tour["destination"], "destination");
    let guide = today_stop
        .as_ref()
        .and_then(|stop| stop["guide"].as_str())
        .or(guides.first().map(String::as_str));

    let first = [
        str(&tour["title"]),
        str(&tour["code"]),
        &start.label,
        str(&tour["destination"]),
    ];
    let lists = [&destinations, &guides, &transports];
    let search: Vec<&str> = first
        .into_iter()
        .chain(lists.into_iter().flatten().map(String::as_str))
        .chain(days.iter().map(|day| str(&day["activity"])))
        .collect();
    let search = search.join(" ").to_lowercase();
    let capacity = if start.capacity.is_null() {
        &tour["maxSize"]
    } else {
        &start.capacity
    };
    let shown: Vec<&Value> = days
        .iter()
        .filter(|day| {
            day_in(&day["date"]).is_some_and(|day| window.from <= day && day <= window.to)
        })
        .collect();
    let body = json!({
        "id": format!("{}:{}", str(&tour["id"]), start.key), "tourId": tour["id"], "title": tour["title"], "code": tour["code"],
        "departureLabel": start.label, "destination": tour["destination"], "startDate": start.day, "endDate": end,
        "totalDays": number(length), "guestCount": guests, "bookingCount": bookings, "capacity": capacity, "status": status,
        "needsAttention": attention, "delayed": delayed, "cancelled": cancelled, "currentDay": current, "guideName": guide,
        "todayStop": today_stop, "nextStop": next_stop, "issues": issues, "days": shown,
    });
    Row {
        body,
        start: start.day,
        end,
        cancelled,
        attention,
        delayed,
        title: str(&tour["title"]).to_owned(),
        guides,
        transports,
        destinations,
        search,
    }
}

fn itinerary_day(
    day: &Value,
    index: usize,
    date: NaiveDate,
    requests: &[&Value],
    own: bool,
) -> Value {
    let trimmed = |value: &Value| str(value).trim().to_owned();
    // A business is not shown the other suppliers.
    let partners = if own { &Value::Null } else { &day["partners"] };
    let partner = |role: &str| {
        let mut all = partners.as_array().into_iter().flatten();
        let found = all.find(|p| p["role"] == role && !str(&p["name"]).trim().is_empty())?;
        Some((trimmed(&found["name"]), trimmed(&found["unitType"])))
    };
    let (transport, other) = (partner("transport"), partner("other"));
    let vehicle = transport
        .as_ref()
        .map(|(_, unit)| unit)
        .filter(|unit| !unit.is_empty());
    let (title, place) = (trimmed(&day["title"]), trimmed(&day["destination"]));
    let place = if place.is_empty() {
        title.clone()
    } else {
        place
    };
    let other = other.map(|(name, _)| name);
    let activity = if !title.is_empty() && title != place {
        Some(&title)
    } else {
        other.as_ref()
    };
    let (carrier, unit) = transport.clone().unwrap_or_default();
    let words = format!(
        "{carrier} {unit} {title} {}",
        other.as_deref().unwrap_or_default()
    );
    let mut shown = json!({
        "index": index, "dayNumber": index + 1, "date": date, "title": title, "destination": place,
        "accommodation": partner("accommodation").map(|(name, _)| name), "guide": partner("guide").map(|(name, _)| name),
        "transport": transport.as_ref().map(|(name, _)| name), "vehicle": vehicle, "activity": activity,
        "transportKind": transport_kind(&words, transport.is_some()),
    });
    if let Some(id) = day["id"].as_str().filter(|id| !id.is_empty()) {
        shown["dayId"] = id.into();
    }
    let issues: Vec<Value> = requests
        .iter()
        .filter(|request| {
            ["declined", "expired", "countered", "pending"].contains(&str(&request["status"]))
        })
        .map(|request| json!({ "role": request["role"], "status": request["status"], "partnerName": request["partnerName"] }))
        .collect();
    if !issues.is_empty() {
        shown["issues"] = issues.into();
    }
    if own && !requests.is_empty() {
        let service = |request: &&Value| {
            json!({
                "requestId": request["id"], "partnerId": request["partnerId"], "partnerName": request["partnerName"],
                "role": request["role"], "status": request["status"],
                "serviceTime": request["serviceTime"], "serviceEndTime": request["serviceEndTime"],
                "headcount": request["headcount"], "unitsRequested": request["unitsRequested"],
                "capacityConfirmed": request["capacityConfirmed"], "unitType": request["unitType"],
                "counterDate": request["counterDate"],
            })
        };
        shown["services"] = requests.iter().map(service).collect::<Vec<_>>().into();
    }
    shown
}

fn transport_kind(words: &str, has_transport: bool) -> Option<&'static str> {
    static KINDS: LazyLock<[(Regex, &str); 5]> = LazyLock::new(|| {
        [
            (r"heli|flight|\bfly\b|plane|airport", "flight"),
            ("safari|elephant", "safari"),
            ("boat|canoe|raft|ferry", "boat"),
            (r"trek|hike|\bwalk\b|on foot", "trek"),
            (
                r"bus|coach|jeep|van|\bcar\b|4x4|taxi|drive|transfer|hiace",
                "road",
            ),
        ]
        .map(|(words, kind)| (Regex::new(words).expect("the pattern is valid"), kind))
    });
    let words = words.to_lowercase();
    let found = KINDS.iter().find(|(pattern, _)| pattern.is_match(&words));
    found
        .map(|(_, kind)| *kind)
        .or(has_transport.then_some("road"))
}

fn planned(dates: &Value, length: f64, window: &Window<'_>) -> Vec<Start> {
    let schedule = str(&dates["scheduleType"]);
    let mut starts = Vec::new();
    if schedule == "multiple" {
        for departure in dates["departures"].as_array().into_iter().flatten() {
            let Some(first) = day_in(&departure["dateRange"]["from"]) else {
                continue;
            };
            let label = str(&departure["label"]).trim();
            let label = if label.is_empty() { "Departure" } else { label };
            let id = departure["id"].as_str().filter(|id| !id.is_empty());
            let id = id.map_or_else(|| first.to_string(), str::to_owned);
            for day in repeats(
                first,
                departure,
                is_truthy(&departure["isRecurring"]),
                length,
                window,
            ) {
                starts.push(Start {
                    key: format!("{id}:{day}"),
                    label: label.to_owned(),
                    day,
                    capacity: if departure["capacity"].is_number() {
                        departure["capacity"].clone()
                    } else {
                        Value::Null
                    },
                });
            }
        }
    } else if matches!(schedule, "fixed" | "recurring") {
        let range = ["defaultDateRange", "dateRange"]
            .iter()
            .map(|name| &dates[*name])
            .find(|range| range.is_object());
        let Some(first) = range.and_then(|range| day_in(&range["from"])) else {
            return starts;
        };
        let recurring = schedule == "recurring" || is_truthy(&dates["isRecurring"]);
        for day in repeats(first, dates, recurring, length, window) {
            starts.push(Start {
                key: format!("fixed:{day}"),
                label: "Fixed departure".to_owned(),
                day,
                capacity: Value::Null,
            });
        }
    }
    starts
}

/// The starts that touch the window. One that doesn't repeat is returned as it is.
fn repeats(
    first: NaiveDate,
    rule: &Value,
    recurring: bool,
    length: f64,
    window: &Window<'_>,
) -> Vec<NaiveDate> {
    let pattern = str(&rule["recurrencePattern"]);
    let until = day_in(&rule["recurrenceEndDate"]);
    let (true, false, Some(until)) = (recurring, pattern.is_empty(), until) else {
        return vec![first];
    };
    #[expect(clippy::cast_possible_truncation, reason = "an odd interval saturates")]
    let step = (rule["recurrenceInterval"].as_f64().unwrap_or(1.0) as i64).max(1);
    let until = until.max(first);
    let touches = |day: NaiveDate| last_day(day, length) >= window.from && day <= window.to;
    let mut starts = Vec::new();
    let mut day = near(first, last_day(window.from, -length), pattern, step);
    while day <= until && day <= window.to && starts.len() < MAX_REPEATS {
        if touches(day) {
            starts.push(day);
        }
        match next(day, pattern, step) {
            Some(next) if next > day => day = next,
            _ => break,
        }
    }
    if starts.is_empty() && touches(first) {
        starts.push(first);
    }
    starts
}

/// The last start before `target`, for the patterns that count days: an old daily tour has thousands.
fn near(first: NaiveDate, target: NaiveDate, pattern: &str, step: i64) -> NaiveDate {
    let every = match pattern {
        "daily" => 1,
        "weekly" => 7,
        "biweekly" => 14,
        _ => return first,
    };
    let Some(every) = step.checked_mul(every) else {
        return first;
    };
    let gap = (target - first).num_days();
    if gap <= 0 {
        return first;
    }
    later(first, gap / every * every)
}

/// 31 January and one month is 3 March, as JavaScript counts.
pub fn months_after(day: NaiveDate, months: u32) -> Option<NaiveDate> {
    day.with_day(1)?
        .checked_add_months(Months::new(months))?
        .checked_add_days(Days::new(u64::from(day.day0())))
}

fn next(day: NaiveDate, pattern: &str, step: i64) -> Option<NaiveDate> {
    let days = |days: i64| {
        let days = u64::try_from(days.checked_mul(step)?).ok()?;
        day.checked_add_days(Days::new(days))
    };
    let months = |months: i64| months_after(day, u32::try_from(months.checked_mul(step)?).ok()?);
    match pattern {
        "daily" => days(1),
        "weekly" => days(7),
        "biweekly" => days(14),
        "monthly" => months(1),
        "quarterly" => months(3),
        "yearly" => months(12),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn day(text: &str) -> NaiveDate {
        exact_day(text).unwrap()
    }

    fn window() -> Window<'static> {
        Window {
            from: day("2027-06-01"),
            to: day("2027-06-30"),
            today: day("2027-06-02"),
            status: "all",
            q: None,
            destination: None,
            guide: None,
            transport: None,
        }
    }

    #[test]
    fn repeating_starts_stop_at_their_end_and_the_window() {
        let rule = json!({ "recurrencePattern": "weekly", "recurrenceEndDate": "2027-06-20" });
        let starts = repeats(day("2027-05-25"), &rule, true, 2.0, &window());
        assert_eq!(starts, ["2027-06-01", "2027-06-08", "2027-06-15"].map(day));
        assert_eq!(
            next(day("2027-01-31"), "monthly", 1),
            Some(day("2027-03-03"))
        );
    }

    #[test]
    fn an_old_repeating_tour_still_shows() {
        for (pattern, first, count) in [
            ("daily", "2020-01-01", 31),
            ("weekly", "2020-01-01", 5),
            ("monthly", "2010-06-15", 1),
        ] {
            let rule = json!({ "recurrencePattern": pattern, "recurrenceEndDate": "2030-01-01" });
            let starts = repeats(day(first), &rule, true, 2.0, &window());
            assert_eq!(starts.len(), count, "{pattern}: {starts:?}");
            assert!(starts.iter().all(|start| *start >= day("2027-05-31")));
        }
    }

    #[test]
    fn a_running_departure_with_a_refusal_needs_attention() {
        let tours = [json!({
            "id": "t", "title": "Trek", "code": "T", "maxSize": 8, "destination": "Pokhara",
            "tourDates": { "scheduleType": "fixed", "dateRange": { "from": "2027-06-01" } },
            "itinerary": [{ "id": "a", "title": "Drive in" }, { "id": "b", "title": "Walk", "partners": [{ "role": "guide", "name": "Pema" }] }],
        })];
        let bookings = [
            json!({ "tourId": "t", "departureDate": "2027-06-01", "status": "confirmed", "bookings": 1, "pax": 3 }),
        ];
        let requests = [
            json!({ "id": "r", "tourId": "t", "status": "declined", "role": "guide", "partnerName": "Pema", "serviceDate": "2027-06-02" }),
        ];
        let shown = project(&tours, &bookings, &requests, &window(), false);
        let row = &shown["departures"][0];
        assert_eq!(row["status"], "attention");
        assert_eq!(row["guestCount"], 3);
        assert_eq!(row["currentDay"], 2);
        assert_eq!(row["todayStop"]["transportKind"], "trek");
        assert_eq!(row["issues"], json!(["Guide declined: Pema"]));
        assert_eq!(shown["counts"]["running"], 1);

        let own = project(&tours, &bookings, &requests, &window(), true);
        assert_eq!(own["departures"][0]["guideName"], Value::Null);
        assert_eq!(
            own["departures"][0]["todayStop"]["services"][0]["requestId"],
            "r"
        );
    }
}
