//! `/ads`: campaigns businesses buy, their review by an admin, and which ads a page shows.

use std::{
    collections::HashSet,
    sync::Arc,
    time::{Duration, Instant},
};

use axum::{
    Router,
    extract::DefaultBodyLimit,
    routing::{get, patch, post},
};
use chrono::{DateTime, Utc};
use reqwest::Url;
use serde_json::{Value, json};
use sha1::{Digest, Sha1};
use sqlx::AssertSqlSafe;

use crate::{
    app::{App, AppState},
    auth::{User, Viewer},
    db,
    http::{self, Reply, Req, Uploads, contains, created, invalid, no_content, ok},
    json::{is_truthy, str},
    notify::{self, Note},
    promo,
    reply::ApiError,
    storage, timeline,
};

const TABLE: &str = "advertisements";
const SLOTS: [&str; 5] = [
    "tour_detail",
    "tour_sidebar",
    "hotel_page",
    "search_results",
    "homepage",
];
const BAD_SLOT: &str =
    "placementSlot must be one of: tour_detail, tour_sidebar, hotel_page, search_results, homepage";
/// Ads for one of these show in all of them: each is matched to what the page is about.
const TOUR_SLOTS: [&str; 3] = ["tour_detail", "tour_sidebar", "search_results"];
/// One visitor counts once per ad in this time.
const COUNT_AGAIN_SECONDS: u32 = 30 * 60;
const LIVE_FOR: Duration = Duration::from_secs(60);
const PICTURE: Uploads = Uploads {
    fields: &[("image", 1)],
    types: &["image/jpeg", "image/png"],
    max_bytes: 5 << 20,
    refusal: "Invalid file type. Only JPEG and PNG images are allowed or file extension does not match",
};
/// The places and tour types chosen for the ad `a`.
const TARGETS: &str = "jsonb_build_object( \
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name)) from ad_category_targets x join global_categories c on c.id = x.category_id where x.ad_id = a.id), '[]'), \
    'destinations', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name)) from ad_destination_targets x join global_destinations d on d.id = x.destination_id where x.ad_id = a.id), '[]')) as targets";

/// The running ads, read again every minute or after a change.
pub type Live = tokio::sync::Mutex<Option<(Instant, Arc<Vec<Value>>)>>;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", post(add))
        .route("/placements", get(placements))
        .route("/impressions", post(count_views))
        .route("/pricing", get(prices).put(set_prices))
        .route("/me", get(mine))
        .route("/pending", get(pending))
        .route("/admin", get(all))
        .route("/{ad_id}", get(detail).patch(edit).delete(remove))
        .route("/{ad_id}/targeting", patch(retarget))
        .route("/{ad_id}/approve", patch(approve))
        .route("/{ad_id}/reject", patch(reject))
        .route("/{ad_id}/mark-paid", patch(mark_paid))
        .route("/{ad_id}/click", post(count_click))
        .route("/{ad_id}/stats", get(stats))
        .route("/{ad_id}/where", get(whereabouts))
        .layer(DefaultBodyLimit::max(6 << 20))
}

async fn find(req: &Req) -> Result<Value, ApiError> {
    let ad = db::find(&req.app.db, TABLE, req.param("ad_id")).await?;
    ad.ok_or(ApiError::NotFound("Ad not found"))
}

/// The ad in the path, for its business's owner or an admin.
async fn find_own(req: &Req, user: &User, refusal: &'static str) -> Result<Value, ApiError> {
    let ad = find(req).await?;
    may_change(&req.app, user, &ad["businessPartnerId"], refusal).await?;
    Ok(ad)
}

async fn may_change(
    app: &App,
    user: &User,
    business: &Value,
    refusal: &'static str,
) -> Result<(), ApiError> {
    if user.is_admin() || owner(app, business).await?.as_deref() == Some(&user.id) {
        return Ok(());
    }
    Err(ApiError::forbidden(refusal))
}

async fn owner(app: &App, business: &Value) -> Result<Option<String>, ApiError> {
    let query = sqlx::query_scalar("select owner_id from business_partners where id = $1");
    Ok(query
        .bind(http::text(business))
        .fetch_optional(&app.db)
        .await?)
}

fn is_link(value: &Value) -> bool {
    let url = value.as_str().and_then(|text| Url::parse(text).ok());
    url.is_some_and(|url| matches!(url.scheme(), "http" | "https"))
}

/// Ids sent as a list, as a JSON list in text, or separated by commas.
fn ids(value: &Value) -> Option<Vec<String>> {
    let texts = |items: &[Value]| {
        items
            .iter()
            .map(http::text)
            .filter(|id| !id.is_empty())
            .collect()
    };
    match value {
        Value::Array(items) => Some(texts(items)),
        Value::String(text) if !text.is_empty() => Some(match serde_json::from_str(text) {
            Ok(Value::Array(items)) => texts(&items),
            _ => text
                .split(',')
                .map(|id| id.trim().to_owned())
                .filter(|id| !id.is_empty())
                .collect(),
        }),
        _ => None,
    }
}

// Prices

async fn current_prices(app: &App) -> Result<Value, ApiError> {
    let query = "select monthly_price, price_per_100_views as \"pricePer100Views\", currency, updated_at from ad_pricing_settings where id = 'default'";
    let saved = db::first(&app.db, sqlx::query(query)).await?;
    Ok(saved.unwrap_or_else(
        || json!({ "monthlyPrice": 5000, "pricePer100Views": 50, "currency": "NPR" }),
    ))
}

async fn prices(req: Req) -> Reply {
    ok(
        current_prices(&req.app).await?,
        "Ad pricing retrieved successfully",
    )
}

async fn set_prices(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let price = |name| {
        let price = req.sent(name).and_then(http::number);
        #[expect(clippy::cast_possible_truncation, reason = "checked to fit")]
        price
            .filter(|price| price.fract() == 0.0 && (0.0..=f64::from(i32::MAX)).contains(price))
            .map(|price| price as i32)
    };
    let (Some(monthly), Some(views)) = (price("monthlyPrice"), price("pricePer100Views")) else {
        return Err(invalid(
            "monthlyPrice/pricePer100Views",
            "Prices must be whole numbers of 0 or more",
        ));
    };
    sqlx::query(
        "insert into ad_pricing_settings (id, currency, monthly_price, price_per_100_views, updated_by, updated_at) values ('default', 'NPR', $1, $2, $3, now()) \
         on conflict (id) do update set monthly_price = $1, price_per_100_views = $2, updated_by = $3, updated_at = now()",
    )
    .bind(monthly)
    .bind(views)
    .bind(&user.id)
    .execute(&req.app.db)
    .await?;
    ok(
        current_prices(&req.app).await?,
        "Ad pricing updated. New campaigns use these prices; existing ones keep theirs.",
    )
}

/// What is bought and its price: some months, or views rounded up to the next 100.
fn order(
    model: &Value,
    months: Option<&Value>,
    views: &Value,
    prices: &Value,
) -> Result<Value, &'static str> {
    let model = model
        .as_str()
        .filter(|model| matches!(*model, "monthly" | "per_view"))
        .ok_or("billingModel must be \"monthly\" or \"per_view\"")?;
    let months = match months {
        None => Some(1.0),
        Some(months) if *months == "" => Some(1.0),
        Some(months) => http::number(months),
    };
    let months = months
        .filter(|months| months.fract() == 0.0 && (1.0..=12.0).contains(months))
        .ok_or("durationMonths must be a whole number from 1 to 12")?;
    let price = |name: &str| prices[name].as_f64().unwrap_or(0.0);
    let (views, amount) = if model == "monthly" {
        (Value::Null, months * price("monthlyPrice"))
    } else {
        let views = (!views.is_null()).then(|| http::number(views)).flatten();
        let views = views
            .filter(|views| (100.0..=10_000_000.0).contains(views))
            .ok_or("viewQuota must be between 100 and 10000000 views")?;
        let hundreds = (views / 100.0).ceil();
        (
            crate::json::number(hundreds * 100.0),
            hundreds * price("pricePer100Views"),
        )
    };
    Ok(json!({
        "billingModel": model, "durationMonths": crate::json::number(months), "viewQuota": views,
        "priceAmount": crate::json::number(amount), "currency": prices["currency"],
    }))
}

fn merge(into: &mut Value, more: Value) {
    if let (Some(into), Value::Object(more)) = (into.as_object_mut(), more) {
        into.extend(more);
    }
}

// Campaigns

async fn picture(req: &Req) -> Result<Option<Value>, ApiError> {
    let files = req.uploads(&PICTURE)?;
    let Some(file) = files.first() else {
        return Ok(None);
    };
    Ok(Some(storage::save(&req.app, "ads", file).await?.url.into()))
}

async fn add(user: User, req: Req) -> Reply {
    let app = &req.app;
    let field = |name| req.field(name);
    if ["businessPartnerId", "title", "ctaUrl"]
        .iter()
        .any(|name| !is_truthy(field(name)))
    {
        return Err(invalid(
            "businessPartnerId/title/ctaUrl",
            "businessPartnerId, title and ctaUrl are required",
        ));
    }
    if !is_link(field("ctaUrl")) {
        return Err(invalid("ctaUrl", "ctaUrl must be an http(s) link"));
    }
    if is_truthy(field("imageUrl")) && !is_link(field("imageUrl")) {
        return Err(invalid("imageUrl", "imageUrl must be an http(s) link"));
    }
    let slot = http::text(field("placementSlot"));
    let slot = if slot.is_empty() {
        "tour_sidebar"
    } else {
        &slot
    };
    if !SLOTS.contains(&slot) {
        return Err(invalid("placementSlot", BAD_SLOT));
    }
    let monthly = json!("monthly");
    let model = match field("billingModel") {
        Value::Null => &monthly,
        model => model,
    };
    let prices = current_prices(app).await?;
    let bought = order(
        model,
        req.sent("durationMonths"),
        field("viewQuota"),
        &prices,
    );
    let bought = bought.map_err(|message| invalid("billing", message))?;
    let business = field("businessPartnerId");
    may_change(
        app,
        &user,
        business,
        "Not authorized to create ads for this business",
    )
    .await?;
    let start = match http::text(field("startDate")) {
        text if text.is_empty() => Value::Null,
        text => http::iso(
            &promo::date(&text).ok_or_else(|| ApiError::bad("startDate is not a valid date"))?,
        )
        .into(),
    };
    let image = picture(&req)
        .await?
        .unwrap_or_else(|| field("imageUrl").clone());
    let mut fields = json!({
        "businessPartnerId": business, "title": field("title"), "description": field("description"), "imageUrl": image,
        "ctaLabel": field("ctaLabel"), "ctaUrl": field("ctaUrl"), "placementSlot": slot, "startDate": start,
        "approvalStatus": "pending", "submittedAt": http::now(),
    });
    merge(&mut fields, bought);
    let ad = db::insert(&app.db, TABLE, &fields).await?;
    save_targets(app, str(&ad["id"]), &req, false).await?;
    created(ad, "Ad campaign submitted for review")
}

/// Replaces the places and tour types that were sent. `clear`: something unreadable empties the list.
async fn save_targets(app: &App, ad: &str, req: &Req, clear: bool) -> Result<(), ApiError> {
    for (field, table, column) in [
        ("categoryIds", "ad_category_targets", "category_id"),
        ("destinationIds", "ad_destination_targets", "destination_id"),
    ] {
        let sent = req.sent(field);
        let wanted = sent
            .and_then(ids)
            .or_else(|| (clear && sent.is_some()).then(Vec::new));
        let Some(wanted) = wanted else {
            continue;
        };
        let mut tx = app.db.begin().await?;
        sqlx::query(AssertSqlSafe(format!(
            "delete from {table} where ad_id = $1"
        )))
        .bind(ad)
        .execute(&mut *tx)
        .await?;
        sqlx::query(AssertSqlSafe(format!(
            "insert into {table} (ad_id, {column}) select distinct $1, unnest($2::text[])"
        )))
        .bind(ad)
        .bind(wanted)
        .execute(&mut *tx)
        .await?;
        tx.commit().await?;
    }
    Ok(())
}

async fn change(app: &App, ad: &Value, fields: &Value) -> Result<Value, ApiError> {
    let ad = db::update(&app.db, TABLE, str(&ad["id"]), fields).await?;
    forget_live(app).await;
    ad.ok_or(ApiError::NotFound("Ad not found"))
}

async fn forget_live(app: &App) {
    *app.live_ads.lock().await = None;
}

async fn edit(user: User, req: Req) -> Reply {
    let app = &req.app;
    let old = find_own(&req, &user, "Not authorized to update this ad").await?;
    let field = |name| req.field(name);
    let slot = field("placementSlot");
    if is_truthy(slot) && !SLOTS.contains(&str(slot)) {
        return Err(invalid("placementSlot", BAD_SLOT));
    }
    if is_truthy(field("ctaUrl")) && !is_link(field("ctaUrl")) {
        return Err(invalid("ctaUrl", "ctaUrl must be an http(s) link"));
    }
    let status = field("campaignStatus");
    if is_truthy(status) && !["draft", "active", "paused", "ended"].contains(&str(status)) {
        return Err(invalid("campaignStatus", "Invalid campaignStatus"));
    }
    if status == "active" {
        if old["approvalStatus"] != "approved" || old["isPaid"] != true {
            return Err(ApiError::bad(
                "An ad campaign can only be activated once it is approved and paid",
            ));
        }
        if time(&old["endDate"]).is_some_and(|end| end < Utc::now()) {
            return Err(ApiError::bad("This campaign has finished its run period"));
        }
    }
    let or_old = |name: &'static str| match field(name) {
        Value::Null => old[name].clone(),
        sent => sent.clone(),
    };
    let billing = ["billingModel", "durationMonths", "viewQuota"]
        .iter()
        .any(|name| req.sent(name).is_some());
    let billing = if billing {
        if old["isPaid"] == true {
            return Err(ApiError::bad(
                "Billing cannot be changed after the campaign is paid",
            ));
        }
        let prices = current_prices(app).await?;
        let months = or_old("durationMonths");
        let bought = order(
            &or_old("billingModel"),
            Some(&months),
            &or_old("viewQuota"),
            &prices,
        );
        bought.map_err(|message| invalid("billing", message))?
    } else {
        Value::Null
    };
    if is_truthy(field("imageUrl")) && !is_link(field("imageUrl")) {
        return Err(invalid("imageUrl", "imageUrl must be an http(s) link"));
    }
    let mut fields = json!({
        "title": or_old("title"), "description": or_old("description"), "imageUrl": or_old("imageUrl"),
        "ctaLabel": or_old("ctaLabel"), "ctaUrl": or_old("ctaUrl"),
    });
    if let Some(image) = picture(&req).await? {
        fields["imageUrl"] = image;
    }
    let changed = fields
        .as_object()
        .into_iter()
        .flatten()
        .any(|(name, value)| old[name] != *value);
    // `??` in Node: an empty text is kept, and then refused by the database.
    fields["placementSlot"] = or_old("placementSlot");
    fields["campaignStatus"] = or_old("campaignStatus");
    merge(&mut fields, billing);
    // What people see was approved as it was: an owner's edit goes back for review.
    if !user.is_admin() && changed && old["approvalStatus"] == "approved" {
        merge(
            &mut fields,
            json!({ "approvalStatus": "pending", "isApproved": false, "campaignStatus": "paused" }),
        );
    }
    ok(
        change(app, &old, &fields).await?,
        "Ad campaign updated successfully",
    )
}

fn time(value: &Value) -> Option<DateTime<Utc>> {
    promo::date(value.as_str()?)
}

async fn mine(user: User, req: Req) -> Reply {
    let query = format!(
        "select a.*, p.id as \"business.id\", p.name as \"business.name\", p.destination_id as \"business.destination_id\", {TARGETS} \
         from advertisements a join business_partners p on p.id = a.business_partner_id where p.owner_id = $1 order by a.created_at desc"
    );
    let ads = db::all(
        &req.app.db,
        sqlx::query(AssertSqlSafe(query)).bind(&user.id),
    );
    ok(ads.await?, "Your ad campaigns retrieved successfully")
}

async fn pending(user: User, req: Req) -> Reply {
    list(&user, &req, "pending").await
}

async fn all(user: User, req: Req) -> Reply {
    let status = req.query.text("status").unwrap_or_default();
    list(&user, &req, status).await
}

async fn list(user: &User, req: &Req, status: &str) -> Reply {
    user.allow(&["admin"])?;
    let wanted = match status {
        "pending" => "a.approval_status = 'pending'",
        "unpaid" => "a.approval_status = 'approved' and not a.is_paid",
        "active" => "a.campaign_status = 'active' and a.approval_status = 'approved' and a.is_paid",
        "ended" => "a.campaign_status = 'ended'",
        "rejected" => "a.approval_status = 'rejected'",
        _ => "true",
    };
    let page = req.page();
    let rows = format!(
        "select a.*, p.id as \"business.id\", p.name as \"business.name\", p.type as \"business.type\", p.slug as \"business.slug\", {TARGETS} \
         from advertisements a join business_partners p on p.id = a.business_partner_id where {wanted} order by a.submitted_at desc limit $1 offset $2"
    );
    let total = format!("select count(*) from advertisements a where {wanted}");
    let rows = sqlx::query(AssertSqlSafe(rows))
        .bind(page.limit)
        .bind(page.offset());
    let (rows, total) = tokio::try_join!(
        db::all(&req.app.db, rows),
        db::count(&req.app.db, sqlx::query(AssertSqlSafe(total))),
    )?;
    page.reply(&rows, total, "Ad campaigns retrieved successfully")
}

/// What a visitor may see of an ad.
fn public(ad: &Value) -> Value {
    json!({
        "id": ad["id"], "businessPartnerId": ad["businessPartnerId"], "title": ad["title"], "description": ad["description"],
        "imageUrl": ad["imageUrl"], "ctaLabel": ad["ctaLabel"], "ctaUrl": ad["ctaUrl"], "placementSlot": ad["placementSlot"],
    })
}

async fn detail(viewer: Option<Viewer>, req: Req) -> Reply {
    let ad = find(&req).await?;
    let all = match viewer {
        None => false,
        Some(viewer) => {
            viewer.is_admin || owner(&req.app, &ad["businessPartnerId"]).await? == Some(viewer.id)
        }
    };
    if !all && (ad["approvalStatus"] != "approved" || ad["campaignStatus"] != "active") {
        return Err(ApiError::forbidden("Not authorized to view this ad"));
    }
    ok(
        if all { ad } else { public(&ad) },
        "Ad retrieved successfully",
    )
}

async fn retarget(user: User, req: Req) -> Reply {
    let app = &req.app;
    let ad = find_own(&req, &user, "Not authorized to update this ad").await?;
    save_targets(app, str(&ad["id"]), &req, true).await?;
    forget_live(app).await;
    let query = format!("select {TARGETS} from advertisements a where a.id = $1");
    let query = sqlx::query(AssertSqlSafe(query)).bind(str(&ad["id"]));
    let mut saved = db::one(&app.db, query).await?;
    ok(saved["targets"].take(), "Ad targeting updated successfully")
}

async fn remove(user: User, req: Req) -> Reply {
    let ad = find_own(&req, &user, "Not authorized to delete this ad").await?;
    sqlx::query("delete from advertisements where id = $1")
        .bind(str(&ad["id"]))
        .execute(&req.app.db)
        .await?;
    forget_live(&req.app).await;
    no_content()
}

/// An approved and paid ad starts now, or on its later start date, and runs for the months bought.
fn go_live(ad: &Value) -> Value {
    let now = Utc::now();
    let start = time(&ad["startDate"]).map_or(now, |start| start.max(now));
    let end = match &ad["endDate"] {
        Value::Null => {
            let months = ad["durationMonths"].as_u64().unwrap_or(1);
            let day = u32::try_from(months)
                .ok()
                .and_then(|months| timeline::months_after(start.date_naive(), months));
            let end = day.map_or(start, |day| day.and_time(start.time()).and_utc());
            http::iso(&end).into()
        }
        end => end.clone(),
    };
    json!({ "campaignStatus": "active", "startDate": http::iso(&start), "endDate": end })
}

async fn approve(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let ad = find(&req).await?;
    let paid = ad["isPaid"] == true;
    let mut fields = json!({
        "isApproved": true, "approvalStatus": "approved", "approvedBy": user.id, "approvedAt": http::now(),
        "rejectedBy": null, "rejectedAt": null, "rejectionReason": null,
    });
    if paid {
        merge(&mut fields, go_live(&ad));
    }
    let updated = change(&req.app, &ad, &fields).await?;
    let title = str(&ad["title"]);
    let text = format!("Your ad campaign \"{title}\" has been approved and can now go live.");
    let data = json!({ "adId": ad["id"], "adTitle": title });
    tell_owner(
        &req.app,
        &user,
        &ad,
        ("ad_approved", "Ad Campaign Approved"),
        text,
        data,
    )
    .await?;
    let message = if paid {
        "Ad campaign approved and live"
    } else {
        "Ad campaign approved — it goes live once marked paid"
    };
    ok(updated, message)
}

async fn tell_owner(
    app: &App,
    user: &User,
    ad: &Value,
    (kind, title): (&str, &str),
    message: String,
    data: Value,
) -> Result<(), ApiError> {
    if let Some(owner) = owner(app, &ad["businessPartnerId"]).await? {
        let note = Note {
            to: &owner,
            from: Some(&user.id),
            kind,
            title,
            message,
            data,
        };
        notify::send(app, note).await;
    }
    Ok(())
}

async fn reject(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let reason = req.field("reason");
    if !is_truthy(reason) {
        return Err(invalid("reason", "Rejection reason is required"));
    }
    let ad = find(&req).await?;
    let fields = json!({
        "isApproved": false, "approvalStatus": "rejected", "rejectedBy": user.id, "rejectedAt": http::now(), "rejectionReason": reason,
        "approvedBy": null, "approvedAt": null, "campaignStatus": "paused",
    });
    let updated = change(&req.app, &ad, &fields).await?;
    let title = str(&ad["title"]);
    let text = format!(
        "Your ad campaign \"{title}\" has been rejected. Reason: {}",
        http::text(reason)
    );
    let data = json!({ "adId": ad["id"], "adTitle": title, "rejectionReason": reason });
    tell_owner(
        &req.app,
        &user,
        &ad,
        ("ad_rejected", "Ad Campaign Rejected"),
        text,
        data,
    )
    .await?;
    ok(updated, "Ad campaign rejected")
}

async fn mark_paid(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let ad = find(&req).await?;
    if ad["isPaid"] == true {
        return ok(ad, "Already marked paid");
    }
    let mut fields = json!({ "isPaid": true, "paidAt": http::now() });
    // Ads from before prices existed get one now.
    if ad["priceAmount"] == 0 {
        let views = match &ad["viewQuota"] {
            Value::Null => json!(10_000),
            views => views.clone(),
        };
        let prices = current_prices(&req.app).await?;
        let bought = order(
            &ad["billingModel"],
            Some(&ad["durationMonths"]),
            &views,
            &prices,
        );
        let bought = bought
            .map_err(|message| ApiError::bad(format!("Cannot price this campaign: {message}")))?;
        merge(&mut fields, bought);
    }
    let approved = ad["approvalStatus"] == "approved";
    if approved {
        merge(&mut fields, go_live(&ad));
    }
    let message = if approved {
        "Payment recorded — campaign is live"
    } else {
        "Payment recorded — campaign goes live once approved"
    };
    ok(change(&req.app, &ad, &fields).await?, message)
}

// On the site

/// The ads running now, with every place and tour type each is for.
async fn live(app: &App) -> Result<Arc<Vec<Value>>, ApiError> {
    let mut kept = app.live_ads.lock().await;
    if let Some((at, ads)) = &*kept
        && at.elapsed() < LIVE_FOR
    {
        return Ok(ads.clone());
    }
    sqlx::query(
        "update advertisements set campaign_status = 'ended', updated_at = now() where campaign_status = 'active' \
         and (end_date < now() or (billing_model = 'per_view' and impression_count >= view_quota))",
    )
    .execute(&app.db)
    .await?;
    let query = "select a.*, p.id as \"business.id\", p.name as \"business.name\", p.slug as \"business.slug\", p.type as \"business.type\", \
           array_remove(p.destination_id || array(select destination_id from ad_destination_targets where ad_id = a.id) \
             || array(select destination_id from business_partner_destinations where business_partner_id = p.id), null) as places, \
           array(select category_id from ad_category_targets where ad_id = a.id) as kinds \
         from advertisements a join business_partners p on p.id = a.business_partner_id \
         where a.campaign_status = 'active' and a.approval_status = 'approved' and a.is_paid and p.is_active \
           and (a.start_date is null or a.start_date <= now()) and (a.end_date is null or a.end_date >= now())";
    let ads = Arc::new(db::all(&app.db, sqlx::query(query)).await?);
    *kept = Some((Instant::now(), ads.clone()));
    Ok(ads)
}

/// What a page is about.
#[derive(Default)]
struct About {
    places: HashSet<String>,
    kinds: HashSet<String>,
}

impl About {
    fn add(&mut self, places: Vec<String>, kinds: Vec<String>) {
        self.places.extend(places);
        self.kinds.extend(kinds);
    }

    /// How well an ad fits, or `None` when it doesn't. A place counts for more than a tour type.
    fn fit(&self, ad: &Value) -> Option<u32> {
        let hits = |field: &str, wanted: &HashSet<String>| {
            let mine: HashSet<&str> = ad[field]
                .as_array()
                .into_iter()
                .flatten()
                .map(str)
                .collect();
            let hits = mine.iter().filter(|id| wanted.contains(**id)).count();
            (!mine.is_empty()).then(|| u32::try_from(hits).unwrap_or(u32::MAX))
        };
        match (hits("places", &self.places), hits("kinds", &self.kinds)) {
            (None, None) | (Some(0), _) | (_, Some(0)) => None,
            (places, kinds) => Some(places.unwrap_or(0) * 10 + kinds.unwrap_or(0)),
        }
    }
}

async fn placements(req: Req) -> Reply {
    let app = &req.app;
    let slot = req.query.text("placementSlot").unwrap_or_default();
    if !SLOTS.contains(&slot) {
        return Err(invalid("placementSlot", BAD_SLOT));
    }
    let limit = req.query.integer("limit").filter(|limit| *limit != 0);
    let limit = usize::try_from(limit.unwrap_or(3).min(10)).unwrap_or(0);
    let sent = |name: &str| {
        let text = req.query.text(name).unwrap_or_default();
        ids(&text.into()).unwrap_or_default()
    };
    let mut about = About::default();
    about.add(sent("destinationIds"), sent("categoryIds"));
    about.add(sent("destinationId"), sent("categoryId"));
    if let Some(tour) = req.query.text("tourId") {
        let (places, kinds) = about_tour(app, tour).await?;
        about.add(places, kinds);
    }
    if let Some(q) = req.query.text("q") {
        let q: String = q.trim().chars().take(80).collect();
        if q.chars().count() >= 2 {
            let (places, kinds): (Vec<String>, Vec<String>) = sqlx::query_as(
                "select array(select id from global_destinations where approval_status = 'approved' and name ilike $1 limit 20), \
                   array(select id from global_categories where approval_status = 'approved' and name ilike $1 limit 20)",
            )
            .bind(contains(&q))
            .fetch_one(&app.db)
            .await?;
            about.add(places, kinds);
        }
    }
    let number = |name| req.query.text(name).and_then(crate::query::strict_number);
    if let (Some(lat), Some(lng)) = (number("lat"), number("lng"))
        && lat.abs() <= 90.0
        && lng.abs() <= 180.0
    {
        let near = nearby(app, lat, lng).await?;
        if !near.is_empty() {
            about.places = near.into_iter().collect();
        }
    }
    let mut found: Vec<(u32, u8, Value)> = Vec::new();
    if !about.places.is_empty() || !about.kinds.is_empty() {
        for ad in live(app).await?.iter() {
            let here = str(&ad["placementSlot"]);
            let fits = here == slot || (TOUR_SLOTS.contains(&slot) && TOUR_SLOTS.contains(&here));
            if let Some(score) = about.fit(ad).filter(|_| fits) {
                let mut shown = public(ad);
                shown["business"] = ad["business"].clone();
                // Ads that fit equally well take turns.
                found.push((score, storage::random::<1>()[0], shown));
            }
        }
    }
    found.sort_by_key(|(score, turn, _)| std::cmp::Reverse((*score, *turn)));
    let ads: Vec<Value> = found.into_iter().take(limit).map(|(_, _, ad)| ad).collect();
    ok(ads, "Ads retrieved successfully")
}

/// The three closest places within 100 km.
async fn nearby(app: &App, lat: f64, lng: f64) -> Result<Vec<String>, ApiError> {
    let query = sqlx::query_scalar(
        "select id from (select id, 2 * 6371 * asin(least(1, sqrt(sin(radians(latitude - $1) / 2) ^ 2 \
             + cos(radians($1)) * cos(radians(latitude)) * sin(radians(longitude - $2) / 2) ^ 2))) as km \
           from global_destinations where approval_status = 'approved' and latitude is not null and longitude is not null) d \
         where km <= 100 order by km limit 3",
    );
    Ok(query.bind(lat).bind(lng).fetch_all(&app.db).await?)
}

/// A tour's places (its own, those its days name, its suppliers' home towns) and its types.
async fn about_tour(app: &App, tour: &str) -> Result<(Vec<String>, Vec<String>), ApiError> {
    let key = format!("ads:tour-ctx:{tour}");
    let found = app.cache.lookup(&key).await;
    let known = found
        .value
        .and_then(|text| serde_json::from_str::<Value>(&text).ok());
    if let Some(known) = known {
        return Ok((
            ids(&known["destinationIds"]).unwrap_or_default(),
            ids(&known["categoryIds"]).unwrap_or_default(),
        ));
    }
    let about: Option<(Vec<String>, Vec<String>)> = sqlx::query_as(
        "select array(select t.destination_id where t.destination_id is not null \
             union select d.id from global_destinations d where d.approval_status = 'approved' and length(d.name) >= 3 and exists ( \
               select 1 from jsonb_path_query(coalesce(t.itinerary, '[]'), 'lax $[*].destination') as v(place) \
               where jsonb_typeof(v.place) = 'string' and (v.place #>> '{}') ilike '%' || d.name || '%') \
             union select p.destination_id from tour_itinerary_partners l join business_partners p on p.id = l.business_partner_id \
               where l.tour_id = t.id and p.destination_id is not null), \
           array(select category_id from tour_categories where tour_id = t.id) \
         from tours t where t.id = $1",
    )
    .bind(tour)
    .fetch_optional(&app.db)
    .await?;
    let Some((places, kinds)) = about else {
        return Ok(Default::default());
    };
    let text = json!({ "destinationIds": places, "categoryIds": kinds }).to_string();
    app.cache
        .store(&key, &text, 600, found.epoch.as_deref())
        .await;
    Ok((places, kinds))
}

/// Whether this visitor has not been counted for this ad lately.
async fn is_new(req: &Req, what: &str, ad: &str) -> bool {
    let agent = req
        .headers
        .get("user-agent")
        .and_then(|agent| agent.to_str().ok());
    let who = format!("{}|{}", req.ip(), agent.unwrap_or_default());
    let who = storage::hex(&Sha1::digest(who)[..10]);
    let key = format!("ads:{what}:{ad}:{who}");
    req.app.cache.try_lock(&key, COUNT_AGAIN_SECONDS).await
}

async fn count_views(req: Req) -> Reply {
    let app = &req.app;
    let mut seen = HashSet::new();
    let sent = ids(req.field("adIds")).unwrap_or_default();
    let sent: Vec<String> = sent
        .into_iter()
        .filter(|id| seen.insert(id.clone()))
        .take(10)
        .collect();
    if sent.is_empty() {
        return ok(json!({ "counted": 0 }), "Nothing to record");
    }
    let mut new = Vec::new();
    for id in sent {
        if is_new(&req, "view", &id).await {
            new.push(id);
        }
    }
    if new.is_empty() {
        return ok(json!({ "counted": 0 }), "Already counted");
    }
    let counted: Vec<(String, bool)> = sqlx::query_as(
        "with counted as (update advertisements set impression_count = impression_count + 1 where id = any($1) and campaign_status = 'active' \
             and (billing_model <> 'per_view' or view_quota is null or impression_count < view_quota) \
             returning id, coalesce(billing_model = 'per_view' and impression_count >= view_quota, false) as used_up), \
           today as (insert into ad_daily_stats as s (ad_id, date, impressions, clicks) select id, $2, 1, 0 from counted \
             on conflict (ad_id, date) do update set impressions = s.impressions + 1) \
         select id, used_up from counted",
    )
    .bind(new)
    .bind(Utc::now().date_naive())
    .fetch_all(&app.db)
    .await?;
    let count = counted.len();
    let used_up: Vec<String> = counted
        .into_iter()
        .filter_map(|(id, used_up)| used_up.then_some(id))
        .collect();
    if !used_up.is_empty() {
        sqlx::query("update advertisements set campaign_status = 'ended', updated_at = now() where id = any($1)")
            .bind(used_up)
            .execute(&app.db)
            .await?;
        forget_live(app).await;
    }
    ok(json!({ "counted": count }), "Views recorded")
}

async fn count_click(req: Req) -> Reply {
    let ad = find(&req).await?;
    let id = str(&ad["id"]);
    if is_new(&req, "click", id).await {
        sqlx::query(
            "with counted as (update advertisements set click_count = click_count + 1 where id = $1 returning id) \
             insert into ad_daily_stats as s (ad_id, date, impressions, clicks) select id, $2, 0, 1 from counted \
             on conflict (ad_id, date) do update set clicks = s.clicks + 1",
        )
        .bind(id)
        .bind(Utc::now().date_naive())
        .execute(&req.app.db)
        .await?;
    }
    ok(json!({ "ctaUrl": ad["ctaUrl"] }), "Click recorded")
}

async fn stats(user: User, req: Req) -> Reply {
    let ad = find_own(&req, &user, "Not authorized to view stats for this ad").await?;
    let days = req.query.integer("days").filter(|days| *days != 0);
    let days = days.unwrap_or(30).clamp(1, 365);
    let since = Utc::now().date_naive() - chrono::Duration::days(days - 1);
    let query = sqlx::query(
        "select date, impressions, clicks from ad_daily_stats where ad_id = $1 and date >= $2 order by date",
    );
    let daily = db::all(&req.app.db, query.bind(str(&ad["id"])).bind(since)).await?;
    let count = |name: &str| ad[name].as_f64().unwrap_or(0.0);
    let (views, clicks) = (count("impressionCount"), count("clickCount"));
    let left = ad["viewQuota"]
        .as_f64()
        .map(|quota| crate::json::number((quota - views).max(0.0)));
    let days_left = time(&ad["endDate"]).map(|end| {
        let ms = (end - Utc::now()).num_milliseconds();
        (ms.div_euclid(86_400_000) + i64::from(ms.rem_euclid(86_400_000) != 0)).max(0)
    });
    let ratio = if views > 0.0 { clicks / views } else { 0.0 };
    let data = json!({
        "totalImpressions": ad["impressionCount"], "totalClicks": ad["clickCount"], "ctr": crate::json::number(ratio),
        "billingModel": ad["billingModel"], "viewQuota": ad["viewQuota"], "viewsRemaining": left,
        "startDate": ad["startDate"], "endDate": ad["endDate"], "daysRemaining": days_left,
        "priceAmount": ad["priceAmount"], "currency": ad["currency"], "isPaid": ad["isPaid"], "daily": daily,
    });
    ok(data, "Ad stats retrieved successfully")
}

/// Where an ad appears now, or why it doesn't.
async fn whereabouts(user: User, req: Req) -> Reply {
    let app = &req.app;
    let ad = find_own(&req, &user, "Not authorized to view this ad").await?;
    let id = str(&ad["id"]);
    // Home first, then the business's other places, then those chosen for the ad.
    let places = sqlx::query(
        "select id, name, (array['business location', 'business listing', 'ad targeting'])[source] as source from ( \
           select distinct on (d.id) d.id, d.name, x.source from advertisements a join business_partners p on p.id = a.business_partner_id \
             cross join lateral (select p.destination_id as id, 1 as source \
               union all select destination_id, 2 from business_partner_destinations where business_partner_id = p.id \
               union all select destination_id, 3 from ad_destination_targets where ad_id = a.id) x \
             join global_destinations d on d.id = x.id where a.id = $1 order by d.id, x.source) s order by s.source",
    );
    let kinds = sqlx::query(
        "select c.id, c.name from ad_category_targets x join global_categories c on c.id = x.category_id where x.ad_id = $1",
    );
    let business = db::find(&app.db, "business_partners", str(&ad["businessPartnerId"]));
    let (places, kinds, business) = tokio::try_join!(
        db::all(&app.db, places.bind(id)),
        db::all(&app.db, kinds.bind(id)),
        business,
    )?;

    let now = Utc::now();
    let mut blockers: Vec<String> = Vec::new();
    let mut block = |text: &str| blockers.push(text.to_owned());
    match str(&ad["approvalStatus"]) {
        "approved" => {}
        "rejected" => block("Rejected by admin"),
        _ => block("Waiting for admin review"),
    }
    if ad["isPaid"] != true {
        block("Payment not confirmed (admin must click \"Mark paid\")");
    }
    match str(&ad["campaignStatus"]) {
        "paused" => block("Paused"),
        "draft" => block("Not started"),
        "ended" => block("Campaign has ended"),
        _ => {}
    }
    if let Some(start) = time(&ad["startDate"]).filter(|start| *start > now) {
        block(&format!("Starts {}", start.date_naive()));
    }
    if let Some(end) = time(&ad["endDate"]).filter(|end| *end < now) {
        block(&format!("Ended {}", end.date_naive()));
    }
    let used_up = ad["viewQuota"]
        .as_i64()
        .is_some_and(|quota| ad["impressionCount"].as_i64().unwrap_or(0) >= quota);
    if ad["billingModel"] == "per_view" && used_up {
        block("All bought views used");
    }
    if business.is_some_and(|business| business["isActive"] != true) {
        block("Business is deactivated");
    }
    if places.is_empty() && kinds.is_empty() {
        block("No places or tour types — nothing to match");
    }

    let names = |rows: &[Value], between: &str| {
        let names: Vec<&str> = rows.iter().map(|row| str(&row["name"])).collect();
        names.join(between)
    };
    let (place_names, kind_names) = (names(&places, ", "), names(&kinds, " or "));
    let mut surfaces: Vec<String> = Vec::new();
    let (mut tours, mut count) = (Vec::new(), 0);
    let mut nowhere = false;
    let slot = str(&ad["placementSlot"]);
    if TOUR_SLOTS.contains(&slot) && !(places.is_empty() && kinds.is_empty()) {
        (tours, count) = matching_tours(app, &places, &kinds).await?;
        surfaces.push(if count > 0 {
            let s = if count == 1 { "" } else { "s" };
            format!("Sidebar of {count} tour page{s} (listed below)")
        } else {
            "Tour pages: no published tour matches yet".to_owned()
        });
        if places.is_empty() {
            surfaces.push(format!("Tours listing filtered by {kind_names}"));
        } else if kinds.is_empty() {
            surfaces.push(format!(
                "Tours listing filtered by {place_names}, and searches for those names"
            ));
            surfaces.push(format!("Destination pages: {place_names}"));
        } else {
            surfaces.push(format!(
                "Tours listing when filtered by {place_names} together with {kind_names}"
            ));
            surfaces.push("Not on destination pages (those have no tour type to match)".to_owned());
        }
    } else if slot == "hotel_page" {
        surfaces.push(if places.is_empty() {
            "Business profile pages: no places to match".to_owned()
        } else {
            format!("Business profile pages of hotels/guesthouses in {place_names}")
        });
    } else if slot == "homepage" {
        nowhere = true;
        surfaces.push("Placement \"homepage\": the site has no homepage ad slot, so this ad is never shown. Edit it to a tour placement.".to_owned());
        blockers.push("Placement \"homepage\" is not shown anywhere on the site".to_owned());
    }
    let data = json!({
        "serving": blockers.is_empty() && !surfaces.is_empty() && !nowhere, "blockers": blockers, "places": places, "tourTypes": kinds,
        "tours": tours, "tourCount": count, "surfaces": surfaces,
    });
    ok(data, "Ad placement preview")
}

/// Published tours at one of the places and of one of the types: the first 50, and how many there are.
async fn matching_tours(
    app: &App,
    places: &[Value],
    kinds: &[Value],
) -> Result<(Vec<Value>, i64), ApiError> {
    let ids = |rows: &[Value]| -> Vec<String> {
        rows.iter().map(|row| str(&row["id"]).to_owned()).collect()
    };
    let (places, kinds) = (ids(places), ids(kinds));
    let wanted = "from tours t where t.tour_status = 'Published' \
        and (cardinality($1::text[]) = 0 or t.destination_id = any($1) \
          or exists (select 1 from tour_itinerary_partners l join business_partners p on p.id = l.business_partner_id where l.tour_id = t.id and p.destination_id = any($1)) \
          or exists (select 1 from jsonb_path_query(coalesce(t.itinerary, '[]'), 'lax $.**.destination') as v(place) \
            join global_destinations d on d.id = any($1) and length(d.name) >= 3 \
            where jsonb_typeof(v.place) = 'string' and (v.place #>> '{}') ilike '%' || d.name || '%')) \
        and (cardinality($2::text[]) = 0 or exists (select 1 from tour_categories c where c.tour_id = t.id and c.category_id = any($2)))";
    let rows = format!("select t.id, t.title {wanted} order by t.title limit 50");
    let total = format!("select count(*) {wanted}");
    let bound = |sql: String| {
        sqlx::query(AssertSqlSafe(sql))
            .bind(places.clone())
            .bind(kinds.clone())
    };
    Ok(tokio::try_join!(
        db::all(&app.db, bound(rows)),
        db::count(&app.db, bound(total)),
    )?)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn orders_are_priced_like_the_form_quotes_them() {
        let prices = json!({ "monthlyPrice": 5000, "pricePer100Views": 50, "currency": "NPR" });
        let bought = |model: &str, months: Value, views: Value| {
            order(&model.into(), Some(&months), &views, &prices)
        };
        let monthly = bought("monthly", json!("3"), Value::Null).unwrap();
        assert_eq!(monthly["priceAmount"], 15000);
        let views = bought("per_view", json!(""), json!(250)).unwrap();
        assert_eq!(
            (&views["viewQuota"], &views["priceAmount"]),
            (&json!(300), &json!(150))
        );
        for (model, months, views) in [
            ("weekly", json!(1), json!(100)),
            ("monthly", json!(13), Value::Null),
            ("per_view", json!(1), json!(50)),
        ] {
            assert!(bought(model, months, views).is_err());
        }
    }

    #[test]
    fn an_ad_must_match_every_kind_of_target_it_has() {
        let mut about = About::default();
        about.add(vec!["a".to_owned()], Vec::new());
        assert_eq!(
            about.fit(&json!({ "places": ["a", "b"], "kinds": [] })),
            Some(10)
        );
        assert_eq!(about.fit(&json!({ "places": ["a"], "kinds": ["x"] })), None);
        assert_eq!(about.fit(&json!({ "places": [], "kinds": [] })), None);
    }
}
