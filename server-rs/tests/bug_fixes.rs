//! Bugs the API once had, checked on a throwaway database with tests/seed.sql. See README.md.

use std::{env, time::Duration};

use chrono::Utc;
use jsonwebtoken::{EncodingKey, Header};
use reqwest::{Client, Method, Url};
use serde_json::{Value, json};
use sqlx::{AssertSqlSafe, PgPool, Row};

const SELLER: &str = "cmp-user";
const OTHER: &str = "cmp-other";
const ADMIN: &str = "cmp-admin";
const BUYER: &str = "cmp-buyer";
const NOBODY: &str = "";

struct Site {
    db: PgPool,
    http: Client,
    url: String,
    secret: String,
}

impl Site {
    async fn new() -> Self {
        let set = |name| env::var(name).unwrap_or_else(|_| panic!("{name} is not set"));
        let (url, db) = (set("RUST_URL"), set("RUST_DB"));
        for address in [&url, &db] {
            let address = Url::parse(address).expect("an address");
            assert!(
                matches!(address.host_str(), Some("127.0.0.1" | "localhost")),
                "RUST_URL and RUST_DB must point at this machine: this changes data"
            );
        }
        let http = Client::builder().timeout(Duration::from_secs(20)).build();
        Self {
            db: PgPool::connect(&db).await.expect("the database"),
            http: http.expect("a client"),
            url,
            secret: set("JWT_SECRET"),
        }
    }

    async fn run(&self, sql: impl Into<String>) {
        let sql = AssertSqlSafe(sql.into());
        sqlx::raw_sql(sql).execute(&self.db).await.expect("SQL");
    }

    /// Every row, its columns joined by `|`. The query must select text.
    async fn read(&self, sql: impl Into<String>) -> Vec<String> {
        let sql = AssertSqlSafe(sql.into());
        let rows = sqlx::query(sql).fetch_all(&self.db).await.expect("SQL");
        let text = |row: &sqlx::postgres::PgRow| {
            let cells = (0..row.len()).map(|i| row.get::<Option<String>, _>(i).unwrap_or_default());
            cells.collect::<Vec<_>>().join("|")
        };
        rows.iter().map(text).collect()
    }

    fn token(&self, id: &str, extra: Value) -> String {
        let now = Utc::now().timestamp();
        let mut claims = json!({ "sub": id, "iat": now, "exp": now + 600 });
        if let (Value::Object(claims), Value::Object(extra)) = (&mut claims, extra) {
            claims.extend(extra);
        }
        let key = EncodingKey::from_secret(self.secret.as_bytes()).expect("a key");
        jsonwebtoken::encode(&Header::default(), &claims, &key).expect("a token")
    }

    async fn call(&self, who: &str, method: Method, path: &str, body: Value) -> (u16, Value) {
        let mut request = self
            .http
            .request(method, format!("{}/api/v1{path}", self.url));
        if !who.is_empty() {
            request = request.header("Cookie", format!("token={}", self.token(who, json!({}))));
        }
        if !body.is_null() {
            request = request.json(&body);
        }
        let reply = request.send().await.expect("a reply");
        let status = reply.status().as_u16();
        (status, reply.json().await.expect("JSON"))
    }

    async fn get(&self, who: &str, path: &str) -> (u16, Value) {
        self.call(who, Method::GET, path, Value::Null).await
    }

    async fn patch(&self, who: &str, path: &str, body: Value) -> (u16, Value) {
        self.call(who, Method::PATCH, path, body).await
    }
}

/// One test, because the checks share rows and some build on an earlier one.
#[tokio::test]
#[ignore = "needs a running API and a throwaway database"]
async fn fixed_bugs_stay_fixed() {
    let site = Site::new().await;
    payout_of_an_unpayable_booking(&site).await;
    payout_after_the_trip(&site).await;
    rejected_business(&site).await;
    verification_link(&site).await;
    long_conversation(&site).await;
    unapproved_review(&site).await;
    refused_values(&site).await;
    accounts(&site).await;
    guide_asked_twice(&site).await;
    replaced_supplier(&site).await;
    destinations(&site).await;
    trip_length_and_group(&site).await;
    renamed_business(&site).await;
    applying(&site).await;
    rooms_without_a_daily_capacity(&site).await;
    guide_without_hours(&site).await;
    viewing_as_someone(&site).await;
}

/// The API must run with `MAIN_ADMIN_ID=cmp-admin`.
async fn viewing_as_someone(site: &Site) {
    let start = async |who: &str, target: &str| {
        let path = format!("/users/{target}/view-as");
        site.call(who, Method::POST, &path, Value::Null).await
    };
    site.run("insert into users (id, name, email, password, role) values ('fix-admin', 'Second Admin', 'second-admin@example.test', 'x', 'admin')").await;
    assert_eq!(start("fix-admin", SELLER).await.0, 403, "only the main one");
    assert_eq!(start(SELLER, BUYER).await.0, 403);
    assert_eq!(start(ADMIN, "fix-admin").await.0, 400, "never an admin");
    assert_eq!(start(ADMIN, "nobody").await.0, 400);

    let view =
        |by: &str, purpose: &str| site.token(SELLER, json!({ "by": by, "purpose": purpose }));
    let send = async |who: &str, view: &str, method: Method, path: &str| {
        let cookies = format!("token={}; viewAs={view}", site.token(who, json!({})));
        let request = site
            .http
            .request(method, format!("{}/api/v1{path}", site.url))
            .header("Cookie", cookies)
            .json(&json!({ "name": "Changed" }));
        let reply = request.send().await.expect("a reply");
        let new = reply.headers().get_all("set-cookie").iter();
        let new: Vec<String> = new
            .map(|cookie| cookie.to_str().expect("text").to_owned())
            .collect();
        let status = reply.status().as_u16();
        let body: Value = reply.json().await.expect("JSON");
        (status, body["data"].clone(), new)
    };
    let good = view(ADMIN, "view-as");
    let (_, me, cookies) = send(ADMIN, &good, Method::GET, "/users/me").await;
    assert_eq!((&me["id"], &me["viewed"]), (&json!(SELLER), &json!(true)));
    for cookie in cookies {
        let request = site.http.get(format!("{}/api/v1/users/me", site.url));
        let reply = request.header("Cookie", cookie).send().await;
        let me: Value = reply.expect("a reply").json().await.expect("JSON");
        assert_eq!(me["data"]["id"], ADMIN, "never a session of the seller");
    }
    let (status, ..) = send(ADMIN, &good, Method::GET, "/payouts/admin/all").await;
    assert_eq!(status, 403, "sees what the seller sees");
    for (method, path) in [
        (Method::PATCH, "/users/me"),
        (Method::PATCH, "/users/me/"),
        (Method::POST, "/conversations"),
        (Method::DELETE, "/bookings/cmp-book-7"),
    ] {
        let (status, ..) = send(ADMIN, &good, method, path).await;
        assert_eq!(status, 403, "{path} changes something");
    }
    let (status, ..) = send(
        ADMIN,
        &good,
        Method::GET,
        "/users/me/settings/key?keyType=openai_api_key",
    )
    .await;
    assert_eq!(status, 403);
    for (who, view) in [
        (BUYER, good.clone()),
        ("fix-admin", view("fix-admin", "view-as")),
        (ADMIN, view(ADMIN, "verify-email")),
    ] {
        let (_, me, _) = send(who, &view, Method::GET, "/users/me").await;
        assert_eq!(me["id"], who, "the cookie counts for nothing");
    }
    let bare = site
        .http
        .get(format!("{}/api/v1/users/me", site.url))
        .header("Cookie", format!("token={good}"));
    let bare = bare.send().await.expect("a reply");
    assert_eq!(bare.status(), 401, "it is not a session");
    site.run("delete from user_settings where user_id = 'cmp-user'")
        .await;
    let (status, settings, _) = send(ADMIN, &good, Method::GET, "/users/me/settings").await;
    assert_eq!((status, &settings["openaiApiKey"]), (200, &json!("")));
    let made: i64 =
        sqlx::query_scalar("select count(*) from user_settings where user_id = 'cmp-user'")
            .fetch_one(&site.db)
            .await
            .expect("a count");
    assert_eq!(made, 0, "looking at the settings saves nothing");
    let hash = bcrypt::hash("password1", 4).expect("a hash");
    site.run(&format!(
        "update users set password = '{hash}' where role = 'admin'"
    ))
    .await;
    for (email, main) in [
        ("compare-admin@example.test", true),
        ("second-admin@example.test", false),
    ] {
        let sign_in = json!({ "email": email, "password": "password1" });
        let request = site.http.post(format!("{}/api/v1/auth/login", site.url));
        let reply = request.json(&sign_in).send().await.expect("a reply");
        let body: Value = reply.json().await.expect("JSON");
        assert_eq!(body["data"]["user"]["canViewAs"], main, "{email}: {body}");
    }
    let (status, _, cookies) = send(ADMIN, &good, Method::DELETE, "/users/view-as").await;
    assert_eq!(status, 200);
    assert!(cookies.iter().any(|cookie| cookie.starts_with("viewAs=;")));
}

async fn payout_of_an_unpayable_booking(site: &Site) {
    site.run(format!(
        "insert into payouts (id, seller_id, amount, booking_count) values ('fix-pay', '{SELLER}', 315, 2);
         update bookings set payout_id = 'fix-pay', status = 'completed', payment_status = 'paid' where id in ('cmp-book-3', 'cmp-book-7')"
    ))
    .await;
    let payout = "select amount::text, booking_count::text from payouts where id = 'fix-pay'";
    let paid = "/bookings/cmp-book-3/payment";
    let (status, _) = site
        .patch(ADMIN, paid, json!({ "paymentStatus": "paid" }))
        .await;
    assert_eq!(status, 200);
    assert_eq!(site.read(payout).await, ["315|2"]);
    let (_, reply) = site
        .patch(ADMIN, paid, json!({ "paymentStatus": "refunded" }))
        .await;
    assert_eq!(reply["data"].get("payoutId"), Some(&Value::Null));
    assert_eq!(site.read(payout).await, ["180|1"]);
    let cancel = json!({ "status": "cancelled" });
    let (status, _) = site
        .patch(ADMIN, "/bookings/cmp-book-7/status", cancel)
        .await;
    assert_eq!(status, 200);
    assert!(
        site.read(payout).await.is_empty(),
        "an empty payout is removed"
    );
}

/// The trip takes three days, and its seller can't say that it was paid.
async fn payout_after_the_trip(site: &Site) {
    let owed = async |days: f64| {
        site.run(format!(
            "update bookings set status = 'confirmed', payment_status = 'paid', payout_id = null, departure_date = now() - interval '1 day' * {days} where id = 'cmp-book-7'"
        ))
        .await;
        let (_, reply) = site.get(ADMIN, "/payouts/admin/balances").await;
        let (_, home) = site.get(ADMIN, "/dashboard/summary").await;
        let rows = reply["data"].as_array().expect("balances").clone();
        assert_eq!(home["data"]["payoutsDue"], rows.len());
        rows.iter()
            .find(|row| row["sellerId"] == SELLER)
            .map(|row| row["amount"].clone())
    };
    assert_eq!(owed(2.9).await, None, "on its third day");
    assert_eq!(owed(3.1).await, Some(json!(180)));
    let (_, reply) = site.get(SELLER, "/payouts/me/summary").await;
    assert_eq!(reply["data"]["payable"]["amount"], 180);
    let (_, reply) = site.get(SELLER, "/bookings?q=CMP-7").await;
    let row = &reply["items"][0];
    assert!(row["payoutDue"].is_string() && row["sellerName"].is_string());
    let paid = json!({ "paymentStatus": "paid" });
    let (status, _) = site
        .patch(SELLER, "/bookings/cmp-book-7/payment", paid)
        .await;
    assert_eq!(status, 403);
}

async fn rejected_business(site: &Site) {
    let state = "select approval_status::text, approval_hold_reason::text from business_partners where id = 'cmp-bus'";
    let hold = "approval_hold_reason = 'insufficient_withdrawal_evidence'";
    let explain = || {
        let text = "The road was closed by a landslide, so our bus could not reach the village on that day. ";
        let body = json!({ "explanation": text.repeat(3) });
        site.call(
            OTHER,
            Method::POST,
            "/business-partners/cmp-bus/withdrawal-evidence",
            body,
        )
    };
    site.run(format!(
        "update business_partners set approval_status = 'pending', is_approved = false, {hold} where id = 'cmp-bus'"
    ))
    .await;
    let reason = json!({ "reason": "No licence" });
    let (status, _) = site
        .patch(ADMIN, "/business-partners/cmp-bus/reject", reason)
        .await;
    assert_eq!(status, 200);
    assert_eq!(site.read(state).await, ["rejected|"]);
    site.run(format!(
        "update business_partners set {hold} where id = 'cmp-bus'"
    ))
    .await;
    assert_eq!(
        explain().await.0,
        400,
        "a rejected business can't approve itself"
    );
    assert!(site.read(state).await[0].starts_with("rejected"));
    site.run("update business_partners set approval_status = 'pending' where id = 'cmp-bus'")
        .await;
    assert_eq!(explain().await.0, 200);
    assert_eq!(site.read(state).await, ["approved|"]);
}

async fn verification_link(site: &Site) {
    site.run(format!(
        "update users set verified = false where id = '{BUYER}'"
    ))
    .await;
    let email = site
        .read(format!("select email from users where id = '{BUYER}'"))
        .await;
    let links = [
        (json!({ "email": "old@example.test" }), 400),
        (json!({}), 400),
        (json!({ "email": email[0] }), 200),
    ];
    for (mut claims, expected) in links {
        claims["purpose"] = json!("verify-email");
        let body = json!({ "token": site.token(BUYER, claims.clone()) });
        let (status, _) = site
            .call(NOBODY, Method::POST, "/auth/verify-email", body)
            .await;
        assert_eq!(status, expected, "a link with {claims}");
    }
}

async fn long_conversation(site: &Site) {
    site.run(format!(
        "insert into conversations (id, type, subject, from_user_id) select 'fix-chat', type, 'Long', '{BUYER}' from conversations limit 1;
         insert into conversation_participants (conversation_id, user_id) values ('fix-chat', '{BUYER}') on conflict do nothing;
         insert into conversation_messages (conversation_id, sender_id, role, content, created_at)
           select 'fix-chat', '{BUYER}', (select role from conversation_messages limit 1), 'm' || n, now() - interval '1 day' + n * interval '1 second' from generate_series(1, 250) n"
    ))
    .await;
    let body = json!({ "content": "newest" });
    let (_, reply) = site
        .call(
            ADMIN,
            Method::POST,
            "/conversations/fix-chat/messages",
            body,
        )
        .await;
    let messages = reply["data"].as_array().expect("messages");
    assert_eq!(messages.len(), 200);
    let shown = [0, 198, 199].map(|at| messages[at]["content"].as_str().unwrap_or_default());
    assert_eq!(shown, ["m52", "m250", "newest"]);
}

async fn unapproved_review(site: &Site) {
    for (who, expected) in [
        (NOBODY, 404),
        (BUYER, 404),
        (OTHER, 200),
        (SELLER, 200),
        (ADMIN, 200),
    ] {
        let (status, _) = site.get(who, "/reviews/cmp-review-2").await;
        assert_eq!(status, expected, "as {who:?}");
    }
}

/// What the database refuses is the sender's mistake, not the server's.
async fn refused_values(site: &Site) {
    assert_eq!(
        site.patch(BUYER, "/users/me", json!({ "name": "a\0b" }))
            .await
            .0,
        400
    );
    for day in ["%2B262000-12-31", "9999-12-31", "-200000-01-01"] {
        let (status, _) = site
            .get(NOBODY, &format!("/tours/cmp-flex/availability?date={day}"))
            .await;
        assert!(status < 500, "{day}: {status}");
    }
    let (_, reply) = site.get(NOBODY, "/business-partners?q=%25").await;
    assert_eq!(
        reply["items"],
        json!([]),
        "a wildcard is an ordinary letter"
    );
    assert_eq!(site.get(NOBODY, "/tours/search?keyword=%25").await.0, 200);
    let twice = json!({ "categoryIds": ["cmp-cat", "cmp-cat"] });
    let (status, reply) = site
        .patch(OTHER, "/business-partners/cmp-bus/targeting", twice)
        .await;
    let kept = reply["data"]["categories"].as_array().map(Vec::len);
    assert_eq!(
        (status, kept),
        (200, Some(1)),
        "the same category twice counts once"
    );
}

async fn accounts(site: &Site) {
    let path = format!("/users/{BUYER}");
    let (status, _) = site.patch(ADMIN, &path, json!({ "password": "x" })).await;
    assert_eq!(status, 400, "a one-letter password");
    let (status, _) = site.call(ADMIN, Method::DELETE, &path, Value::Null).await;
    assert_eq!(status, 409, "an account with bookings is kept");
    assert_eq!(
        site.read(format!("select id from users where id = '{BUYER}'"))
            .await,
        [BUYER]
    );
}

async fn guide_asked_twice(site: &Site) {
    site.run(format!(
        "insert into business_partners (id, owner_id, type, name, slug, is_approved, approval_status) values ('fix-guide', '{OTHER}', 'guide', 'Fix guide', 'fix-guide', true, 'approved');
         insert into tour_itinerary_partners (id, tour_id, day_id, role, business_partner_id, name) select 'fix-link', tour_id, 'fix-day', 'guide', 'fix-guide', 'Fix guide' from tour_itinerary_partners limit 1;
         insert into itinerary_partner_requests (id, tour_id, tour_itinerary_partner_id, business_partner_id, role, service_date, service_time, service_end_time, headcount, units_requested, status, respond_by_at)
           select 'fix-ask-' || n, tour_id, id, 'fix-guide', 'guide', current_date + 40, '0' || n || ':00', '17:00', 2, 2, 'pending', now() + interval '1 day' from tour_itinerary_partners, generate_series(8, 9) n where id = 'fix-link'"
    ))
    .await;
    for (ask, expected) in [("fix-ask-8", 200), ("fix-ask-9", 400)] {
        let path = format!("/business-partners/fix-guide/requests/{ask}");
        let (status, _) = site
            .patch(OTHER, &path, json!({ "action": "confirm", "units": 2 }))
            .await;
        assert_eq!(status, expected, "{ask}");
    }
}

async fn replaced_supplier(site: &Site) {
    site.run(format!(
        "insert into business_partners (id, owner_id, type, name, slug, is_approved, approval_status) values ('fix-guide-2', '{OTHER}', 'guide', 'Second guide', 'fix-guide-2', true, 'approved');
         update itinerary_partner_requests set status = 'declined' where id = 'fix-ask-9';
         insert into itinerary_partner_requests (id, tour_id, tour_itinerary_partner_id, business_partner_id, role, service_date, headcount, units_requested, status)
           select 'fix-ask-old', tour_id, id, 'fix-guide', 'guide', current_date - 3, 2, 2, 'expired' from tour_itinerary_partners where id = 'fix-link'"
    ))
    .await;
    let tour = site
        .read("select tour_id from tour_itinerary_partners where id = 'fix-link'")
        .await;
    let path = format!("/tours/{}/itinerary-partners/fix-link/replace", tour[0]);
    let body = json!({ "businessPartnerId": "fix-guide-2", "name": "Second guide" });
    assert_eq!(site.patch(ADMIN, &path, body).await.0, 200);
    let asked = "select id, business_partner_id, status::text from itinerary_partner_requests where id like 'fix-ask-%' order by id";
    assert_eq!(
        site.read(asked).await,
        [
            "fix-ask-8|fix-guide|confirmed",
            "fix-ask-9|fix-guide-2|pending",
            "fix-ask-old|fix-guide|expired"
        ]
    );
}

async fn destinations(site: &Site) {
    site.run(format!(
        "insert into global_destinations (id, name, description, country, created_by, is_approved, is_active, approval_status, latitude, longitude) values ('fix-place', 'Fix place', 'Text', 'Nepal', '{SELLER}', true, true, 'approved', 27.7, 85.3)"
    ))
    .await;
    let path = "/global/destinations/fix-place";
    for (who, expected) in [(OTHER, 403), (BUYER, 403), (SELLER, 200)] {
        let body = json!({ "name": "Fix place", "description": "New", "country": "Nepal" });
        assert_eq!(site.patch(who, path, body).await.0, expected, "as {who}");
    }
    let state = "select approval_status::text from global_destinations where id = 'fix-place'";
    assert_eq!(site.read(state).await, ["pending"]);
    let (status, reply) = site
        .patch(ADMIN, &format!("{path}/toggle-active"), Value::Null)
        .await;
    assert_eq!((status, &reply["data"]["isActive"]), (200, &json!(false)));
}

/// A business that changes its name keeps its requests when the tour is saved.
async fn renamed_business(site: &Site) {
    let asked = "select id from itinerary_partner_requests where tour_itinerary_partner_id = 'cmp-link-stay' order by id";
    let before = site.read(asked).await;
    assert!(!before.is_empty());
    site.run("update business_partners set name = 'Lake Lodge and Spa' where id = 'cmp-lodge'")
        .await;
    let (_, reply) = site.get(NOBODY, "/tours/cmp-trip").await;
    let tour = reply["data"].get("tour").unwrap_or(&reply["data"]);
    assert_eq!(
        tour["itinerary"][0]["partners"][0]["name"],
        "Lake Lodge and Spa"
    );
    let body = json!({ "itinerary": tour["itinerary"] });
    assert_eq!(site.patch(SELLER, "/tours/cmp-trip", body).await.0, 200);
    assert_eq!(site.read(asked).await, before);
}

/// A new destination needs its position, a business needs a destination, and a rejected business can try again.
async fn applying(site: &Site) {
    let submit = async |extra: Value| {
        let mut body = json!({ "name": "New place", "description": "Text", "country": "Nepal" });
        for (name, value) in extra.as_object().expect("fields") {
            body[name] = value.clone();
        }
        site.call(BUYER, Method::POST, "/global/destinations/submit", body)
            .await
    };
    assert_eq!(submit(json!({})).await.0, 400, "no position");
    let half = json!({ "latitude": 28.1 });
    assert_eq!(submit(half).await.0, 400, "half a position");
    let (status, place) = submit(json!({ "latitude": 28.1, "longitude": 84.2 })).await;
    assert_eq!(status, 201, "{place}");
    let place = &place["data"]["id"];
    let unplaced =
        sqlx::raw_sql("update global_destinations set latitude = null where id = 'cmp-dest'");
    assert!(unplaced.execute(&site.db).await.is_err());

    let apply = async |kind: &str, place: &Value| {
        let body = json!({ "type": kind, "name": format!("Fix {kind}"), "destinationId": place });
        let path = "/business-partners";
        site.call(BUYER, Method::POST, path, body).await
    };
    for kind in ["guide", "hotel", "guesthouse", "restaurant", "transport"] {
        assert_eq!(apply(kind, &Value::Null).await.0, 400, "{kind} nowhere");
        assert_eq!(apply(kind, &json!("gone")).await.0, 400, "{kind} unknown");
        assert_eq!(apply(kind, place).await.0, 201, "{kind}");
    }
    assert_eq!(apply("advertiser", &Value::Null).await.0, 201);

    let id = site
        .read("select id from business_partners where name = 'Fix hotel'")
        .await;
    let path = format!("/business-partners/{}", id[0]);
    let state = format!(
        "select approval_status::text, rejection_reason from business_partners where id = '{}'",
        id[0]
    );
    let reason = json!({ "reason": "No phone" });
    let (status, _) = site.patch(ADMIN, &format!("{path}/reject"), reason).await;
    assert_eq!(status, 200);
    assert_eq!(site.read(&state).await, ["rejected|No phone"]);
    let phone = json!({ "phone": "9800000000" });
    assert_eq!(site.patch(BUYER, &path, phone).await.0, 200);
    assert_eq!(site.read(&state).await, ["pending|"]);
}

/// A hotel that lists its rooms but no daily number still has room, less what is blocked.
async fn rooms_without_a_daily_capacity(site: &Site) {
    site.run(format!(
        "insert into business_partners (id, owner_id, type, name, slug, is_approved, approval_status) values ('fix-hotel', '{OTHER}', 'hotel', 'Rooms', 'fix-rooms', true, 'approved');
         insert into business_partner_unit_types (id, business_partner_id, name, total_units) values ('fix-unit', 'fix-hotel', 'Deluxe', 5), ('fix-unit-2', 'fix-hotel', 'Twin', 4);
         insert into business_partner_unit_type_blocks (id, unit_type_id, date, channel, blocked_count) values ('fix-block', 'fix-unit', '2027-06-01', 'direct', 2);
         insert into business_partner_capacity_overrides (id, business_partner_id, date, capacity) values ('fix-over', 'fix-hotel', '2027-06-02', 0);"
    ))
    .await;
    for (day, expected) in [("2027-06-01", 7), ("2027-06-02", 0), ("2027-06-03", 9)] {
        let path = format!("/business-partners/fix-hotel/capacity/available?date={day}");
        let (_, reply) = site.get(OTHER, &path).await;
        assert_eq!(
            reply["data"]["available"],
            json!(expected),
            "{day}: {reply}"
        );
    }
    site.run(
        "insert into tour_itinerary_partners (id, tour_id, day_id, role, name, open_for_all) \
           select 'fix-open', tour_id, day_id, 'accommodation', 'Open', true from tour_itinerary_partners where id = 'cmp-link-stay'",
    )
    .await;
    let (status, open) = site
        .get(OTHER, "/business-partners/fix-hotel/open-slots")
        .await;
    let open = open["data"].as_array().expect("dates");
    let offered = open.iter().any(|slot| slot["linkId"] == "fix-open");
    assert!(status == 200 && offered, "{open:?}");
}

/// Without hours the guide is asked for the whole day, which only fits on an empty one.
async fn guide_without_hours(site: &Site) {
    site.run(
        "insert into itinerary_partner_requests (id, tour_id, tour_itinerary_partner_id, business_partner_id, role, service_date, headcount, units_requested, status, respond_by_at)
           select 'fix-day-' || n, tour_id, id, 'fix-guide-2', 'guide', current_date + 50, 2, 1, 'pending', now() + interval '1 day' from tour_itinerary_partners, generate_series(1, 2) n where id = 'cmp-link-stay'",
    )
    .await;
    for (ask, expected) in [("fix-day-1", 200), ("fix-day-2", 400)] {
        let path = format!("/business-partners/fix-guide-2/requests/{ask}");
        let (status, reply) = site
            .patch(OTHER, &path, json!({ "action": "confirm", "units": 1 }))
            .await;
        assert_eq!(status, expected, "{ask}: {reply}");
    }
}

/// The tour search on the home page asks for a trip length and a number of travellers.
async fn trip_length_and_group(site: &Site) {
    let found = async |filters: &str| {
        let (status, reply) = site
            .get(
                NOBODY,
                &format!("/tours/search?keyword=day%20trip{filters}"),
            )
            .await;
        assert_eq!(status, 200, "{filters}");
        reply["items"].as_array().expect("tours").len()
    };
    for (filters, expected) in [
        ("", 1),
        ("&minDays=2&maxDays=2", 1),
        ("&minDays=3", 0),
        ("&maxDays=1", 0),
        ("&guests=5", 1),
        ("&guests=6", 0),
        ("&guests=many", 1),
    ] {
        assert_eq!(found(filters).await, expected, "{filters}");
    }
    let (_, feed) = site.get(NOBODY, "/home").await;
    let tours = feed["data"]["tours"].as_array().expect("tours");
    let trip = tours.iter().find(|tour| tour["id"] == "cmp-flex");
    assert_eq!(trip.expect("the day trip")["days"], 2);
}
