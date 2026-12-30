//! `tourbnt-api create-admin`: makes an admin account, or makes an existing account an admin.

use std::env;

use anyhow::{Context, ensure};
use sqlx::{Connection, PgConnection};

use crate::logins;

/// Reads `ADMIN_EMAIL`, `ADMIN_PASSWORD` and, if set, `ADMIN_NAME` and `ADMIN_PHONE`.
pub async fn create(database_url: &str) -> anyhow::Result<()> {
    let email = logins::normal(&env::var("ADMIN_EMAIL").context("ADMIN_EMAIL is not set")?);
    let password = env::var("ADMIN_PASSWORD").context("ADMIN_PASSWORD is not set")?;
    ensure!(email.contains('@'), "ADMIN_EMAIL is not an email address");
    ensure!(
        password.chars().count() >= 8,
        "ADMIN_PASSWORD must be at least 8 characters"
    );
    let password = bcrypt::hash(password, 10)?;
    let name = env::var("ADMIN_NAME").unwrap_or_else(|_| "Admin".to_owned());

    let mut db = PgConnection::connect(database_url).await?;
    let changed = sqlx::query(
        "update users set role = 'admin', verified = true, password = $2, name = $3 where lower(email) = $1",
    )
    .bind(&email)
    .bind(&password)
    .bind(&name)
    .execute(&mut db)
    .await?
    .rows_affected();
    if changed == 0 {
        sqlx::query(
            "insert into users (email, password, name, phone, role, verified) values ($1, $2, $3, $4, 'admin', true)",
        )
        .bind(&email)
        .bind(&password)
        .bind(&name)
        .bind(env::var("ADMIN_PHONE").ok())
        .execute(&mut db)
        .await?;
    }
    println!("{email} is an admin now");
    Ok(())
}
