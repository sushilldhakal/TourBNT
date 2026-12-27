//! Work that runs by itself. Safe in several copies of the server at once.

use std::time::Duration;

use tokio::time::{MissedTickBehavior, interval_at};

use crate::{
    app::{App, AppState},
    suppliers,
};

const VIEWS_EVERY: Duration = Duration::from_secs(30);
const EXPIRE_EVERY: Duration = Duration::from_secs(15 * 60);

pub fn start(app: &AppState) {
    let views = app.clone();
    tokio::spawn(async move {
        let mut ticks = every(VIEWS_EVERY);
        loop {
            ticks.tick().await;
            save_views(&views).await;
        }
    });
    let requests = app.clone();
    tokio::spawn(async move {
        let mut ticks = every(EXPIRE_EVERY);
        loop {
            ticks.tick().await;
            if let Err(error) = suppliers::expire(&requests).await {
                tracing::error!(?error, "old supplier requests not closed");
            }
        }
    });
}

fn every(period: Duration) -> tokio::time::Interval {
    let mut ticks = interval_at(tokio::time::Instant::now() + period, period);
    ticks.set_missed_tick_behavior(MissedTickBehavior::Delay);
    ticks
}

/// Moves the tour views counted in Redis to Postgres. Also runs once when the server stops.
pub async fn save_views(app: &App) {
    let views = match app.cache.take_views().await {
        Ok(views) if views.is_empty() => return,
        Ok(views) => views,
        Err(error) => {
            tracing::error!(%error, "tour views not read from Redis");
            return;
        }
    };
    let (ids, counts): (Vec<String>, Vec<i64>) = views.iter().cloned().unzip();
    let saved = sqlx::query(
        "update tours set views = tours.views + v.count from unnest($1::text[], $2::int8[]) as v(id, count) where tours.id = v.id",
    )
    .bind(ids)
    .bind(counts)
    .execute(&app.db)
    .await;
    if let Err(error) = saved {
        tracing::error!(%error, "tour views not saved, trying again later");
        if let Err(error) = app.cache.return_views(&views).await {
            tracing::error!(%error, "tour views lost");
        }
    }
}
