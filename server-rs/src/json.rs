//! Database values written to JSON exactly as JavaScript writes them.

use chrono::{DateTime, SecondsFormat, Utc};
use serde::{Serialize, Serializer};
use serde_json::{Number, Value};
use sqlx::{Decode, Postgres, Type, error::BoxDynError, postgres::PgValueRef};

/// A float column. JavaScript writes 150.0 as `150`.
#[derive(Clone, Copy, Debug, Type)]
#[sqlx(transparent)]
pub struct Float(f64);

impl Serialize for Float {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        match whole(self.0) {
            Some(whole) => serializer.serialize_i64(whole),
            None => serializer.serialize_f64(self.0),
        }
    }
}

/// A timestamp column, as `Date.toISOString()` writes it.
#[derive(Clone, Copy, Debug, Type)]
#[sqlx(transparent)]
pub struct Timestamp(DateTime<Utc>);

impl Timestamp {
    pub fn iso(self) -> String {
        self.0.to_rfc3339_opts(SecondsFormat::Millis, true)
    }
}

impl Serialize for Timestamp {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.iso())
    }
}

/// A JSONB column. Postgres keeps `1.0` as typed; JavaScript would send `1`.
#[derive(Clone, Debug, Serialize)]
#[serde(transparent)]
pub struct Json(pub Value);

impl Type<Postgres> for Json {
    fn type_info() -> sqlx::postgres::PgTypeInfo {
        <Value as Type<Postgres>>::type_info()
    }
    fn compatible(ty: &sqlx::postgres::PgTypeInfo) -> bool {
        <Value as Type<Postgres>>::compatible(ty)
    }
}

impl<'r> Decode<'r, Postgres> for Json {
    fn decode(value: PgValueRef<'r>) -> Result<Self, BoxDynError> {
        let mut value = <Value as Decode<Postgres>>::decode(value)?;
        shorten_numbers(&mut value);
        Ok(Self(value))
    }
}

fn shorten_numbers(value: &mut Value) {
    match value {
        Value::Number(number) if number.is_f64() => {
            if let Some(whole) = number.as_f64().and_then(whole) {
                *number = Number::from(whole);
            }
        }
        Value::Array(items) => items.iter_mut().for_each(shorten_numbers),
        Value::Object(fields) => fields.values_mut().for_each(shorten_numbers),
        _ => {}
    }
}

fn whole(number: f64) -> Option<i64> {
    /// Past 2^53 a float no longer holds every whole number.
    const LIMIT: f64 = 9_007_199_254_740_992.0;
    #[expect(
        clippy::cast_possible_truncation,
        reason = "checked to be whole and in range"
    )]
    (number.fract() == 0.0 && number.abs() <= LIMIT).then_some(number as i64)
}

/// A number without a needless `.0`, which Postgres refuses for whole-number columns.
pub fn number(value: f64) -> Value {
    whole(value).map_or_else(|| value.into(), Value::from)
}

/// The text inside, or an empty one for anything else.
pub fn str(value: &Value) -> &str {
    value.as_str().unwrap_or_default()
}

/// Whether JavaScript treats the value as true in an `if`.
pub fn is_truthy(value: &Value) -> bool {
    match value {
        Value::Null => false,
        Value::Bool(flag) => *flag,
        Value::Number(number) => number.as_f64() != Some(0.0),
        Value::String(text) => !text.is_empty(),
        Value::Array(_) | Value::Object(_) => true,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn whole_floats_lose_their_decimal_point() {
        assert_eq!(
            serde_json::to_string(&[Float(150.0), Float(99.5), Float(-0.0)]).unwrap(),
            "[150,99.5,0]"
        );
        let mut value = json!({ "price": 1.0, "nested": [2.0, 2.5, "3.0"] });
        shorten_numbers(&mut value);
        assert_eq!(value.to_string(), r#"{"price":1,"nested":[2,2.5,"3.0"]}"#);
    }
}
