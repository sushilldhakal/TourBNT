//! Rows as JSON in the Node API's shape, and inserts and updates from JSON.

use chrono::NaiveDate;
use serde_json::{Map, Value};
use sqlx::{
    AssertSqlSafe, Column, PgExecutor, Postgres, Row, TypeInfo, ValueRef,
    postgres::{PgArguments, PgRow},
    query::Query,
};

use crate::json::{Float, Json, Timestamp};

pub type Sql<'q> = Query<'q, Postgres, PgArguments>;

pub async fn all(db: impl PgExecutor<'_>, query: Sql<'_>) -> sqlx::Result<Vec<Value>> {
    query.fetch_all(db).await?.iter().map(to_json).collect()
}

pub async fn first(db: impl PgExecutor<'_>, query: Sql<'_>) -> sqlx::Result<Option<Value>> {
    query
        .fetch_optional(db)
        .await?
        .as_ref()
        .map(to_json)
        .transpose()
}

/// The single row of a query that always has one, such as `insert ... returning`.
pub async fn one(db: impl PgExecutor<'_>, query: Sql<'_>) -> sqlx::Result<Value> {
    to_json(&query.fetch_one(db).await?)
}

pub async fn count(db: impl PgExecutor<'_>, query: Sql<'_>) -> sqlx::Result<i64> {
    query.fetch_one(db).await?.try_get(0)
}

/// Inserts `fields` (camelCase names) and returns the whole row. Fields left out get the column default.
pub async fn insert(db: impl PgExecutor<'_>, table: &str, fields: &Value) -> sqlx::Result<Value> {
    let columns = columns(fields).join(", ");
    let sql = format!(
        "insert into {table} ({columns}) select {columns} from jsonb_populate_record(null::{table}, $1) returning *"
    );
    one(db, sqlx::query(AssertSqlSafe(sql)).bind(snake_keys(fields))).await
}

/// [`insert`] for several rows with the same fields.
pub async fn insert_all(
    db: impl PgExecutor<'_>,
    table: &str,
    rows: &[Value],
) -> sqlx::Result<Vec<Value>> {
    let Some(first) = rows.first() else {
        return Ok(Vec::new());
    };
    let columns = columns(first).join(", ");
    let sql = format!(
        "insert into {table} ({columns}) select {columns} from jsonb_populate_recordset(null::{table}, $1) returning *"
    );
    let rows: Value = rows.iter().map(snake_keys).collect();
    all(db, sqlx::query(AssertSqlSafe(sql)).bind(rows)).await
}

pub async fn find(
    db: impl PgExecutor<'_>,
    table: &'static str,
    id: &str,
) -> sqlx::Result<Option<Value>> {
    let sql = format!("select * from {table} where id = $1");
    first(db, sqlx::query(AssertSqlSafe(sql)).bind(id)).await
}

/// Changes `fields` and `updated_at` of one row, and returns it if it exists.
pub async fn update(
    db: impl PgExecutor<'_>,
    table: &str,
    id: &str,
    fields: &Value,
) -> sqlx::Result<Option<Value>> {
    update_if(db, table, id, fields, "true").await
}

/// [`update`], only when the row still meets `condition` (SQL text, so never anything a visitor sent).
pub async fn update_if(
    db: impl PgExecutor<'_>,
    table: &str,
    id: &str,
    fields: &Value,
    condition: &str,
) -> sqlx::Result<Option<Value>> {
    let mut changes: Vec<String> = columns(fields)
        .iter()
        .map(|column| format!("{column} = new.{column}"))
        .collect();
    changes.push("updated_at = now()".to_owned());
    let sql = format!(
        "update {table} set {} from jsonb_populate_record(null::{table}, $1) as new where {table}.id = $2 and {condition} returning {table}.*",
        changes.join(", ")
    );
    let query = sqlx::query(AssertSqlSafe(sql))
        .bind(snake_keys(fields))
        .bind(id);
    first(db, query).await
}

/// Column names go into the SQL text, so anything that isn't a plain name is dropped.
fn columns(fields: &Value) -> Vec<String> {
    let names = fields.as_object().into_iter().flat_map(Map::keys);
    names
        .map(|name| snake(name))
        .filter(|name| {
            name.bytes()
                .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'_')
        })
        .collect()
}

fn snake_keys(fields: &Value) -> Value {
    let fields = fields.as_object().into_iter().flatten();
    Value::Object(
        fields
            .map(|(name, value)| (snake(name), value.clone()))
            .collect(),
    )
}

fn snake(name: &str) -> String {
    let mut text = String::with_capacity(name.len() + 4);
    for letter in name.chars() {
        if letter.is_ascii_uppercase() {
            text.push('_');
        }
        text.push(letter.to_ascii_lowercase());
    }
    text
}

fn camel(name: &str) -> String {
    let mut text = String::with_capacity(name.len());
    let mut upper = false;
    for letter in name.chars() {
        if letter == '_' {
            upper = true;
        } else {
            text.push(if upper {
                letter.to_ascii_uppercase()
            } else {
                letter
            });
            upper = false;
        }
    }
    text
}

/// Column names turn into camelCase. A column called `author.name` goes into a nested `author` object,
/// which becomes null when all its columns are (a left join that found nothing).
pub fn to_json(row: &PgRow) -> sqlx::Result<Value> {
    let mut object = Map::new();
    for column in row.columns() {
        let value = cell(row, column.ordinal(), column.type_info().name())?;
        match column.name().split_once('.') {
            None => {
                object.insert(camel(column.name()), value);
            }
            Some((parent, child)) => {
                let nested = object
                    .entry(camel(parent))
                    .or_insert_with(|| Value::Object(Map::new()));
                // `created_by` with `created_by.name`: the object takes the id's place.
                if !nested.is_object() {
                    *nested = Value::Object(Map::new());
                }
                if let Some(nested) = nested.as_object_mut() {
                    nested.insert(camel(child), value);
                }
            }
        }
    }
    for column in row.columns() {
        if let Some((parent, _)) = column.name().split_once('.') {
            let nested = &mut object[&camel(parent)];
            if nested
                .as_object()
                .is_some_and(|fields| fields.values().all(Value::is_null))
            {
                *nested = Value::Null;
            }
        }
    }
    Ok(Value::Object(object))
}

fn cell(row: &PgRow, index: usize, kind: &str) -> sqlx::Result<Value> {
    let raw = row.try_get_raw(index)?;
    if raw.is_null() {
        return Ok(Value::Null);
    }
    let encoded = |value: Result<Value, serde_json::Error>| {
        value.map_err(|error| sqlx::Error::Decode(error.into()))
    };
    Ok(match kind {
        "BOOL" => row.try_get::<bool, _>(index)?.into(),
        "INT2" => row.try_get::<i16, _>(index)?.into(),
        "INT4" => row.try_get::<i32, _>(index)?.into(),
        "INT8" => row.try_get::<i64, _>(index)?.into(),
        "FLOAT8" => encoded(serde_json::to_value(row.try_get::<Float, _>(index)?))?,
        "TIMESTAMPTZ" => row.try_get::<Timestamp, _>(index)?.iso().into(),
        "DATE" => row.try_get::<NaiveDate, _>(index)?.to_string().into(),
        "JSONB" | "JSON" => row.try_get::<Json, _>(index)?.0,
        "TEXT[]" => row.try_get::<Vec<String>, _>(index)?.into(),
        // Text, and the enum types, which Postgres sends as text.
        _ => raw.as_str().map_err(sqlx::Error::Decode)?.into(),
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn names_convert_both_ways() {
        for (js, sql) in [
            ("createdAt", "created_at"),
            ("id", "id"),
            ("openForAll", "open_for_all"),
        ] {
            assert_eq!(snake(js), sql);
            assert_eq!(camel(sql), js);
        }
    }

    #[test]
    fn only_plain_names_reach_the_sql_text() {
        assert_eq!(
            columns(&json!({ "userId": 1, "a; drop table users": 2 })),
            ["user_id"]
        );
    }
}
