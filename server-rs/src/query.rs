//! Query strings, read with the same rules as the Node API's `parseInt` / `parseFloat` calls.

use std::collections::HashMap;

/// `?key=value` pairs. Empty values count as missing, as they do in the Node handlers.
#[derive(Debug, Default)]
pub struct Query(HashMap<String, String>);

impl Query {
    /// `None` for lists and objects (`?a=1&a=2`, `?a[b]=1`): Express turns those into other types, so
    /// such a request is left to Node.
    pub fn parse(raw: Option<&str>) -> Option<Self> {
        let mut pairs = HashMap::new();
        for (key, value) in form_urlencoded::parse(raw.unwrap_or_default().as_bytes()) {
            if key.contains('[') || pairs.insert(key.into_owned(), value.into_owned()).is_some() {
                return None;
            }
        }
        Some(Self(pairs))
    }

    /// The value even if it is empty.
    pub fn raw(&self, key: &str) -> Option<&str> {
        self.0.get(key).map(String::as_str)
    }

    pub fn text(&self, key: &str) -> Option<&str> {
        self.raw(key).filter(|value| !value.is_empty())
    }

    pub fn integer(&self, key: &str) -> Option<i64> {
        self.text(key).and_then(leading_integer)
    }

    /// `parseFloat`: NaN when the value doesn't start with a number.
    pub fn float(&self, key: &str) -> Option<f64> {
        self.text(key).map(leading_float)
    }
}

/// `parseInt(value, 10)`, limited to the i64 range.
fn leading_integer(value: &str) -> Option<i64> {
    let value = value.trim_start();
    let (sign, digits) = match value.strip_prefix('-') {
        Some(rest) => (-1, rest),
        None => (1, value.strip_prefix('+').unwrap_or(value)),
    };
    let end = digits
        .find(|c: char| !c.is_ascii_digit())
        .unwrap_or(digits.len());
    if end == 0 {
        return None;
    }
    Some(
        digits[..end]
            .parse::<i64>()
            .map_or(sign * i64::MAX, |number| sign * number),
    )
}

fn leading_float(value: &str) -> f64 {
    let value = value.trim_start();
    let numeric = value
        .find(|c: char| !matches!(c, '0'..='9' | '+' | '-' | '.' | 'e' | 'E'))
        .unwrap_or(value.len());
    // Drop characters from the end until the rest is a number: "12.5.1" reads as 12.5.
    (1..=numeric)
        .rev()
        .find_map(|end| value[..end].parse().ok())
        .unwrap_or(f64::NAN)
}

/// `Number(value)`: the whole text must be a number.
pub fn strict_number(value: &str) -> Option<f64> {
    let value = value.trim();
    if value.is_empty() {
        return Some(0.0);
    }
    value
        .bytes()
        .all(|byte| matches!(byte, b'0'..=b'9' | b'+' | b'-' | b'.' | b'e' | b'E'))
        .then(|| value.parse().ok())
        .flatten()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn integers_read_like_parse_int() {
        for (input, expected) in [
            ("5", Some(5)),
            (" 7abc", Some(7)),
            ("-3", Some(-3)),
            ("abc", None),
            ("", None),
            ("-", None),
        ] {
            assert_eq!(leading_integer(input), expected, "input {input:?}");
        }
        assert_eq!(leading_integer("99999999999999999999"), Some(i64::MAX));
    }

    #[test]
    fn floats_read_like_parse_float() {
        for (input, expected) in [
            ("12.5.1", 12.5),
            ("100usd", 100.0),
            ("1e3", 1000.0),
            (".5", 0.5),
            ("2e", 2.0),
        ] {
            assert_eq!(leading_float(input), expected, "input {input:?}");
        }
        assert!(leading_float("abc").is_nan());
        assert!(leading_float("inf").is_nan());
        assert!(leading_float("é1").is_nan());
    }

    #[test]
    fn lists_and_objects_are_not_parsed() {
        assert!(Query::parse(Some("a=1&a=2")).is_none());
        assert!(Query::parse(Some("a%5Bb%5D=1")).is_none());
        assert_eq!(
            Query::parse(Some("q=a+b%20c")).unwrap().text("q"),
            Some("a b c")
        );
    }
}
