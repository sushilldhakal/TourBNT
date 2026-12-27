//! Itinerary slots left open for any business: who may apply, who is chosen, and what happens when a
//! chosen business pulls out of a confirmed deal.

use std::collections::{HashMap, HashSet};

use chrono::{DateTime, Utc};
use serde_json::{Value, json};
use sqlx::AssertSqlSafe;

use crate::{
    app::App,
    auth::User,
    db,
    http::{self, Reply, Req, created, invalid, iso, ok},
    json::{is_truthy, str},
    partners,
    reply::ApiError,
    suppliers::{self, Event, LIVE, TAKEN, after, day_of, departures, fits, window},
};

const APPLICATIONS: &str = "itinerary_slot_applications";
/// Most dates looked at per slot.
const MOST_DATES: usize = 80;
const HOLD: &str = "insufficient_withdrawal_evidence";
const ENOUGH: &str = "This confirmed deal was cancelled after it was already approved. The explanation is on file. Cancelling another approved deal without a full explanation will put this account back on pending approval.";
const NOT_ENOUGH: &str = "There is not enough evidence for cancelling a deal that was already approved. This account is now pending approval and stays that way until a fuller explanation is provided.";

/// Whether an explanation says enough: 8 words and 80 characters.
fn is_enough(explanation: &str) -> bool {
    let words: Vec<&str> = explanation.split_whitespace().collect();
    words.len() >= 8 && words.join(" ").encode_utf16().count() >= 80
}

fn warning(enough: bool) -> &'static str {
    if enough { ENOUGH } else { NOT_ENOUGH }
}

/// A date on which a slot needs someone.
struct Slot {
    day: String,
    departure: DateTime<Utc>,
    start: Option<String>,
    end: Option<String>,
}

/// The coming dates of a link's slot, from a row with the link and its tour's `itinerary` and `tourDates`.
fn slots(link: &Value, tour: &Value, most: usize) -> Vec<Slot> {
    let Some((index, day)) = day_of(&tour["itinerary"], &link["dayId"]) else {
        return Vec::new();
    };
    let (start, end) = window(day, &link["role"]);
    let today = Utc::now().date_naive();
    departures(&tour["tourDates"])
        .into_iter()
        .map(|departure| (after(departure.start, index), departure.start))
        .filter(|(day, _)| *day >= today)
        .take(most)
        .map(|(day, departure)| Slot {
            day: day.to_string(),
            departure,
            start: start.clone(),
            end: end.clone(),
        })
        .collect()
}

fn day_label(tour: &Value, id: &Value) -> String {
    let Some((_, day)) = day_of(&tour["itinerary"], id) else {
        return String::new();
    };
    let parts = [&day["day"], &day["title"]]
        .into_iter()
        .filter(|part| is_truthy(part));
    parts.map(http::text).collect::<Vec<_>>().join(" — ")
}

/// What a business already has on some days.
enum Diary {
    /// A guide's hours: day, start and end. Without both times it is the whole day.
    Hours(Vec<(String, String, String)>),
    /// What anyone else has left per day.
    Units {
        left: HashMap<String, i64>,
        usual: i64,
    },
}

impl Diary {
    async fn load(app: &App, partner: &Value, slots: &[&Slot]) -> Result<Self, ApiError> {
        let id = str(&partner["id"]);
        let days: Vec<&str> = slots.iter().map(|slot| slot.day.as_str()).collect();
        if partner["type"] == "guide" {
            let sql = format!(
                "select date::text, start_time, end_time from business_partner_availability_blocks where business_partner_id = $1 and date = any($2::date[]) \
                 union all select service_date::text, coalesce(service_time, ''), coalesce(service_end_time, '') from itinerary_partner_requests \
                   where business_partner_id = $1 and service_date = any($2::date[]) and status in {LIVE}"
            );
            let query = sqlx::query_as(AssertSqlSafe(sql)).bind(id).bind(days);
            return Ok(Self::Hours(query.fetch_all(&app.db).await?));
        }
        let usual: Option<i32> = sqlx::query_scalar(
            "select default_daily_capacity from business_partner_capacity where business_partner_id = $1",
        )
        .bind(id)
        .fetch_optional(&app.db)
        .await?;
        let usual = i64::from(usual.unwrap_or(0));
        let sql = format!(
            "select d::text, (coalesce((select capacity from business_partner_capacity_overrides where business_partner_id = $1 and date = d), $3) \
               - coalesce((select sum({TAKEN}) from itinerary_partner_requests where business_partner_id = $1 and service_date = d and status in {LIVE}), 0))::int8 \
             from unnest($2::date[]) d"
        );
        let query = sqlx::query_as(AssertSqlSafe(sql))
            .bind(id)
            .bind(days)
            .bind(usual);
        let left: Vec<(String, i64)> = query.fetch_all(&app.db).await?;
        Ok(Self::Units {
            left: left.into_iter().collect(),
            usual,
        })
    }

    fn is_free(&self, slot: &Slot) -> bool {
        match self {
            Self::Units { left, usual } => *left.get(&slot.day).unwrap_or(usual) > 0,
            Self::Hours(busy) => {
                !busy
                    .iter()
                    .filter(|(day, ..)| *day == slot.day)
                    .any(|(_, from, to)| match (&slot.start, &slot.end) {
                        (Some(start), Some(end)) if !from.is_empty() && !to.is_empty() => {
                            to > start && from < end
                        }
                        _ => true,
                    })
            }
        }
    }
}

fn is_open_for_work(partner: &Value) -> bool {
    partner["approvalStatus"] == "approved"
        && partner["isApproved"] == true
        && partner["isActive"] == true
        && !is_truthy(&partner["approvalHoldReason"])
}

async fn find(app: &App, partner: &str) -> Result<Value, ApiError> {
    let partner = db::find(&app.db, "business_partners", partner).await?;
    partner.ok_or(ApiError::NotFound("Business not found"))
}

/// The business, if it is this person's.
async fn own(app: &App, id: &str, user: &User) -> Result<Value, ApiError> {
    let partner = find(app, id).await?;
    if !user.is_admin() && partner["ownerId"] != user.id.as_str() {
        return Err(ApiError::forbidden("Not authorized for this business"));
    }
    Ok(partner)
}

/// Slot and date of an application or request, to tell whether one is taken.
fn place(row: &Value) -> (String, String) {
    (
        http::text(&row["tourItineraryPartnerId"]),
        http::text(&row["serviceDate"]),
    )
}

/// Open dates a business could take now.
pub async fn for_partner(user: User, req: Req) -> Reply {
    let (app, id) = (&req.app, req.param("business_partner_id"));
    partners::may_see(app, &user, id, "Not authorized to view this business").await?;
    let partner = find(app, id).await?;
    let message = "Open dates retrieved successfully";
    if !is_open_for_work(&partner) {
        return ok(json!([]), message);
    }
    let links = db::all(
        &app.db,
        sqlx::query(
            "select l.*, t.title, t.itinerary, t.tour_dates from tour_itinerary_partners l join tours t on t.id = l.tour_id \
             where l.open_for_all and t.tour_status = 'Published'",
        ),
    )
    .await?;
    let candidates: Vec<(&Value, Slot)> = links
        .iter()
        .filter(|link| fits(str(&link["role"]), str(&partner["type"])))
        .flat_map(|link| {
            slots(link, link, 40)
                .into_iter()
                .map(move |slot| (link, slot))
        })
        .collect();
    let ids: Vec<&str> = candidates
        .iter()
        .map(|(link, _)| str(&link["id"]))
        .collect();
    let sql = format!(
        "select tour_itinerary_partner_id, service_date from {APPLICATIONS} \
           where business_partner_id = $1 and tour_itinerary_partner_id = any($2) and status in ('applied', 'selected') \
         union all select tour_itinerary_partner_id, service_date from itinerary_partner_requests \
           where tour_itinerary_partner_id = any($2) and status in {LIVE}"
    );
    let query = sqlx::query(AssertSqlSafe(sql)).bind(id).bind(ids);
    let taken: HashSet<_> = db::all(&app.db, query).await?.iter().map(place).collect();
    let open: Vec<_> = candidates
        .iter()
        .filter(|(link, slot)| !taken.contains(&(http::text(&link["id"]), slot.day.clone())))
        .take(MOST_DATES)
        .collect();
    let days: Vec<&Slot> = open.iter().map(|(_, slot)| slot).collect();
    let diary = Diary::load(app, &partner, &days).await?;
    let free = open.iter().filter(|(_, slot)| diary.is_free(slot)).take(40);
    let shown: Vec<Value> = free
        .map(|(link, slot)| {
            json!({
                "linkId": link["id"], "tourId": link["tourId"], "tourTitle": link["title"], "role": link["role"],
                "dayLabel": day_label(link, &link["dayId"]), "serviceDate": slot.day, "unitsRequested": link["unitsRequested"],
                "unitType": link["unitType"], "serviceTime": slot.start, "serviceEndTime": slot.end,
            })
        })
        .collect();
    ok(shown, message)
}

pub async fn apply(user: User, req: Req) -> Reply {
    if !is_truthy(req.field("serviceDate")) {
        return Err(invalid("serviceDate", "serviceDate is required"));
    }
    let app = &req.app;
    let partner = own(app, req.param("business_partner_id"), &user).await?;
    if !is_open_for_work(&partner) {
        return Err(ApiError::forbidden(
            "This business is not approved to apply for open dates",
        ));
    }
    let day = http::text(req.field("serviceDate"));
    if day.len() != 10 || day.parse::<chrono::NaiveDate>().is_err() {
        return Err(ApiError::bad("serviceDate must be YYYY-MM-DD"));
    }
    let units = req.field("unitsOffered");
    if req.sent("unitsOffered").is_some() && units.as_f64().is_none_or(|units| units < 0.0) {
        return Err(ApiError::bad("unitsOffered must be a non-negative number"));
    }
    let link_id = req.param("link_id");
    let query = sqlx::query(
        "select l.*, t.itinerary, t.tour_dates, t.tour_status from tour_itinerary_partners l \
         join tours t on t.id = l.tour_id where l.id = $1 and l.open_for_all",
    );
    let link = db::first(&app.db, query.bind(link_id)).await?;
    let link = link.ok_or(ApiError::NotFound("Open slot not found"))?;
    if link["tourStatus"] != "Published" {
        return Err(ApiError::bad("This tour is not open for applications"));
    }
    if !fits(str(&link["role"]), str(&partner["type"])) {
        return Err(ApiError::bad(
            "This business type cannot apply for that role",
        ));
    }
    let slots = slots(&link, &link, MOST_DATES);
    let slot = slots
        .iter()
        .find(|slot| slot.day == day)
        .ok_or_else(|| ApiError::bad("That date is not an open departure for this day"))?;
    if is_taken(app, link_id, &day).await? {
        return Err(ApiError::bad("This date already has a supplier"));
    }
    if !Diary::load(app, &partner, &[slot]).await?.is_free(slot) {
        return Err(ApiError::bad("You are not free on that date"));
    }
    let query = sqlx::query(
        "select * from itinerary_slot_applications where tour_itinerary_partner_id = $1 and business_partner_id = $2 and service_date = $3::date",
    );
    let query = query.bind(link_id).bind(str(&partner["id"])).bind(&day);
    let earlier = db::first(&app.db, query).await?;
    if earlier
        .as_ref()
        .is_some_and(|earlier| matches!(str(&earlier["status"]), "applied" | "selected"))
    {
        return Err(ApiError::bad("You have already applied for this date"));
    }
    let message = req.trimmed("message");
    let mut fields = json!({ "message": (!message.is_empty()).then_some(message), "unitsOffered": units,
        "status": "applied", "sourceDepartureDate": iso(&slot.departure) });
    let saved = match earlier {
        Some(earlier) => db::update(&app.db, APPLICATIONS, str(&earlier["id"]), &fields)
            .await?
            .unwrap_or_default(),
        None => {
            fields["tourItineraryPartnerId"] = link_id.into();
            fields["businessPartnerId"] = partner["id"].clone();
            fields["serviceDate"] = day.into();
            db::insert(&app.db, APPLICATIONS, &fields).await?
        }
    };
    created(saved, "Application sent")
}

async fn is_taken(app: &App, link: &str, day: &str) -> Result<bool, ApiError> {
    let sql = format!(
        "select exists (select 1 from itinerary_partner_requests where tour_itinerary_partner_id = $1 and service_date = $2::date and status in {LIVE})"
    );
    let query = sqlx::query_scalar(AssertSqlSafe(sql)).bind(link).bind(day);
    Ok(query.fetch_one(&app.db).await?)
}

/// A tour's open slots, date by date, with who applied.
pub async fn of_tour(user: User, req: Req) -> Reply {
    let (app, id) = (&req.app, req.param("tour_id"));
    suppliers::may_manage(app, id, &user).await?;
    let query = sqlx::query("select itinerary, tour_dates from tours where id = $1").bind(id);
    let tour = db::first(&app.db, query).await?;
    let tour = tour.ok_or(ApiError::NotFound("Tour not found"))?;
    let query =
        sqlx::query("select * from tour_itinerary_partners where tour_id = $1 and open_for_all");
    let links = db::all(&app.db, query.bind(id)).await?;
    let ids: Vec<&str> = links.iter().map(|link| str(&link["id"])).collect();
    let query = sqlx::query(
        "select a.*, p.name as business_name, p.type::text as business_type from itinerary_slot_applications a \
         join business_partners p on p.id = a.business_partner_id where a.tour_itinerary_partner_id = any($1)",
    );
    let applications = db::all(&app.db, query.bind(&ids)).await?;
    let sql = format!(
        "select r.tour_itinerary_partner_id, r.service_date, p.name from itinerary_partner_requests r \
         join business_partners p on p.id = r.business_partner_id where r.tour_itinerary_partner_id = any($1) and r.status in {LIVE}"
    );
    let live = db::all(&app.db, sqlx::query(AssertSqlSafe(sql)).bind(&ids)).await?;

    let shown = links.iter().flat_map(|link| {
        let mut days: Vec<Option<String>> = slots(link, &tour, MOST_DATES)
            .into_iter()
            .map(|slot| Some(slot.day))
            .collect();
        if days.is_empty() {
            days.push(None);
        }
        let (tour, applications, live) = (&tour, &applications, &live);
        days.into_iter().map(move |day| {
            let is_here = |row: &&Value| {
                row["tourItineraryPartnerId"] == link["id"]
                    && day.as_deref().is_none_or(|day| row["serviceDate"] == day)
            };
            let filled = live.iter().find(|row| day.is_some() && is_here(row));
            let waiting = applications.iter().filter(is_here);
            let waiting: Vec<Value> = waiting
                .filter(|row| matches!(str(&row["status"]), "applied" | "selected"))
                .map(|row| {
                    json!({ "id": row["id"], "businessPartnerId": row["businessPartnerId"], "businessName": row["businessName"],
                        "businessType": row["businessType"], "message": row["message"], "unitsOffered": row["unitsOffered"],
                        "status": row["status"], "serviceDate": row["serviceDate"] })
                })
                .collect();
            json!({
                "linkId": link["id"], "role": link["role"], "dayId": link["dayId"], "dayLabel": day_label(tour, &link["dayId"]),
                "unitsRequested": link["unitsRequested"], "unitType": link["unitType"], "serviceDate": day,
                "filled": filled.is_some(), "selectedPartnerName": filled.map(|row| &row["name"]), "applications": waiting,
            })
        })
    });
    ok(
        shown.collect::<Vec<_>>(),
        "Open slot applications retrieved",
    )
}

/// The seller picks an applicant, which confirms the date with that business.
pub async fn select(user: User, req: Req) -> Reply {
    let (app, id) = (&req.app, req.param("application_id"));
    let missing = || ApiError::NotFound("Application not found");
    let application = db::find(&app.db, APPLICATIONS, id)
        .await?
        .ok_or_else(missing)?;
    let query = sqlx::query(
        "select l.*, t.itinerary, t.max_size from tour_itinerary_partners l join tours t on t.id = l.tour_id where l.id = $1",
    );
    let link = db::first(
        &app.db,
        query.bind(str(&application["tourItineraryPartnerId"])),
    )
    .await?;
    let link = link
        .filter(|link| link["tourId"] == req.param("tour_id"))
        .ok_or_else(missing)?;
    suppliers::may_manage(app, str(&link["tourId"]), &user).await?;
    if link["openForAll"] != true {
        return Err(ApiError::bad("This day is no longer open"));
    }
    if application["status"] != "applied" {
        return Err(ApiError::bad("This application is no longer waiting"));
    }
    let partner = db::find(
        &app.db,
        "business_partners",
        str(&application["businessPartnerId"]),
    )
    .await?
    .filter(|partner| {
        partner["approvalStatus"] == "approved"
            && partner["isApproved"] == true
            && !is_truthy(&partner["approvalHoldReason"])
    })
    .ok_or_else(|| ApiError::bad("That business is not currently approved"))?;
    let day = str(&application["serviceDate"]);
    let (start, end) = day_of(&link["itinerary"], &link["dayId"])
        .map_or((None, None), |(_, day)| window(day, &link["role"]));
    let query = sqlx::query(
        "select * from itinerary_partner_requests where tour_itinerary_partner_id = $1 and service_date = $2::date and service_time is not distinct from $3",
    );
    let query = query.bind(str(&link["id"])).bind(day).bind(&start);
    let earlier = db::first(&app.db, query).await?;
    if earlier.as_ref().is_some_and(|row| {
        matches!(
            str(&row["status"]),
            "pending" | "held" | "confirmed" | "countered"
        )
    }) {
        return Err(ApiError::bad("This date already has a supplier"));
    }
    let units = [
        &application["unitsOffered"],
        &link["unitsRequested"],
        &link["maxSize"],
    ];
    let units = units
        .into_iter()
        .find_map(Value::as_i64)
        .unwrap_or(1)
        .max(1);
    if partner["type"] == "guide" {
        let slot = Slot {
            day: day.to_owned(),
            departure: Utc::now(),
            start: start.clone(),
            end: end.clone(),
        };
        if !Diary::load(app, &partner, &[&slot]).await?.is_free(&slot) {
            return Err(ApiError::bad(
                "That business is no longer free on this date",
            ));
        }
    } else {
        let left = suppliers::left(app, str(&partner["id"]), day, None, None).await?;
        if units > left {
            return Err(ApiError::bad(format!("Only {left} available on {day}")));
        }
    }
    let or_units = |value: &Value| json!(value.as_i64().unwrap_or(units));
    let mut fields = json!({
        "businessPartnerId": partner["id"], "role": link["role"], "serviceDate": day, "serviceTime": start, "serviceEndTime": end,
        "headcount": or_units(&link["maxSize"]), "unitsRequested": or_units(&link["unitsRequested"]), "status": "confirmed",
        "capacityConfirmed": units, "responseNotes": application["message"], "respondedAt": http::now(), "respondedBy": user.id,
        "sourceDepartureDate": application["sourceDepartureDate"], "holdExpiresAt": null, "counterUnits": null,
        "counterDate": null, "counterTime": null, "counterNotes": null,
    });
    let from = earlier
        .as_ref()
        .map_or(Value::Null, |row| row["status"].clone());
    let request = match &earlier {
        Some(earlier) => suppliers::change(app, earlier, fields).await?,
        None => {
            fields["tourId"] = link["tourId"].clone();
            fields["tourItineraryPartnerId"] = link["id"].clone();
            db::insert(&app.db, "itinerary_partner_requests", &fields).await?
        }
    };
    let event = Event {
        request: &request["id"],
        from: &from,
        to: "confirmed",
        by: Some(&user.id),
        role: "agency",
        units: units.into(),
        notes: &"Seller chose this applicant for an open date".into(),
    };
    event.save(app).await?;
    sqlx::query(
        "update itinerary_slot_applications set updated_at = now(), \
           status = (case when id = $1 then 'selected' else 'declined' end)::itinerary_slot_application_status \
         where id = $1 or (tour_itinerary_partner_id = $2 and service_date = $3::date and status = 'applied')",
    )
    .bind(id)
    .bind(str(&link["id"]))
    .bind(day)
    .execute(&app.db)
    .await?;
    let chosen = json!({ "requestId": request["id"], "businessPartnerId": partner["id"], "businessName": partner["name"], "serviceDate": day });
    ok(chosen, "Applicant selected")
}

/// A business cancels a deal it had confirmed. Without a proper explanation its approval is put on hold.
pub async fn withdraw(user: User, req: Req) -> Reply {
    let explanation = req.trimmed("explanation");
    if explanation.is_empty() {
        return Err(invalid(
            "explanation",
            "Explain why this approved deal is being cancelled",
        ));
    }
    let app = &req.app;
    let request = db::find(
        &app.db,
        "itinerary_partner_requests",
        req.param("request_id"),
    )
    .await?
    .filter(|request| request["businessPartnerId"] == req.param("business_partner_id"))
    .ok_or(ApiError::NotFound("Request not found"))?;
    let id = str(&request["businessPartnerId"]);
    let partner = own(app, id, &user).await?;
    if request["status"] != "confirmed" {
        return Err(ApiError::bad(
            "Only an already approved deal can be withdrawn this way",
        ));
    }
    let enough = is_enough(&explanation);
    let fields = json!({ "status": "declined", "capacityConfirmed": null, "responseNotes": explanation,
        "respondedAt": http::now(), "respondedBy": user.id, "holdExpiresAt": null });
    let saved = suppliers::change(app, &request, fields).await?;
    let event = Event {
        request: &request["id"],
        from: &request["status"],
        to: "declined",
        by: Some(&user.id),
        role: "partner",
        units: request["capacityConfirmed"].clone(),
        notes: &explanation.as_str().into(),
    };
    event.save(app).await?;
    let fields = json!({ "requestId": request["id"], "businessPartnerId": id, "explanation": explanation, "evidenceSufficient": enough });
    db::insert(&app.db, "partner_deal_withdrawals", &fields).await?;
    sqlx::query(
        "update itinerary_slot_applications set status = 'withdrawn', updated_at = now() \
         where tour_itinerary_partner_id = $1 and business_partner_id = $2 and service_date = $3::date and status = 'selected'",
    )
    .bind(str(&request["tourItineraryPartnerId"]))
    .bind(id)
    .bind(str(&request["serviceDate"]))
    .execute(&app.db)
    .await?;
    let hold = !enough && partner["approvalStatus"] == "approved";
    if hold {
        let fields =
            json!({ "approvalStatus": "pending", "isApproved": false, "approvalHoldReason": HOLD });
        db::update(&app.db, "business_partners", id, &fields).await?;
    }
    let pending = hold || is_truthy(&partner["approvalHoldReason"]);
    let done = json!({ "request": saved, "evidenceSufficient": enough, "accountPending": pending, "warning": warning(enough) });
    ok(done, "Approved deal withdrawn")
}

async fn last_withdrawal(app: &App, partner: &str) -> Result<Option<Value>, ApiError> {
    let query = sqlx::query(
        "select * from partner_deal_withdrawals where business_partner_id = $1 order by created_at desc limit 1",
    );
    Ok(db::first(&app.db, query.bind(partner)).await?)
}

pub async fn withdrawal_status(user: User, req: Req) -> Reply {
    let (app, id) = (&req.app, req.param("business_partner_id"));
    partners::may_see(app, &user, id, "Not authorized to view this business").await?;
    let partner = own(app, id, &user).await?;
    let last = last_withdrawal(app, id).await?;
    let on_hold = partner["approvalHoldReason"] == HOLD;
    let known = on_hold || last.is_some();
    let status = json!({
        "holdReason": partner["approvalHoldReason"],
        "warning": known.then(|| warning(!on_hold)),
        "evidenceSufficient": known.then_some(!on_hold),
        "latestExplanation": last.map(|last| last["explanation"].clone()),
    });
    ok(status, "Withdrawal status retrieved")
}

/// A fuller explanation lifts the hold.
pub async fn explain(user: User, req: Req) -> Reply {
    let explanation = req.trimmed("explanation");
    if explanation.is_empty() {
        return Err(invalid("explanation", "A written explanation is required"));
    }
    let app = &req.app;
    let partner = own(app, req.param("business_partner_id"), &user).await?;
    if partner["approvalHoldReason"] != HOLD || partner["approvalStatus"] != "pending" {
        return Err(ApiError::bad(
            "This account is not waiting on a cancellation explanation",
        ));
    }
    let id = str(&partner["id"]);
    let enough = is_enough(&explanation);
    if let Some(last) = last_withdrawal(app, id).await? {
        let fields = json!({ "explanation": explanation, "evidenceSufficient": enough });
        db::update(
            &app.db,
            "partner_deal_withdrawals",
            str(&last["id"]),
            &fields,
        )
        .await?;
    }
    if enough {
        sqlx::query("update partner_deal_withdrawals set evidence_sufficient = true, updated_at = now() where business_partner_id = $1")
            .bind(id)
            .execute(&app.db)
            .await?;
        let fields =
            json!({ "approvalStatus": "approved", "isApproved": true, "approvalHoldReason": null });
        db::update(&app.db, "business_partners", id, &fields).await?;
    }
    let message = if enough {
        "Account restored"
    } else {
        "Explanation recorded"
    };
    ok(
        json!({ "restored": enough, "warning": warning(enough) }),
        message,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn slot(start: Option<&str>, end: Option<&str>) -> Slot {
        Slot {
            day: "2027-03-01".to_owned(),
            departure: Utc::now(),
            start: start.map(ToOwned::to_owned),
            end: end.map(ToOwned::to_owned),
        }
    }

    #[test]
    fn a_guide_is_busy_only_when_hours_overlap() {
        let busy = |from: &str, to: &str| {
            Diary::Hours(vec![(
                "2027-03-01".to_owned(),
                from.to_owned(),
                to.to_owned(),
            )])
        };
        let morning = slot(Some("09:00"), Some("12:00"));
        assert!(busy("12:00", "15:00").is_free(&morning));
        assert!(!busy("11:59", "15:00").is_free(&morning));
        assert!(
            !busy("", "").is_free(&morning),
            "no hours means the whole day"
        );
        assert!(!busy("12:00", "15:00").is_free(&slot(None, None)));
    }

    #[test]
    fn an_explanation_needs_words_and_length() {
        assert!(!is_enough("Too short to count"));
        assert!(!is_enough(&"x".repeat(100)));
        assert!(is_enough(
            "The road was closed by a landslide near the village and no vehicle could pass for four days."
        ));
    }
}
