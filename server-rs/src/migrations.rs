//! Changes to the database's tables. The files in `migrations/` are part of the program, and those a
//! database doesn't have yet run when the server starts.

use anyhow::Context;
use sqlx::{Connection, PgConnection, migrate::Migrator};

static MIGRATIONS: Migrator = sqlx::migrate!();

/// Runs what is missing, each file completely or not at all.
pub async fn run(database_url: &str) -> anyhow::Result<()> {
    // Its own connection: a failed run keeps its lock until the connection closes.
    let mut db = PgConnection::connect(database_url)
        .await
        .context("connecting to the database")?;
    let result = apply(&mut db).await;
    db.close().await.ok();
    result
}

async fn apply(db: &mut PgConnection) -> anyhow::Result<()> {
    if let Some(done) = done_by_drizzle(db).await? {
        MIGRATIONS.skip(&mut *db, Some(done)).await?;
    }
    MIGRATIONS.run(db).await?;
    Ok(())
}

/// The last file that Drizzle ran, for a database from before December 2026. Drizzle ran the same files
/// in the same order, so the number of rows in its list says how far it got.
async fn done_by_drizzle(db: &mut PgConnection) -> anyhow::Result<Option<i64>> {
    let known: bool = sqlx::query_scalar(
        "select to_regclass('drizzle.__drizzle_migrations') is not null and to_regclass('public._sqlx_migrations') is null",
    )
    .fetch_one(&mut *db)
    .await?;
    if !known {
        return Ok(None);
    }
    let ran: i64 = sqlx::query_scalar("select count(*) from drizzle.__drizzle_migrations")
        .fetch_one(db)
        .await?;
    let Some(last) = usize::try_from(ran)?.checked_sub(1) else {
        return Ok(None);
    };
    let file = MIGRATIONS.iter().nth(last);
    let file =
        file.with_context(|| format!("Drizzle ran {ran} migrations, more than there are"))?;
    Ok(Some(file.version))
}
