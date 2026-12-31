//! Settings, read from the same environment variables as the Node API.

use std::{
    env,
    net::{IpAddr, Ipv4Addr, SocketAddr},
    str::FromStr,
    time::Duration,
};

use anyhow::Context;

/// The login of the mail server.
pub struct Smtp {
    pub host: String,
    pub port: u16,
    pub user: String,
    pub password: String,
    pub from: String,
}

/// Where uploads are kept (Cloudflare R2).
pub struct R2 {
    /// Without a slash at the end, like the others.
    pub endpoint: String,
    pub region: String,
    pub bucket: String,
    pub access_key: String,
    pub secret_key: String,
    pub public_url: String,
}

/// The AI accounts for the editor's writing help, and the limits on using them.
pub struct Ai {
    /// Asked in this order; those without a key are skipped.
    pub providers: Vec<String>,
    pub timeout: Duration,
    /// How long a provider that has reached its limit is left alone.
    pub rest: Duration,
    pub max_prompt: usize,
    pub max_answer: u32,
    /// Uses per person.
    pub per_minute: i64,
    pub daily: i64,
    /// Uses by everyone together, 0 for no limit.
    pub daily_for_all: i64,
    pub gemini_key: Option<String>,
    pub gemini_model: String,
    /// The account and its token.
    pub cloudflare: Option<(String, String)>,
    pub cloudflare_model: String,
    pub openrouter_key: Option<String>,
    pub openrouter_model: String,
}

/// Holds secrets, so it has no `Debug`.
pub struct Config {
    pub listen: SocketAddr,
    pub database_url: String,
    pub database_pool_max: u32,
    pub redis_url: String,
    /// Requests allowed per visitor per 15 minutes.
    pub general_rate_limit: i64,
    pub allowed_origins: Vec<String>,
    pub jwt_secret: String,
    pub production: bool,
    /// Set only when `NODE_ENV` says so: new accounts then need no email check.
    pub development: bool,
    pub turnstile_secret: Option<String>,
    pub google_client_id: Option<String>,
    pub facebook_app_id: Option<String>,
    pub facebook_app_secret: Option<String>,
    /// The website's address, for links in emails.
    pub site_url: String,
    /// The host name passkeys belong to.
    pub passkey_host: String,
    pub encryption_key: String,
    pub smtp: Option<Smtp>,
    /// Who gets contact-form messages; every admin when empty.
    pub admin_emails: Vec<String>,
    /// The user id of the one admin who may look at the site as another user. Nobody may when unset.
    pub main_admin: Option<String>,
    pub r2: R2,
    pub ai: Ai,
    pub openai_url: String,
    /// The percentage the platform keeps when an admin has set none.
    pub commission_rate: f64,
}

impl Config {
    pub fn from_env() -> anyhow::Result<Self> {
        let production = env::var("NODE_ENV").is_ok_and(|value| value != "development");
        let frontend = env::var("FRONTEND_DOMAIN").unwrap_or_default();
        let home_page = env::var("HOME_PAGE").unwrap_or_default();
        let jwt_secret = env::var("JWT_SECRET").unwrap_or_default();
        // An empty secret would let anyone sign their own login.
        anyhow::ensure!(!jwt_secret.is_empty(), "JWT_SECRET is not set");
        let site_url = frontend
            .split(',')
            .map(str::trim)
            .find(|origin| is_web(origin))
            .unwrap_or("https://tourbnt.com")
            .trim_end_matches('/')
            .to_owned();
        let host = site_url.split_once("://").map_or("", |(_, host)| host);
        let host = host.split([':', '/']).next().unwrap_or_default().to_owned();
        let encryption_key = set("ENCRYPTION_KEY").unwrap_or_else(|| {
            if production {
                tracing::error!("ENCRYPTION_KEY is not set: saved API keys are encrypted with the public development key");
            }
            "this-is-a-32-char-development-key!".to_owned()
        });
        let smtp = match (set("MAILEROO_SMTP_USER"), set("MAILEROO_SMTP_PASS")) {
            (Some(user), Some(password)) => Some(Smtp {
                host: parsed("MAILEROO_SMTP_HOST", "smtp.maileroo.com".to_owned())?,
                port: parsed("MAILEROO_SMTP_PORT", 587)?,
                from: set("MAILEROO_FROM_EMAIL").unwrap_or_else(|| user.clone()),
                user,
                password,
            }),
            _ => {
                tracing::warn!(
                    "MAILEROO_SMTP_USER / MAILEROO_SMTP_PASS are not set: no emails are sent"
                );
                None
            }
        };
        let trimmed = |name| {
            set(name)
                .unwrap_or_default()
                .trim_end_matches('/')
                .to_owned()
        };
        Ok(Self {
            jwt_secret,
            development: env::var("NODE_ENV").is_ok_and(|value| value == "development"),
            turnstile_secret: set("TURNSTILE_SECRET_KEY"),
            google_client_id: set("GOOGLE_CLIENT_ID"),
            facebook_app_id: set("FACEBOOK_APP_ID"),
            facebook_app_secret: set("FACEBOOK_APP_SECRET"),
            passkey_host: set("WEBAUTHN_RP_ID").unwrap_or(host),
            site_url,
            encryption_key,
            smtp,
            admin_emails: list(&env::var("ADMIN_NOTIFY_EMAIL").unwrap_or_default()),
            main_admin: set("MAIN_ADMIN_ID"),
            r2: R2 {
                endpoint: trimmed("CLOUDFLARE_R2_ENDPOINT"),
                region: "auto".to_owned(),
                bucket: trimmed("CLOUDFLARE_R2_BUCKET_NAME"),
                access_key: trimmed("CLOUDFLARE_R2_ACCESS_KEY_ID"),
                secret_key: set("CLOUDFLARE_R2_SECRET_ACCESS_KEY").unwrap_or_default(),
                public_url: trimmed("CLOUDFLARE_R2_PUBLIC_URL"),
            },
            production: env::var("NODE_ENV").is_ok_and(|value| value == "production"),
            // Forwarded visitor addresses are believed, so only a proxy may reach this port. In a container
            // set 0.0.0.0 and don't publish the port.
            listen: SocketAddr::new(
                parsed("RUST_API_HOST", IpAddr::V4(Ipv4Addr::LOCALHOST))?,
                parsed("RUST_API_PORT", 8001)?,
            ),
            database_url: env::var("DATABASE_URL").context("DATABASE_URL is not set")?,
            database_pool_max: parsed("DATABASE_POOL_MAX", 10)?,
            redis_url: parsed("REDIS_URL", "redis://127.0.0.1:6379".to_owned())?,
            general_rate_limit: parsed("GENERAL_RATE_LIMIT", if production { 1500 } else { 2000 })?,
            ai: Ai {
                providers: list(
                    &set("AI_PROVIDER_ORDER")
                        .unwrap_or_else(|| "gemini,cloudflare,openrouter".to_owned())
                        .to_lowercase(),
                ),
                timeout: Duration::from_millis(parsed("AI_REQUEST_TIMEOUT_MS", 10_000)?),
                rest: Duration::from_millis(parsed("AI_PROVIDER_COOLDOWN_MS", 60_000)?),
                max_prompt: parsed("AI_MAX_PROMPT_CHARS", 6000)?,
                max_answer: parsed("AI_MAX_OUTPUT_TOKENS", 1024)?,
                per_minute: parsed("AI_USER_PER_MINUTE_LIMIT", 6)?,
                daily: parsed("AI_USER_DAILY_LIMIT", 30)?,
                daily_for_all: parsed("AI_GLOBAL_DAILY_LIMIT", 0)?,
                gemini_key: set("GEMINI_API_KEY"),
                gemini_model: parsed("GEMINI_MODEL", "gemini-flash-latest".to_owned())?,
                cloudflare: set("CLOUDFLARE_AI_ACCOUNT_ID")
                    .or_else(|| set("CLOUDFLARE_ACCOUNT_ID"))
                    .or_else(|| set("CLOUDFLARE_R2_ACCOUNT_ID"))
                    .zip(set("CLOUDFLARE_AI_API_TOKEN")),
                cloudflare_model: parsed(
                    "CLOUDFLARE_AI_MODEL",
                    "@cf/meta/llama-3.1-8b-instruct".to_owned(),
                )?,
                openrouter_key: set("OPENROUTER_API_KEY"),
                openrouter_model: parsed(
                    "OPENROUTER_MODEL",
                    "meta-llama/llama-3.3-70b-instruct:free".to_owned(),
                )?,
            },
            openai_url: set("OPENAI_API_BASE_URL")
                .unwrap_or_else(|| "https://api.openai.com/v1".to_owned())
                .trim_end_matches('/')
                .to_owned(),
            commission_rate: parsed("DEFAULT_COMMISSION_RATE", 10.0)?,
            allowed_origins: list(&format!("{frontend},{home_page}")),
        })
    }

    /// The website's own addresses, as a browser reports them.
    pub fn website_origins(&self) -> impl Iterator<Item = &str> {
        self.allowed_origins
            .iter()
            .filter(|origin| is_web(origin))
            .map(|origin| origin.trim_end_matches('/'))
    }
}

fn is_web(address: &str) -> bool {
    address.starts_with("https://") || address.starts_with("http://")
}

fn set(name: &str) -> Option<String> {
    env::var(name).ok().filter(|value| !value.is_empty())
}

fn list(text: &str) -> Vec<String> {
    text.split(',')
        .map(str::trim)
        .filter(|part| !part.is_empty())
        .map(str::to_owned)
        .collect()
}

fn parsed<T>(name: &str, default: T) -> anyhow::Result<T>
where
    T: FromStr,
    T::Err: std::error::Error + Send + Sync + 'static,
{
    match env::var(name) {
        Ok(value) if !value.is_empty() => value
            .parse()
            .with_context(|| format!("{name} is not valid")),
        _ => Ok(default),
    }
}
