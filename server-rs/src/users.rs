//! Accounts: a person's own profile, saved tours and settings, and the admin's user and seller lists.

use axum::{
    Router,
    extract::DefaultBodyLimit,
    http::StatusCode,
    routing::{get, patch, post},
};
use regex::Regex;
use serde_json::{Map, Value, json};
use sqlx::AssertSqlSafe;

use crate::{
    app::{App, AppState},
    auth::{self, User},
    db, email,
    http::{self, Reply, Req, Uploads, or_null},
    json::is_truthy,
    logins::{self, Purpose},
    reply::{self, ApiError},
    secret, storage,
};

const PICTURE: Uploads = Uploads {
    fields: &[("avatar", 1)],
    types: &["image/jpeg", "image/png", "image/gif"],
    max_bytes: 5 << 20,
    refusal: "Invalid file type. Only JPEG, PNG, and GIF images are allowed or file extension does not match",
};
const SELLER_PAPERS: Uploads = Uploads {
    fields: &[
        ("businessRegistration", 5),
        ("taxRegistration", 5),
        ("idVerification", 5),
        ("bankStatement", 5),
        ("businessInsurance", 5),
        ("businessLicense", 5),
    ],
    types: &["image/jpeg", "image/png", "application/pdf"],
    max_bytes: 10 << 20,
    refusal: "Invalid file type. Only JPEG, PNG, and PDF files are allowed or file extension does not match",
};
/// shortcut: a form is held in memory while it is read, write files to disk if sellers need to send more at once
const LARGEST_FORM: usize = 100 << 20;

const ROLES: [&str; 10] = [
    "user",
    "admin",
    "seller",
    "subscriber",
    "guide",
    "hotel",
    "guesthouse",
    "restaurant",
    "transport",
    "advertiser",
];

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(list))
        .route("/me", get(me).patch(edit_me))
        .route("/me/password", patch(change_password))
        .route("/me/wishlist", get(wishlist).post(save_tour))
        .route("/me/wishlist/{tour_id}", axum::routing::delete(forget_tour))
        .route("/me/reviews", get(my_reviews))
        .route("/me/comments", get(my_comments))
        .route("/me/payment-methods", get(cards).put(set_cards))
        .route("/me/avatar", post(set_picture).get(picture))
        .route("/me/settings", get(settings).patch(set_settings))
        .route("/me/settings/key", get(settings_key))
        .route("/role-counts", get(role_counts))
        .route("/directory", get(directory))
        .route("/seller-applications", get(applications))
        .route("/view-as", axum::routing::delete(stop_viewing))
        .route("/{user_id}/view-as", post(view_as))
        .route("/{user_id}", get(one).patch(edit).delete(remove))
        .route("/{user_id}/role", patch(set_role))
        .route("/{user_id}/approve-seller", patch(approve_seller))
        .route("/{user_id}/reject-seller", patch(reject_seller))
        .route("/{user_id}/seller-status", patch(seller_status))
        .route(
            "/{user_id}/delete-seller",
            axum::routing::delete(remove_seller),
        )
        .layer(DefaultBodyLimit::max(LARGEST_FORM))
}

fn plain(body: &Value) -> Reply {
    Ok(reply::value(StatusCode::OK, body))
}

fn missing() -> ApiError {
    ApiError::missing("User not found")
}

pub async fn find(app: &App, id: &str) -> Result<Value, ApiError> {
    let query = sqlx::query("select * from users where id = $1").bind(id);
    db::first(&app.db, query).await?.ok_or_else(missing)
}

/// Changes a user and clears what was cached about them.
pub async fn save(app: &App, id: &str, fields: &Value) -> Result<Option<Value>, ApiError> {
    let account = db::update(&app.db, "users", id, fields).await?;
    if account.is_some() {
        let shown = ["name", "email", "phone", "avatar", "role", "sellerInfo"];
        app.invalidate_user(id, shown.iter().any(|field| fields.get(field).is_some()))
            .await;
    }
    Ok(account)
}

fn without_password(mut account: Value) -> Value {
    if let Some(fields) = account.as_object_mut() {
        fields.shift_remove("password");
    }
    account
}

// Your own account

async fn me(user: User, req: Req) -> Reply {
    let can_view_as = !user.viewed && is_main_admin(&req.app, &user.id, &user.role);
    let account = if user.account.is_null() {
        find(&req.app, &user.id).await?
    } else {
        user.account
    };
    // Never a session of the person looked at.
    if !user.viewed {
        req.cookies.add(&auth::session_cookie(
            &req.app,
            &user.id,
            &user.role,
            user.keep_signed_in,
        )?);
    }
    let info = &account["sellerInfo"];
    let status = match info {
        Value::Null => "none",
        info if is_truthy(&info["isApproved"]) => "approved",
        info if is_truthy(&info["rejectionReason"]) => "rejected",
        _ => "pending",
    };
    http::ok(
        json!({
            "id": account["id"], "name": account["name"], "email": account["email"], "roles": account["role"],
            "phone": account["phone"], "verified": account["verified"], "avatar": account["avatar"],
            "sellerStatus": status, "sellerInfo": info,
            "viewed": user.viewed, "canViewAs": can_view_as,
        }),
        "User data retrieved successfully",
    )
}

// Looking at the site as someone else

pub fn is_main_admin(app: &App, id: &str, role: &str) -> bool {
    role == "admin" && app.config.main_admin.as_deref() == Some(id)
}

async fn view_as(user: User, req: Req) -> Reply {
    if !is_main_admin(&req.app, &user.id, &user.role) {
        return Err(ApiError::forbidden(
            "Only the main admin can view the site as someone else.",
        ));
    }
    let target = req.param("user_id");
    if auth::viewable(&req.app, target).await?.is_none() {
        return Err(ApiError::bad(
            "This account can't be viewed. Admin accounts never can.",
        ));
    }
    req.cookies
        .add(&auth::view_cookie(&req.app, &user.id, target)?);
    tracing::info!(admin = user.id, target, "account viewed by the main admin");
    http::ok(json!({ "id": target }), "Viewing this account")
}

async fn stop_viewing(req: Req) -> Reply {
    req.cookies
        .add(&auth::expired_cookie(&req.app, auth::VIEW_COOKIE));
    http::ok(Value::Null, "Back to your own account")
}

const BANK: [&str; 4] = [
    "bankName",
    "accountNumber",
    "accountHolderName",
    "branchCode",
];

/// The seller details with the bank fields that were sent, or `None` when none was filled in.
fn with_bank(account: &Value, req: &Req) -> Option<Value> {
    if !BANK.iter().any(|field| is_truthy(req.field(field))) {
        return None;
    }
    let mut info = account["sellerInfo"]
        .as_object()
        .cloned()
        .unwrap_or_default();
    let mut bank = info
        .get("bankDetails")
        .and_then(Value::as_object)
        .cloned()
        .unwrap_or_default();
    bank.extend(
        BANK.iter()
            .filter_map(|field| Some(((*field).to_owned(), req.sent(field)?.clone()))),
    );
    info.insert("bankDetails".to_owned(), bank.into());
    Some(info.into())
}

fn sent_or(req: &Req, field: &str, account: &Value) -> Value {
    let sent = req.field(field);
    if is_truthy(sent) {
        sent.clone()
    } else {
        account[field].clone()
    }
}

async fn edit_me(user: User, req: Req) -> Reply {
    let papers = req.uploads(&SELLER_PAPERS)?;
    let account = find(&req.app, &user.id).await?;
    // The "Become a seller" page sends its form here too.
    if ["companyName", "companyRegistrationNumber", "sellerType"]
        .iter()
        .all(|field| is_truthy(req.field(field)))
    {
        return apply_as_seller(&req, &account, &papers).await;
    }
    let mut fields = json!({ "name": sent_or(&req, "name", &account), "phone": sent_or(&req, "phone", &account) });
    let address = logins::normal(req.field("email").as_str().unwrap_or_default());
    // A new address counts as unverified until its owner opens the link sent there. Until then the real owner
    // signing in with Google or Facebook takes the account over instead of walking into someone else's.
    let new_address =
        !address.is_empty() && address != logins::normal(&http::text(&account["email"]));
    if new_address {
        if logins::by_email(&req.app, &address)
            .await?
            .is_some_and(|other| other["id"] != account["id"])
        {
            return Err(ApiError::conflict(
                "Another account already uses this email address.",
            ));
        }
        fields["email"] = address.into();
        fields["verified"] = false.into();
    }
    if let Some(info) = with_bank(&account, &req) {
        fields["sellerInfo"] = info;
    }
    let account = save(&req.app, &user.id, &fields)
        .await?
        .ok_or_else(missing)?;
    if new_address && !req.app.config.development {
        let token = logins::email_token(&req.app, &account, Purpose::VerifyEmail)?;
        email::verify_address(
            &req.app,
            &http::text(&account["email"]),
            &http::text(&account["name"]),
            &token,
        )
        .await;
    }
    plain(&without_password(account))
}

/// Copies the fields that were sent.
fn picked(req: &Req, fields: &[&str]) -> Map<String, Value> {
    fields
        .iter()
        .filter_map(|field| Some(((*field).to_owned(), req.sent(field)?.clone())))
        .collect()
}

async fn apply_as_seller(req: &Req, account: &Value, papers: &[&http::Upload]) -> Reply {
    let before = &account["sellerInfo"];
    if is_truthy(&before["isApproved"]) {
        return Err(ApiError::bad(
            "You already have an approved seller account.",
        ));
    }
    let documents = save_papers(&req.app, "admin/seller-documents", papers).await?;
    let uploaded: Vec<String> = documents.keys().cloned().collect();
    let mut info = picked(
        req,
        &[
            "companyName",
            "companyRegistrationNumber",
            "companyType",
            "registrationDate",
            "taxId",
            "website",
            "contactPerson",
            "phone",
            "alternatePhone",
            "businessDescription",
            "sellerType",
        ],
    );
    let website = req.field("website");
    info.insert(
        "website".to_owned(),
        if is_truthy(website) {
            website.clone()
        } else {
            "".into()
        },
    );
    info.insert(
        "businessAddress".to_owned(),
        picked(req, &["address", "city", "state", "postalCode", "country"]).into(),
    );
    info.insert("bankDetails".to_owned(), picked(req, &BANK).into());
    info.insert("documents".to_owned(), documents.into());
    info.insert("isApproved".to_owned(), false.into());
    info.insert("appliedAt".to_owned(), http::now().into());
    info.insert(
        "reapplicationCount".to_owned(),
        (before["reapplicationCount"].as_i64().unwrap_or(0) + 1).into(),
    );
    let id = http::text(&account["id"]);
    let account = save(&req.app, &id, &json!({ "sellerInfo": info }))
        .await?
        .ok_or_else(missing)?;
    http::ok(
        json!({ "user": without_password(account), "documentsUploaded": uploaded }),
        "Seller application submitted successfully. It will be reviewed by our team.",
    )
}

/// Saves onboarding papers and describes them per form field.
pub async fn save_papers(
    app: &App,
    folder: &str,
    papers: &[&http::Upload],
) -> Result<Map<String, Value>, ApiError> {
    let mut documents = Map::new();
    for paper in papers {
        let stored = storage::save(app, folder, paper).await?;
        let saved = json!({
            "public_id": stored.key,
            "secure_url": stored.url,
            "original_filename": paper.name,
            "bytes": paper.bytes.len(),
            "format": paper.name.rsplit('.').next().unwrap_or_default(),
            "resource_type": paper.mime,
        });
        let list = documents
            .entry(paper.field.clone())
            .or_insert_with(|| json!([]));
        if let Some(list) = list.as_array_mut() {
            list.push(saved);
        }
    }
    Ok(documents)
}

async fn change_password(user: User, req: Req) -> Reply {
    let (current, new) = (req.field("currentPassword"), req.field("newPassword"));
    if !is_truthy(current) || !is_truthy(new) {
        return Err(ApiError::bad(
            "Current password and new password are required",
        ));
    }
    let Some(new) = new.as_str().filter(|new| new.chars().count() >= 6) else {
        return Err(ApiError::bad("New password must be at least 6 characters"));
    };
    let account = find(&req.app, &user.id).await?;
    if !logins::matches(http::text(current), &account).await {
        return Err(ApiError::bad("Current password is incorrect"));
    }
    save(
        &req.app,
        &user.id,
        &json!({ "password": logins::hash(new.to_owned()).await? }),
    )
    .await?;
    plain(&json!({ "message": "Password changed successfully" }))
}

async fn wishlist(user: User, req: Req) -> Reply {
    let query = sqlx::query(
        "select t.id as tour_id, t.title, t.code, t.cover_image, t.price, w.created_at as saved_at \
         from user_wishlists w join tours t on t.id = w.tour_id where w.user_id = $1 order by w.created_at desc",
    );
    http::ok(
        db::all(&req.app.db, query.bind(&user.id)).await?,
        "Bookmarks retrieved",
    )
}

async fn save_tour(user: User, req: Req) -> Reply {
    let id = req.trimmed("tourId");
    if id.is_empty() || id.len() > 80 {
        return Err(ApiError::bad("A tour id is required"));
    }
    let tour = db::first(
        &req.app.db,
        sqlx::query("select id as tour_id, title from tours where id = $1").bind(&id),
    )
    .await?;
    let tour = tour.ok_or_else(|| ApiError::missing("Tour not found"))?;
    let sql =
        "insert into user_wishlists (user_id, tour_id) values ($1, $2) on conflict do nothing";
    sqlx::query(sql)
        .bind(&user.id)
        .bind(&id)
        .execute(&req.app.db)
        .await?;
    http::ok(tour, "Tour saved")
}

async fn forget_tour(user: User, req: Req) -> Reply {
    let id = req.param("tour_id").trim();
    let sql = "delete from user_wishlists where user_id = $1 and tour_id = $2";
    sqlx::query(sql)
        .bind(&user.id)
        .bind(id)
        .execute(&req.app.db)
        .await?;
    http::ok(json!({ "tourId": id }), "Bookmark removed")
}

async fn my_reviews(user: User, req: Req) -> Reply {
    let query = sqlx::query(
        "select r.id, r.rating, r.comment, r.status, r.created_at, t.id as tour_id, t.title as tour_title \
         from reviews r join tours t on t.id = r.tour_id where r.user_id = $1 order by r.created_at desc",
    );
    http::ok(
        db::all(&req.app.db, query.bind(&user.id)).await?,
        "Reviews retrieved",
    )
}

async fn my_comments(user: User, req: Req) -> Reply {
    let query = sqlx::query(
        "select c.id, c.text, c.approve, c.created_at, p.id as post_id, p.title as post_title \
         from comments c join posts p on p.id = c.post_id where c.user_id = $1 order by c.created_at desc",
    );
    http::ok(
        db::all(&req.app.db, query.bind(&user.id)).await?,
        "Comments retrieved",
    )
}

// Saved cards. Only what is printed on a receipt: never the number or the security code.

const BRANDS: [&str; 4] = ["visa", "mastercard", "amex", "other"];

fn whole(value: &Value) -> Option<i64> {
    let number =
        http::number(value).filter(|number| number.fract() == 0.0 && number.abs() < 1e9)?;
    Some(number as i64)
}

fn is_last4(text: &str) -> bool {
    text.len() == 4 && text.bytes().all(|b| b.is_ascii_digit())
}

/// The saved cards that are complete.
fn shown_cards(saved: &Value) -> Value {
    let cards = saved.as_array().into_iter().flatten().filter_map(|card| {
        let text = |name: &str| card[name].as_str().unwrap_or_default();
        let (month, year) = (whole(&card["expiryMonth"])?, whole(&card["expiryYear"])?);
        let valid = is_last4(text("last4")) && BRANDS.contains(&text("brand")) && (1..=12).contains(&month);
        let id = if text("id").is_empty() { new_id() } else { text("id").to_owned() };
        valid.then(|| {
            json!({
                "id": id, "brand": text("brand"), "last4": text("last4"), "expiryMonth": month, "expiryYear": year,
                "cardholderName": text("cardholderName"),
            })
        })
    });
    cards.collect()
}

/// A random UUID (version 4).
fn new_id() -> String {
    let mut bytes = storage::random::<16>();
    bytes[6] = bytes[6] & 0x0f | 0x40;
    bytes[8] = bytes[8] & 0x3f | 0x80;
    let text = storage::hex(&bytes);
    let parts = [
        &text[..8],
        &text[8..12],
        &text[12..16],
        &text[16..20],
        &text[20..],
    ];
    parts.join("-")
}

fn checked_card(card: &Value) -> Result<Value, ApiError> {
    let fields = card
        .as_object()
        .ok_or_else(|| ApiError::bad("Invalid card"))?;
    if ["cvv", "cvc", "pan", "cardNumber", "number"]
        .iter()
        .any(|secret| fields.contains_key(*secret))
    {
        return Err(ApiError::bad(
            "Send only the last four digits. Never send the full card number or security code.",
        ));
    }
    let last4 = http::text(&card["last4"]);
    if !is_last4(&last4) {
        return Err(ApiError::bad("Last four digits must be exactly 4 numbers"));
    }
    let brand = http::text(&card["brand"]);
    if !BRANDS.contains(&brand.as_str()) {
        return Err(ApiError::bad("Choose a card brand"));
    }
    let month = whole(&card["expiryMonth"]).filter(|month| (1..=12).contains(month));
    let month = month.ok_or_else(|| ApiError::bad("Expiry month is invalid"))?;
    let this_year = i64::from(chrono::Datelike::year(&chrono::Utc::now()));
    let year =
        whole(&card["expiryYear"]).filter(|year| (this_year..=this_year + 20).contains(year));
    let year = year.ok_or_else(|| ApiError::bad("Expiry year is invalid"))?;
    let holder = http::text(&card["cardholderName"]).trim().to_owned();
    if !(2..=80).contains(&holder.chars().count()) {
        return Err(ApiError::bad("Enter the name on the card"));
    }
    let id = card["id"].as_str().filter(|id| {
        (8..=80).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-')
    });
    Ok(json!({
        "id": id.map_or_else(new_id, str::to_owned), "brand": brand, "last4": last4,
        "expiryMonth": month, "expiryYear": year, "cardholderName": holder,
    }))
}

async fn cards(user: User, req: Req) -> Reply {
    http::ok(
        shown_cards(&find(&req.app, &user.id).await?["paymentMethods"]),
        "Cards retrieved",
    )
}

async fn set_cards(user: User, req: Req) -> Reply {
    let cards = req
        .field("cards")
        .as_array()
        .ok_or_else(|| ApiError::bad("Send a cards list"))?;
    if cards.len() > 5 {
        return Err(ApiError::bad("You can save up to 5 cards"));
    }
    let cards: Vec<Value> = cards.iter().map(checked_card).collect::<Result<_, _>>()?;
    let account = save(&req.app, &user.id, &json!({ "paymentMethods": cards }))
        .await?
        .ok_or_else(missing)?;
    http::ok(shown_cards(&account["paymentMethods"]), "Cards updated")
}

async fn set_picture(user: User, req: Req) -> Reply {
    let files = req.uploads(&PICTURE)?;
    let sent = req.field("avatarUrl");
    let url = if is_truthy(sent) {
        http::text(sent)
    } else if let Some(file) = files.first() {
        storage::save(&req.app, "avatars", file).await?.url
    } else {
        return Err(ApiError::bad("No image file or URL provided"));
    };
    let account = save(&req.app, &user.id, &json!({ "avatar": url }))
        .await?
        .ok_or_else(missing)?;
    http::ok(
        json!({ "user": without_password(account), "avatar": url }),
        "Avatar uploaded successfully",
    )
}

async fn picture(user: User, req: Req) -> Reply {
    let account = find(&req.app, &user.id).await?;
    if !is_truthy(&account["avatar"]) {
        return Err(ApiError::missing("User does not have an avatar"));
    }
    http::ok(
        json!({ "avatar": account["avatar"] }),
        "Avatar retrieved successfully",
    )
}

const HIDDEN: &str = "••••••••";

async fn saved_settings(app: &App, user: &str) -> sqlx::Result<Option<Value>> {
    db::first(
        &app.db,
        sqlx::query("select * from user_settings where user_id = $1 limit 1").bind(user),
    )
    .await
}

async fn settings(user: User, req: Req) -> Reply {
    let mut settings = match saved_settings(&req.app, &user.id).await? {
        Some(settings) => settings,
        // Looking changes nothing.
        None if user.viewed => json!({ "userId": user.id, "openaiApiKey": "" }),
        None => {
            db::insert(
                &req.app.db,
                "user_settings",
                &json!({ "userId": user.id, "openaiApiKey": "" }),
            )
            .await?
        }
    };
    settings["openaiApiKey"] = if is_truthy(&settings["openaiApiKey"]) {
        HIDDEN
    } else {
        ""
    }
    .into();
    http::ok(settings, "Settings retrieved successfully")
}

async fn set_settings(user: User, req: Req) -> Reply {
    let sent = req.sent("OPENAI_API_KEY").map(http::text);
    let sealed = sent
        .as_deref()
        .map(|key| secret::encrypt(key, &req.app.config.encryption_key));
    let mut settings = match saved_settings(&req.app, &user.id).await? {
        Some(settings) => {
            let fields = sealed.map_or_else(|| json!({}), |key| json!({ "openaiApiKey": key }));
            let id = http::text(&settings["id"]);
            db::update(&req.app.db, "user_settings", &id, &fields)
                .await?
                .unwrap_or(settings)
        }
        None => {
            let fields = json!({ "userId": user.id, "openaiApiKey": sealed.unwrap_or_default() });
            db::insert(&req.app.db, "user_settings", &fields).await?
        }
    };
    settings["openaiApiKey"] = match sent.filter(|key| !key.is_empty()) {
        Some(key) => key.into(),
        None => if is_truthy(&settings["openaiApiKey"]) {
            HIDDEN
        } else {
            ""
        }
        .into(),
    };
    http::ok(settings, "Settings saved successfully")
}

/// Only ever the caller's own saved key, never the site's.
async fn settings_key(user: User, req: Req) -> Reply {
    if user.viewed {
        return Err(ApiError::forbidden(
            "A saved key is only shown to its owner.",
        ));
    }
    let settings = saved_settings(&req.app, &user.id).await?;
    let settings = settings.ok_or_else(|| ApiError::missing("Settings not found"))?;
    if req.query.text("keyType") != Some("openai_api_key") {
        return Err(ApiError::bad("Invalid key type requested"));
    }
    let key = secret::decrypt(
        &http::text(&settings["openaiApiKey"]),
        &req.app.config.encryption_key,
    );
    http::ok(
        json!({ "key": key }),
        "Decrypted API key retrieved successfully",
    )
}

// Admin

const PENDING: &str = "(u.seller_info->>'isApproved')::boolean is not true and u.seller_info->>'rejectionReason' is null";
const APPROVED: &str = "(u.seller_info->>'isApproved')::boolean is true";
const REJECTED: &str = "u.seller_info->>'rejectionReason' is not null";

/// Sellers and partners are listed by the name of their business.
async fn list(user: User, req: Req) -> Reply {
    let sort = req.sort(&["createdAt", "name", "email"])?;
    user.allow(&["admin"])?;
    let order = match sort {
        Some((field, up)) => {
            let column = if field == "createdAt" {
                "created_at"
            } else {
                field
            };
            format!("u.{column} {}", if up { "asc" } else { "desc" })
        }
        None => "u.created_at desc".to_owned(),
    };
    let status = match req.query.text("sellerStatus") {
        Some("pending") => format!("u.seller_info is not null and {PENDING}"),
        Some("approved") => APPROVED.to_owned(),
        Some("rejected") => REJECTED.to_owned(),
        _ => "true".to_owned(),
    };
    let from = format!(
        "from users u where ($1::text is null or u.role::text = $1) and {status} and ($2::text is null \
           or u.name ilike $2 or u.email ilike $2 or u.phone ilike $2 or u.seller_info->>'companyName' ilike $2 \
           or exists (select 1 from business_partners p where p.owner_id = u.id and p.name ilike $2))"
    );
    let role = req.query.text("roles").filter(|role| ROLES.contains(role));
    let q = req
        .query
        .text("q")
        .map(str::trim)
        .filter(|q| !q.is_empty())
        .map(http::contains);
    let page = req.page();
    let rows = format!(
        "select u.*, nullif(trim(case when u.role = 'seller' then u.seller_info->>'companyName' \
           when u.role in ('hotel', 'guesthouse', 'restaurant', 'transport', 'advertiser') then \
             (select p.name from business_partners p where p.owner_id = u.id order by (p.type::text = u.role::text) desc limit 1) \
           end), '') as business_name, \
           case when u.role in ('seller', 'hotel', 'guesthouse', 'restaurant', 'transport', 'advertiser') then u.name end as contact_person \
         {from} order by {order} limit $3 offset $4"
    );
    let total = format!("select count(*) {from}");
    let (rows, total) = tokio::try_join!(
        db::all(
            &req.app.db,
            sqlx::query(AssertSqlSafe(rows))
                .bind(role)
                .bind(&q)
                .bind(page.limit)
                .bind(page.offset())
        ),
        db::count(
            &req.app.db,
            sqlx::query(AssertSqlSafe(total)).bind(role).bind(&q)
        ),
    )?;
    let rows: Vec<Value> = rows.into_iter().map(without_password).collect();
    page.reply(&rows, total, "Users retrieved successfully")
}

const GROUPS: [(&str, &str, &[&str]); 7] = [
    ("seller", "Sellers", &["seller"]),
    ("transport", "Transport", &["transport"]),
    ("hotel", "Hotels & guesthouses", &["hotel", "guesthouse"]),
    ("guide", "Guides", &["guide"]),
    ("restaurant", "Restaurants", &["restaurant"]),
    ("advertiser", "Advertisers", &["advertiser"]),
    ("user", "Customers", &["user"]),
];

/// The first few people of each kind, for the "New chat" picker.
async fn directory(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let limit = req
        .query
        .integer("limit")
        .filter(|limit| *limit != 0)
        .unwrap_or(15)
        .clamp(1, 50);
    let query = sqlx::query(
        "select * from (select id, name, email, avatar, role::text as role, kind, count(*) over (partition by kind) as total, \
             row_number() over (partition by kind order by name) as place \
           from (select *, case when role = 'guesthouse' then 'hotel' else role::text end as kind from users \
             where role not in ('admin', 'subscriber') and (name ilike $1 or email ilike $1)) people) ranked \
         where place <= $2 order by kind, name",
    );
    let pattern = http::contains(req.query.text("q").unwrap_or_default().trim());
    let people = db::all(&req.app.db, query.bind(pattern).bind(limit)).await?;
    let groups: Vec<Value> = GROUPS
        .iter()
        .map(|(key, label, roles)| {
            let members: Vec<&Value> = people.iter().filter(|person| roles.iter().any(|role| person["role"] == *role)).collect();
            let items: Vec<Value> = members
                .iter()
                .map(|p| json!({ "id": p["id"], "name": p["name"], "email": p["email"], "avatar": p["avatar"], "role": p["role"] }))
                .collect();
            let total = members.first().map_or(json!(0), |person| person["total"].clone());
            json!({ "key": key, "label": label, "total": total, "items": items })
        })
        .collect();
    http::ok(
        json!({ "groups": groups }),
        "User directory retrieved successfully",
    )
}

async fn role_counts(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let rows: Vec<(String, i64)> =
        sqlx::query_as("select role::text, count(*) from users group by role")
            .fetch_all(&req.app.db)
            .await?;
    let total: i64 = rows.iter().map(|(_, count)| count).sum();
    let counts: Map<String, Value> = rows
        .into_iter()
        .map(|(role, count)| (role, count.into()))
        .collect();
    http::ok(
        json!({ "counts": counts, "total": total }),
        "User role counts retrieved successfully",
    )
}

async fn applications(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let number = |name, default: i64| {
        req.query
            .integer(name)
            .filter(|n| *n != 0)
            .unwrap_or(default)
            .max(1)
    };
    let page = http::Page {
        page: number("page", 1),
        limit: number("limit", 10).min(100),
    };
    let status = match req.query.text("status").unwrap_or("pending") {
        "pending" => PENDING,
        "approved" => APPROVED,
        "rejected" => REJECTED,
        _ => "true",
    };
    let q = req
        .query
        .text("q")
        .map(str::trim)
        .filter(|q| !q.is_empty())
        .map(http::contains);
    let from = format!(
        "from users u where u.seller_info is not null and {status} \
         and ($1::text is null or u.name ilike $1 or u.email ilike $1 or u.seller_info->>'companyName' ilike $1)"
    );
    let rows = format!("select u.* {from} order by u.created_at desc limit $2 offset $3");
    let total = format!("select count(*) {from}");
    let counts = format!(
        "select count(*) filter (where {PENDING}) as pending, count(*) filter (where {APPROVED}) as approved, \
         count(*) filter (where {REJECTED}) as rejected from users u where u.seller_info is not null"
    );
    let (rows, total, counts) = tokio::try_join!(
        db::all(
            &req.app.db,
            sqlx::query(AssertSqlSafe(rows))
                .bind(&q)
                .bind(page.limit)
                .bind(page.offset())
        ),
        db::count(&req.app.db, sqlx::query(AssertSqlSafe(total)).bind(&q)),
        db::one(&req.app.db, sqlx::query(AssertSqlSafe(counts))),
    )?;
    let items: Vec<Value> = rows.iter().map(application).collect();
    plain(
        &json!({ "success": true, "items": items, "pagination": page.meta(total), "counts": counts }),
    )
}

fn application(account: &Value) -> Value {
    let info = &account["sellerInfo"];
    let mut shown = json!({ "_id": account["id"] });
    for field in ["id", "name", "email", "phone"] {
        shown[field] = account[field].clone();
    }
    shown["roles"] = account["role"].clone();
    shown["sellerApplicationStatus"] = if is_truthy(&info["rejectionReason"]) {
        "rejected"
    } else if is_truthy(&info["isApproved"]) {
        "approved"
    } else {
        "pending"
    }
    .into();
    let mut details = Map::new();
    for field in [
        "companyName",
        "companyRegistrationNumber",
        "companyType",
        "registrationDate",
        "taxId",
        "website",
        "businessAddress",
        "bankDetails",
        "businessDescription",
        "sellerType",
        "approvedAt",
        "documents",
        "contactPerson",
        "phone",
        "alternatePhone",
        "reapplicationCount",
    ] {
        if let Some(value) = info.get(field) {
            details.insert(field.to_owned(), value.clone());
        }
    }
    details.insert(
        "isApproved".to_owned(),
        is_truthy(&info["isApproved"]).into(),
    );
    let applied = if is_truthy(&info["appliedAt"]) {
        &info["appliedAt"]
    } else {
        &account["createdAt"]
    };
    details.insert("appliedAt".to_owned(), applied.clone());
    if let Some(reason) = info.get("rejectionReason") {
        shown["rejectionReason"] = reason.clone();
    }
    shown["sellerInfo"] = details.into();
    shown["createdAt"] = account["createdAt"].clone();
    shown["updatedAt"] = account["updatedAt"].clone();
    shown
}

async fn one(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    http::ok(
        without_password(find(&req.app, req.param("user_id")).await?),
        "User retrieved successfully",
    )
}

/// People edit their own name and phone here. Only an admin changes a role, an address or a password:
/// otherwise anyone could make themselves admin.
async fn edit(user: User, req: Req) -> Reply {
    let id = req.param("user_id");
    user.owns(id)?;
    req.uploads(&SELLER_PAPERS)?;
    let account = find(&req.app, id).await?;
    let address = logins::normal(req.field("email").as_str().unwrap_or_default());
    if !user.is_admin()
        && !address.is_empty()
        && address != http::text(&account["email"]).to_lowercase()
    {
        return Err(ApiError::forbidden(
            "Contact support to change the email address on your account.",
        ));
    }
    let mut fields = json!({ "name": sent_or(&req, "name", &account), "phone": sent_or(&req, "phone", &account) });
    if user.is_admin() {
        if !address.is_empty() {
            fields["email"] = address.into();
        }
        let sent = req.field("roles");
        let roles = sent
            .as_array()
            .map_or(std::slice::from_ref(sent), Vec::as_slice);
        if let Some(role) = roles
            .iter()
            .filter_map(Value::as_str)
            .find(|role| ROLES.contains(role))
        {
            fields["role"] = role.into();
        }
        if is_truthy(req.field("password")) {
            let password = req
                .field("password")
                .as_str()
                .filter(|password| password.chars().count() >= 6)
                .ok_or_else(|| ApiError::bad(logins::PASSWORD.1))?;
            fields["password"] = logins::hash(password.to_owned()).await?.into();
        }
        // An empty address removes the picture.
        if let Some(url) = req.field("avatarUrl").as_str() {
            let is_web = Regex::new("(?i)^https?://").is_ok_and(|web| web.is_match(url));
            if !url.is_empty() && !is_web {
                return Err(ApiError::bad("The picture must be an http(s) address."));
            }
            fields["avatar"] = or_null(req.field("avatarUrl"));
        }
        if let Some(info) = with_bank(&account, &req) {
            fields["sellerInfo"] = info;
        }
    }
    plain(&without_password(
        save(&req.app, id, &fields).await?.ok_or_else(missing)?,
    ))
}

async fn remove(user: User, req: Req) -> Reply {
    let id = req.param("user_id");
    user.owns(id)?;
    let deleted = sqlx::query("delete from users where id = $1")
        .bind(id)
        .execute(&req.app.db)
        .await;
    let deleted = deleted.map_err(|error| {
        // Bookings, payouts and the like keep their account.
        let code = error.as_database_error().and_then(|cause| cause.code());
        if matches!(code.as_deref(), Some("23503" | "23001")) {
            return ApiError::conflict(
                "This account has bookings or other records, so it can't be deleted automatically. Contact us and we'll close it for you.",
            );
        }
        tracing::error!(%error, "user not deleted");
        ApiError::status(
            StatusCode::INTERNAL_SERVER_ERROR,
            "Error while deleting user",
        )
    })?;
    if deleted.rows_affected() == 0 {
        return Err(missing());
    }
    req.app.invalidate_user(id, true).await;
    http::no_content()
}

async fn set_role(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    let role = req
        .sent("role")
        .ok_or_else(|| ApiError::bad("User id and role are required"))?;
    if !role.as_str().is_some_and(|role| ROLES.contains(&role)) {
        return Err(ApiError::bad("Invalid role"));
    }
    let account = save(&req.app, req.param("user_id"), &json!({ "role": role })).await?;
    let account =
        account.ok_or_else(|| http::message(StatusCode::NOT_FOUND, "Target user not found"))?;
    plain(&without_password(account))
}

// Seller applications

async fn applicant(
    user: &User,
    req: &Req,
    without: &'static str,
) -> Result<(Value, Map<String, Value>), ApiError> {
    user.allow(&["admin"])?;
    let account = find(&req.app, req.param("user_id")).await?;
    let info = account["sellerInfo"]
        .as_object()
        .cloned()
        .ok_or_else(|| ApiError::bad(without))?;
    Ok((account, info))
}

async fn decide(req: &Req, info: Map<String, Value>, role: &str, message: &str) -> Reply {
    let id = req.param("user_id");
    let account = db::update(
        &req.app.db,
        "users",
        id,
        &json!({ "role": role, "sellerInfo": info }),
    )
    .await?
    .ok_or_else(missing)?;
    req.app.invalidate_user(id, false).await;
    req.app.invalidate_agency(id).await;
    plain(&json!({ "user": without_password(account), "message": message }))
}

const NOT_APPLIED: &str = "User has not submitted a seller application";

async fn approve_seller(user: User, req: Req) -> Reply {
    approve(&user, &req).await
}

async fn approve(user: &User, req: &Req) -> Reply {
    let (account, mut info) = applicant(user, req, NOT_APPLIED).await?;
    if info.get("isApproved").is_some_and(is_truthy) {
        return Err(ApiError::bad("Seller application already approved"));
    }
    info.insert("isApproved".to_owned(), true.into());
    info.insert("approvedAt".to_owned(), http::now().into());
    info.shift_remove("rejectionReason");
    info.shift_remove("rejectedAt");
    let company = info.get("companyName").map(http::text);
    // An admin who applies stays an admin.
    let role = if account["role"] == "admin" {
        "admin"
    } else {
        "seller"
    };
    let reply = decide(req, info, role, "Seller application approved successfully").await?;
    media_folder(&req.app, req.param("user_id"), company).await?;
    Ok(reply)
}

async fn reject_seller(user: User, req: Req) -> Reply {
    reject(&user, &req).await
}

/// An approved seller who is rejected loses the seller role as well.
async fn reject(user: &User, req: &Req) -> Reply {
    let (account, mut info) = applicant(user, req, NOT_APPLIED).await?;
    info.insert("isApproved".to_owned(), false.into());
    info.insert("rejectedAt".to_owned(), http::now().into());
    // An application without a reason counts as still waiting.
    let reason = req.field("reason");
    let reason = if is_truthy(reason) {
        reason.clone()
    } else {
        "No reason given".into()
    };
    info.insert("rejectionReason".to_owned(), reason);
    let role = http::text(&account["role"]);
    decide(
        req,
        info,
        if role == "seller" { "user" } else { &role },
        "Seller application rejected",
    )
    .await
}

async fn seller_status(user: User, req: Req) -> Reply {
    user.allow(&["admin"])?;
    match req.field("status").as_str() {
        Some("approved") => approve(&user, &req).await,
        Some("rejected") => reject(&user, &req).await,
        _ => {
            let message = "Status must be either \"approved\" or \"rejected\"";
            Err(ApiError::Validation {
                message,
                errors: vec![reply::FieldError {
                    field: "status",
                    message,
                }],
            })
        }
    }
}

async fn remove_seller(user: User, req: Req) -> Reply {
    let (account, _) = applicant(&user, &req, "User is not a seller applicant").await?;
    let role = if account["role"] == "seller" {
        json!("user")
    } else {
        account["role"].clone()
    };
    save(
        &req.app,
        req.param("user_id"),
        &json!({ "sellerInfo": null, "role": role }),
    )
    .await?;
    plain(
        &json!({ "message": "Seller application deleted successfully. User converted to normal user." }),
    )
}

/// The folder this person's uploads go into, made from their business name on first use.
pub async fn media_folder(app: &App, user: &str, name: Option<String>) -> Result<String, ApiError> {
    let account = find(app, user).await?;
    if let Some(folder) = account["mediaFolder"]
        .as_str()
        .filter(|folder| !folder.is_empty())
    {
        return Ok(folder.to_owned());
    }
    let mut name = name.unwrap_or_default();
    if name.is_empty() {
        let partner =
            sqlx::query_scalar("select name from business_partners where owner_id = $1 limit 1")
                .bind(user);
        let partner: Option<String> = partner.fetch_optional(&app.db).await?;
        let email = http::text(&account["email"]);
        let choices = [
            partner.unwrap_or_default(),
            http::text(&account["sellerInfo"]["companyName"]),
            http::text(&account["name"]),
            email.split('@').next().unwrap_or_default().to_owned(),
        ];
        name = choices
            .into_iter()
            .find(|choice| !choice.is_empty())
            .unwrap_or_default();
    }
    let slug = folder_name(&name);
    let mut folder = slug.clone();
    while sqlx::query_scalar("select exists (select 1 from users where media_folder = $1)")
        .bind(&folder)
        .fetch_one(&app.db)
        .await?
    {
        folder = format!("{slug}-{}", storage::hex(&storage::random::<3>()));
    }
    db::update(&app.db, "users", user, &json!({ "mediaFolder": folder })).await?;
    app.invalidate_user(user, false).await;
    Ok(folder)
}

fn folder_name(name: &str) -> String {
    let words = name.to_lowercase();
    let words: Vec<&str> = words
        .split(|c: char| !(c.is_ascii_lowercase() || c.is_ascii_digit()))
        .filter(|word| !word.is_empty())
        .collect();
    let slug: String = words.join("-").chars().take(60).collect();
    if slug.is_empty() {
        "seller".to_owned()
    } else {
        slug
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn full_card_numbers_are_refused() {
        let card = json!({ "last4": "4242", "brand": "visa", "expiryMonth": 5, "expiryYear": 2030, "cardholderName": "A B" });
        assert!(checked_card(&card).is_ok());
        for (field, value) in [
            ("cvv", "123"),
            ("number", "4242424242424242"),
            ("last4", "42424"),
            ("brand", "x"),
        ] {
            let mut bad = card.clone();
            bad[field] = value.into();
            assert!(checked_card(&bad).is_err(), "{field}");
        }
    }

    #[test]
    fn folder_names_are_safe() {
        assert_eq!(
            folder_name("  Himalaya & Co. / Treks "),
            "himalaya-co-treks"
        );
        assert_eq!(folder_name("../.."), "seller");
    }
}
