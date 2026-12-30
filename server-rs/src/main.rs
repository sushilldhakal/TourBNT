//! The TourBNT API. See README.md.

mod admin;
mod ads;
mod agencies;
mod ai;
mod app;
mod auth;
mod bookings;
mod cache;
mod catalog;
mod config;
mod conversations;
mod dashboard;
mod db;
mod email;
mod gallery;
mod health;
mod home;
mod http;
mod human;
mod inbox;
mod invalidate;
mod jobs;
mod json;
mod library;
mod logins;
mod migrations;
mod monitoring;
mod newsletters;
mod notify;
mod open_slots;
mod operations;
mod partners;
mod passkeys;
mod payouts;
mod posts;
mod presets;
mod pricing;
mod promo;
mod query;
mod rate_limit;
mod reply;
mod reviews;
mod route_map;
mod secret;
mod storage;
mod suppliers;
mod timeline;
mod tour_detail;
mod tour_edit;
mod tour_form;
mod tours;
mod users;

use std::env;

use anyhow::Context;
use sentry::integrations::tracing::ErrorLayer;
use tokio::{net::TcpListener, signal::unix};
use tracing::level_filters::LevelFilter;
use tracing_subscriber::{Layer, layer::SubscriberExt, util::SubscriberInitExt};

fn main() -> anyhow::Result<()> {
    dotenvy::dotenv().ok();
    // Before the runtime starts, so that every thread reports to it.
    let _sentry = report_errors();
    tokio::runtime::Builder::new_multi_thread()
        .enable_all()
        .build()?
        .block_on(serve())
}

/// Logs to the console, and sends errors to Sentry when `SENTRY_DSN` is set. Only the error itself is
/// sent: no addresses, cookies or request bodies, and no other log lines.
fn report_errors() -> Option<sentry::ClientInitGuard> {
    let dsn = env::var("SENTRY_DSN").ok().filter(|dsn| !dsn.is_empty());
    let guard = dsn.map(|dsn| {
        let environment = env::var("NODE_ENV").unwrap_or_else(|_| "development".to_owned());
        let options = sentry::ClientOptions::new().environment(environment);
        sentry::init((dsn, options))
    });
    tracing_subscriber::registry()
        .with(LevelFilter::INFO)
        .with(tracing_subscriber::fmt::layer())
        .with(ErrorLayer::new().with_filter(LevelFilter::ERROR))
        .init();
    guard
}

async fn serve() -> anyhow::Result<()> {
    let config = config::Config::from_env()?;
    if env::args().nth(1).as_deref() == Some("create-admin") {
        return admin::create(&config.database_url).await;
    }
    // Loud in the log, but the site stays up: only new features that need the change will fail.
    if let Err(error) = migrations::run(&config.database_url).await {
        tracing::error!("MIGRATIONS FAILED: {error:#}");
    }
    let address = config.listen;
    let app = app::App::new(config)?;

    let listener = TcpListener::bind(address)
        .await
        .with_context(|| format!("listening on {address}"))?;
    tracing::info!("listening on {address}");
    jobs::start(&app);
    axum::serve(listener, app::router(app.clone()))
        .with_graceful_shutdown(shutdown_requested())
        .await?;
    jobs::save_views(&app).await;
    Ok(())
}

/// Resolves on SIGTERM or Ctrl-C, which is how Docker and PM2 ask a process to stop.
async fn shutdown_requested() {
    let mut terminate =
        unix::signal(unix::SignalKind::terminate()).expect("SIGTERM handler can be installed");
    tokio::select! {
        _ = terminate.recv() => {}
        _ = tokio::signal::ctrl_c() => {}
    }
}
