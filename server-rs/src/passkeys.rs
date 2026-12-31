//! Signing in with a fingerprint, face or device PIN: `/auth/passkeys` (WebAuthn).
//!
//! The browser signs a random challenge with a key that never leaves the device; the server keeps the public
//! key. A challenge lives in a signed cookie for five minutes and works once.

use axum::{
    Router,
    routing::{get, patch, post},
};
use base64::{Engine, prelude::BASE64_URL_SAFE_NO_PAD as BASE64URL};
use ciborium::Value as Cbor;
use jsonwebtoken::{Algorithm, DecodingKey, crypto};
use p256::ecdsa::Signature;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::{
    app::{App, AppState},
    auth::{self, User},
    db,
    http::{self, Reply, Req},
    logins,
    reply::ApiError,
    storage::{hex, random},
    users,
};

const COOKIE: &str = "pk_challenge";
const LIFETIME: u32 = 5 * 60;
const MOST: usize = 10;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(list))
        .route("/register/options", post(register_options))
        .route("/register/verify", post(register))
        .route("/{id}", patch(rename).delete(remove))
}

/// Limited to a few tries per visitor, like the other logins.
pub fn logins() -> Router<AppState> {
    Router::new()
        .route("/login/options", post(login_options))
        .route("/login/verify", post(login))
}

async fn owned(app: &App, user: &str) -> sqlx::Result<Vec<Value>> {
    let query = sqlx::query(
        "select id, name, device_type, backed_up, created_at, last_used_at from passkeys where user_id = $1 order by created_at desc",
    );
    db::all(&app.db, query.bind(user)).await
}

async fn list(user: User, req: Req) -> Reply {
    http::ok(owned(&req.app, &user.id).await?, "Passkeys")
}

async fn rename(user: User, req: Req) -> Reply {
    let name: String = req.trimmed("name").chars().take(60).collect();
    if name.is_empty() {
        return Err(ApiError::bad("Give the passkey a name."));
    }
    let query = sqlx::query(
        "update passkeys set name = $3, updated_at = now() where id = $1 and user_id = $2",
    );
    let changed = query
        .bind(req.param("id"))
        .bind(&user.id)
        .bind(name)
        .execute(&req.app.db)
        .await?;
    if changed.rows_affected() == 0 {
        return Err(ApiError::missing("Passkey not found"));
    }
    http::ok(owned(&req.app, &user.id).await?, "Passkey renamed")
}

async fn remove(user: User, req: Req) -> Reply {
    let query = sqlx::query("delete from passkeys where id = $1 and user_id = $2");
    let removed = query
        .bind(req.param("id"))
        .bind(&user.id)
        .execute(&req.app.db)
        .await?;
    if removed.rows_affected() == 0 {
        return Err(ApiError::missing("Passkey not found"));
    }
    http::ok(owned(&req.app, &user.id).await?, "Passkey removed")
}

// Challenges

fn new_challenge(req: &Req, purpose: &str, user: Option<&str>) -> Result<String, ApiError> {
    let challenge = BASE64URL.encode(random::<32>());
    let now = chrono::Utc::now().timestamp();
    let claims = json!({ "c": challenge, "p": purpose, "u": user, "iat": now, "exp": now + i64::from(LIFETIME) });
    let token = auth::sign(&req.app, &claims)?;
    req.cookies.add(&auth::cookie_text(
        &req.app,
        COOKIE,
        &token,
        i64::from(LIFETIME),
    ));
    Ok(challenge)
}

async fn take_challenge(req: &Req, purpose: &str, user: Option<&str>) -> Result<String, ApiError> {
    req.cookies.add(&auth::expired_cookie(&req.app, COOKIE));
    let expired = || ApiError::bad("This request has expired. Please try again.");
    let token = auth::cookie(&req.headers, COOKIE).ok_or_else(expired)?;
    let claims = auth::read_signed(&req.app, &token).ok_or_else(expired)?;
    let challenge = claims["c"]
        .as_str()
        .filter(|challenge| !challenge.is_empty())
        .ok_or_else(expired)?;
    if claims["p"] != purpose || claims["u"].as_str() != user {
        return Err(expired());
    }
    let key = format!("passkey:challenge:{}", hex(&Sha256::digest(challenge)));
    if !req.app.cache.try_lock(&key, LIFETIME).await {
        return Err(expired());
    }
    Ok(challenge.to_owned())
}

// Adding a passkey

async fn register_options(user: User, req: Req) -> Reply {
    let account = users::find(&req.app, &user.id).await?;
    let query =
        sqlx::query("select id, transports from passkeys where user_id = $1").bind(&user.id);
    let mut existing = db::all(&req.app.db, query).await?;
    if existing.len() >= MOST {
        return Err(ApiError::bad(
            "You can add up to 10 passkeys. Remove one you no longer use first.",
        ));
    }
    for passkey in &mut existing {
        passkey["type"] = "public-key".into();
        if passkey["transports"].is_null()
            && let Some(fields) = passkey.as_object_mut()
        {
            fields.remove("transports");
        }
    }
    let challenge = new_challenge(&req, "register", Some(&user.id))?;
    // EdDSA, ES256 and RS256.
    let kinds = [-8, -7, -257].map(|alg| json!({ "alg": alg, "type": "public-key" }));
    http::ok(
        json!({
            "challenge": challenge,
            "rp": { "name": "TourBnT", "id": req.app.config.passkey_host },
            "user": { "id": BASE64URL.encode(&user.id), "name": account["email"], "displayName": account["name"] },
            "pubKeyCredParams": kinds,
            "timeout": 60000,
            "attestation": "none",
            "excludeCredentials": existing,
            // Kept on the device, so people sign in without typing their address. The device checks who it is.
            "authenticatorSelection": { "residentKey": "required", "userVerification": "required", "requireResidentKey": true },
            "extensions": { "credProps": true },
            "hints": [],
        }),
        "Registration options",
    )
}

async fn register(user: User, req: Req) -> Reply {
    let challenge = take_challenge(&req, "register", Some(&user.id)).await?;
    let response = req.field("response");
    let new = new_passkey(&req.app, response, &challenge)
        .map_err(|error| ApiError::bad(format!("This passkey could not be added: {error}")))?;
    let name: String = req.trimmed("name").chars().take(60).collect();
    let query = sqlx::query(
        "insert into passkeys (id, user_id, public_key, counter, transports, device_type, backed_up, name) \
         values ($1, $2, $3, $4, $5, $6, $7, nullif($8, '')) on conflict do nothing",
    );
    let transports = response["response"]
        .get("transports")
        .filter(|list| list.is_array());
    let query = query
        .bind(new.id)
        .bind(&user.id)
        .bind(BASE64URL.encode(&new.key))
        .bind(i64::from(new.device.counter));
    let kind = if new.device.can_sync {
        "multiDevice"
    } else {
        "singleDevice"
    };
    query
        .bind(transports)
        .bind(kind)
        .bind(new.device.synced)
        .bind(name)
        .execute(&req.app.db)
        .await?;
    http::created(owned(&req.app, &user.id).await?, "Passkey added")
}

struct NewPasskey {
    id: String,
    /// COSE encoded.
    key: Vec<u8>,
    device: Device,
}

fn new_passkey(app: &App, response: &Value, challenge: &str) -> anyhow::Result<NewPasskey> {
    let id = credential_id(response)?;
    client_data(app, response, "webauthn.create", challenge)?;
    let attestation: Cbor =
        ciborium::from_reader(&*bytes(&response["response"]["attestationObject"])?)?;
    let device =
        entry(&attestation, |name| name.as_text() == Some("authData")).and_then(Cbor::as_bytes);
    let device = device.ok_or_else(|| anyhow::anyhow!("no device data"))?;
    let (device, rest) = Device::read(app, device)?;
    anyhow::ensure!(device.has_key, "no key was made");
    // 16 bytes naming the device model, the id's length, the id, then the key.
    let length = rest
        .get(16..18)
        .ok_or_else(|| anyhow::anyhow!("device data is cut off"))?;
    let length = usize::from(u16::from_be_bytes([length[0], length[1]]));
    let (signed_id, rest) = rest[18..]
        .split_at_checked(length)
        .ok_or_else(|| anyhow::anyhow!("device data is cut off"))?;
    anyhow::ensure!(
        BASE64URL.encode(signed_id) == id,
        "the passkey id does not match"
    );
    let mut after = rest;
    let key: Cbor = ciborium::from_reader(&mut after)?;
    // Refuses kinds of key that could not be checked at sign-in.
    public_key(&key)?;
    Ok(NewPasskey {
        id,
        key: rest[..rest.len() - after.len()].to_vec(),
        device,
    })
}

// Signing in

async fn login_options(req: Req) -> Reply {
    let challenge = new_challenge(&req, "login", None)?;
    // No list of keys: the device offers whichever of its passkeys belong to this site.
    http::ok(
        json!({ "rpId": req.app.config.passkey_host, "challenge": challenge, "timeout": 60000, "userVerification": "required" }),
        "Authentication options",
    )
}

async fn login(req: Req) -> Reply {
    let challenge = take_challenge(&req, "login", None).await?;
    let unknown = || {
        ApiError::unauthorized(
            "This passkey is not recognised. It may have been removed from your account.",
        )
    };
    let response = req.field("response");
    let id = response["id"].as_str().ok_or_else(unknown)?;
    let passkey = db::first(
        &req.app.db,
        sqlx::query("select * from passkeys where id = $1").bind(id),
    )
    .await?;
    let passkey = passkey.ok_or_else(unknown)?;
    let counter = signed_in(&req.app, response, &challenge, &passkey).map_err(|error| {
        tracing::warn!(%error, "passkey sign-in refused");
        ApiError::unauthorized("Passkey sign-in could not be verified. Please try again.")
    })?;
    let account = db::first(
        &req.app.db,
        sqlx::query("select * from users where id = $1").bind(http::text(&passkey["userId"])),
    )
    .await?;
    let account = account.ok_or_else(unknown)?;
    let query = sqlx::query(
        "update passkeys set counter = $2, last_used_at = now(), updated_at = now() where id = $1",
    );
    query
        .bind(id)
        .bind(i64::from(counter))
        .execute(&req.app.db)
        .await?;
    logins::start_session(&req, &account, *req.field("keepMeSignedIn") == json!(true))
}

/// Checks the device's signature and returns its new use count.
fn signed_in(app: &App, response: &Value, challenge: &str, passkey: &Value) -> anyhow::Result<u32> {
    credential_id(response)?;
    let client = client_data(app, response, "webauthn.get", challenge)?;
    let data = bytes(&response["response"]["authenticatorData"])?;
    let (device, _) = Device::read(app, &data)?;
    let key: Cbor = ciborium::from_reader(&*bytes(&passkey["publicKey"])?)?;
    let (algorithm, key) = public_key(&key)?;
    let mut signature = bytes(&response["response"]["signature"])?;
    if algorithm == Algorithm::ES256 {
        signature = Signature::from_der(&signature)?.to_bytes().to_vec();
    }
    let signed = [data.as_slice(), &Sha256::digest(client)].concat();
    let valid = crypto::verify(&BASE64URL.encode(signature), &signed, &key, algorithm)?;
    anyhow::ensure!(valid, "wrong signature");
    // A count that doesn't rise means the key was copied. Synced passkeys always send 0.
    let before = passkey["counter"].as_i64().unwrap_or_default();
    let now = i64::from(device.counter);
    anyhow::ensure!(
        (now == 0 && before == 0) || now > before,
        "the use count did not rise"
    );
    Ok(device.counter)
}

// Reading what the browser sent

fn bytes(value: &Value) -> anyhow::Result<Vec<u8>> {
    let text = value
        .as_str()
        .ok_or_else(|| anyhow::anyhow!("a part is missing"))?;
    Ok(BASE64URL.decode(text.trim_end_matches('='))?)
}

fn credential_id(response: &Value) -> anyhow::Result<String> {
    let id = response["id"]
        .as_str()
        .filter(|id| !id.is_empty())
        .ok_or_else(|| anyhow::anyhow!("no passkey id"))?;
    anyhow::ensure!(
        response["rawId"] == id && response["type"] == "public-key",
        "not a passkey"
    );
    Ok(id.to_owned())
}

/// The browser's own account of the request: what it was for, our challenge, and the site it happened on.
fn client_data(
    app: &App,
    response: &Value,
    kind: &str,
    challenge: &str,
) -> anyhow::Result<Vec<u8>> {
    let text = bytes(&response["response"]["clientDataJSON"])?;
    let data: Value = serde_json::from_slice(&text)?;
    anyhow::ensure!(data["type"] == kind, "wrong kind of request");
    anyhow::ensure!(data["challenge"] == challenge, "wrong challenge");
    let origin = data["origin"].as_str().unwrap_or_default();
    anyhow::ensure!(
        app.config.website_origins().any(|ours| ours == origin),
        "wrong website"
    );
    Ok(text)
}

struct Device {
    has_key: bool,
    can_sync: bool,
    synced: bool,
    counter: u32,
}

impl Device {
    /// Also checks that the device used a passkey of this site and knew who was using it.
    fn read<'a>(app: &App, data: &'a [u8]) -> anyhow::Result<(Self, &'a [u8])> {
        let (head, rest) = data
            .split_at_checked(37)
            .ok_or_else(|| anyhow::anyhow!("device data is cut off"))?;
        anyhow::ensure!(
            head[..32] == Sha256::digest(&app.config.passkey_host)[..],
            "made for another website"
        );
        let has = |bit: u8| head[32] & (1 << bit) != 0;
        anyhow::ensure!(has(0) && has(2), "the device did not check who you are");
        anyhow::ensure!(has(3) || !has(4), "the device data contradicts itself");
        let counter = u32::from_be_bytes([head[33], head[34], head[35], head[36]]);
        Ok((
            Self {
                has_key: has(6),
                can_sync: has(3),
                synced: has(4),
                counter,
            },
            rest,
        ))
    }
}

fn entry(map: &Cbor, wanted: impl Fn(&Cbor) -> bool) -> Option<&Cbor> {
    map.as_map()?
        .iter()
        .find(|(name, _)| wanted(name))
        .map(|(_, value)| value)
}

/// Reads a COSE key: ES256 on P-256, EdDSA on Ed25519, or RS256.
fn public_key(key: &Cbor) -> anyhow::Result<(Algorithm, DecodingKey)> {
    let number = |label: i64| {
        let value = entry(key, |name| name.as_integer() == Some(label.into()))?;
        i64::try_from(value.as_integer()?).ok()
    };
    let part = |label: i64| {
        let value =
            entry(key, |name| name.as_integer() == Some(label.into())).and_then(Cbor::as_bytes);
        value.ok_or_else(|| anyhow::anyhow!("the key is incomplete"))
    };
    Ok(match (number(1), number(3), number(-1)) {
        (Some(2), Some(-7), Some(1)) => {
            let (x, y) = (BASE64URL.encode(part(-2)?), BASE64URL.encode(part(-3)?));
            (Algorithm::ES256, DecodingKey::from_ec_components(&x, &y)?)
        }
        (Some(1), Some(-8), Some(6)) => (
            Algorithm::EdDSA,
            DecodingKey::from_ed_components(&BASE64URL.encode(part(-2)?))?,
        ),
        (Some(3), Some(-257), _) => (
            Algorithm::RS256,
            DecodingKey::from_rsa_raw_components(part(-1)?, part(-2)?),
        ),
        _ => anyhow::bail!("this kind of key is not supported"),
    })
}
