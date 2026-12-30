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
    rejected_business(&site).await;
    verification_link(&site).await;
    long_conversation(&site).await;
    unapproved_review(&site).await;
    refused_values(&site).await;
    accounts(&site).await;
    guide_asked_twice(&site).await;
    replaced_supplier(&site).await;
    destinations(&site).await;
    renamed_business(&site).await;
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
        "insert into global_destinations (id, name, description, country, created_by, is_approved, is_active, approval_status) values ('fix-place', 'Fix place', 'Text', 'Nepal', '{SELLER}', true, true, 'approved')"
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
