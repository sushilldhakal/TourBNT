//! Turns what the tour editor sends into tour columns. Forms send everything as text, older pages use
//! other field names, and half-filled lists are normal, so most values are read leniently.

use serde_json::{Map, Value, json};

use crate::{
    http::{self, text},
    json::{self, is_truthy},
    promo::date,
    reply::ApiError,
    storage::{hex, random},
};

/// Cleans one entry of a list.
type ReadItem = fn(&Value) -> Value;

const ROLES: [&str; 5] = ["transport", "accommodation", "guide", "meals", "other"];

pub struct TourForm {
    pub columns: Map<String, Value>,
    /// `None` leaves the categories as they are.
    pub categories: Option<Vec<String>>,
}

/// The first value JavaScript would call true, else the last one.
fn either(values: &[&Value]) -> Value {
    let chosen = values.iter().find(|value| is_truthy(value));
    chosen
        .or(values.last())
        .map_or(Value::Null, |value| (*value).clone())
}

/// `String(value || '')`.
fn words(value: &Value) -> String {
    if is_truthy(value) {
        text(value)
    } else {
        String::new()
    }
}

fn or_words(value: &Value, other: &str) -> String {
    if is_truthy(value) {
        text(value)
    } else {
        other.to_owned()
    }
}

fn number_or(value: &Value, other: f64) -> f64 {
    if value.is_null() {
        return other;
    }
    http::number(value).unwrap_or(other)
}

fn number(value: &Value, other: f64) -> Value {
    json::number(number_or(value, other))
}

fn flag(value: &Value) -> bool {
    match value {
        Value::Bool(flag) => *flag,
        Value::String(text) => text.eq_ignore_ascii_case("true") || text == "1",
        Value::Number(number) => number.as_f64() == Some(1.0),
        other => is_truthy(other),
    }
}

/// Reads JSON text. Unreadable text and empty values are null.
fn parsed(value: &Value) -> Value {
    match value {
        Value::String(text) => serde_json::from_str(text).unwrap_or_default(),
        value if is_truthy(value) => value.clone(),
        _ => Value::Null,
    }
}

/// A JSON column's value. Forms send it as text; text that isn't JSON is kept as text.
fn stored(value: &Value) -> Value {
    let read = value
        .as_str()
        .and_then(|text| serde_json::from_str(text).ok());
    read.unwrap_or_else(|| value.clone())
}

fn items(value: &Value) -> &[Value] {
    value.as_array().map_or(&[], Vec::as_slice)
}

fn texts(value: &Value) -> Vec<String> {
    items(value).iter().map(text).collect()
}

fn list(value: &Value, read: impl Fn(&Value) -> Value) -> Value {
    items(&parsed(value)).iter().map(read).collect()
}

fn put(object: &mut Value, name: &str, value: Option<impl Into<Value>>) {
    if let Some(value) = value {
        object[name] = value.into();
    }
}

fn some_words(value: &Value) -> Option<String> {
    is_truthy(value).then(|| text(value))
}

fn new_id(kind: &str) -> String {
    format!("{kind}_{}", hex(&random::<8>()))
}

/// A time as text, null if it can't be read.
fn moment(value: &Value) -> Value {
    let time = match value {
        Value::Number(ms) => ms
            .as_i64()
            .and_then(chrono::DateTime::from_timestamp_millis),
        other => date(&text(other)),
    };
    time.map_or(Value::Null, |time| http::iso(&time).into())
}

fn range(value: &Value) -> Option<Value> {
    is_truthy(value).then(|| json!({ "from": moment(&value["from"]), "to": moment(&value["to"]) }))
}

fn category_id(category: &Value) -> String {
    match category {
        Value::String(id) => id.clone(),
        other => text(&either(&[
            &other["categoryId"],
            &other["id"],
            &other["value"],
        ])),
    }
}

fn categories(value: &Value) -> Vec<String> {
    let parsed = match value {
        Value::String(_) => parsed(value),
        other => other.clone(),
    };
    match &parsed {
        Value::Array(list) => list.iter().map(category_id).collect(),
        Value::Object(_) if !value.is_string() => vec![category_id(&parsed)],
        _ => Vec::new(),
    }
}

fn pricing_option(option: &Value) -> Value {
    let discount = &option["discount"];
    let of = |name: &str| either(&[&discount[name], &option[name]]);
    let kind = or_words(&option["category"], "adult");
    let known = ["adult", "child", "senior", "student", "custom"].contains(&kind.as_str());
    let pax = &option["paxRange"];
    let mut shown = json!({
        "id": some_words(&option["id"]).unwrap_or_else(|| new_id("pricing")),
        "name": words(&either(&[&option["name"], &option["optionName"]])),
        "category": if known { &kind } else { "custom" },
        "price": number(&either(&[&option["price"], &option["optionPrice"]]), 0.0),
        "discount": {
            "discountEnabled": flag(&of("discountEnabled")),
            "discountPrice": number(&of("discountPrice"), 0.0),
            "percentageOrPrice": flag(&of("percentageOrPrice")),
            "discountPercentage": number(&of("discountPercentage"), 0.0),
        },
        "paxRange": {
            "minPax": number(&either(&[&pax["minPax"], &pax["from"], &option["minPax"]]), 1.0),
            "maxPax": number(&either(&[&pax["maxPax"], &pax["to"], &option["maxPax"]]), 10.0),
        },
    });
    let custom = match option.get("customCategory") {
        Some(name) => Some(text(name)),
        None => (!known).then_some(kind),
    };
    put(&mut shown, "customCategory", custom);
    let dates = of("discountDateRange");
    if is_truthy(&dates) {
        let mut range = json!({});
        for (name, older) in [("from", "startDate"), ("to", "endDate")] {
            let time = moment(&either(&[&dates[name], &dates[older]]));
            put(&mut range, name, Some(time).filter(|time| !time.is_null()));
        }
        shown["discount"]["discountDateRange"] = range;
    }
    shown
}

/// What a traveller may choose to pay. Paying in full is on when nothing else is.
fn payment_options(value: &Value) -> Value {
    let options = parsed(value);
    let [full, deposit, arrival] = [
        "fullPaymentEnabled",
        "depositEnabled",
        "payOnArrivalEnabled",
    ]
    .map(|name| flag(&options[name]));
    let percentage = number_or(&options["depositPercentage"], 20.0).clamp(1.0, 99.0);
    json!({ "fullPaymentEnabled": full || !(deposit || arrival), "depositEnabled": deposit,
        "depositPercentage": json::number(percentage), "payOnArrivalEnabled": arrival })
}

fn itinerary_partner(partner: &Value) -> Option<Value> {
    let role = partner["role"]
        .as_str()
        .filter(|role| ROLES.contains(role))?;
    let wants_open = partner["openForAll"] == true || partner["openForAll"] == "true";
    if !is_truthy(&partner["name"]) && !wants_open {
        return None;
    }
    let business = some_words(&partner["businessPartnerId"]);
    let open = wants_open && business.is_none();
    let mut shown = json!({ "role": role });
    if open {
        let anyone = match role {
            "transport" => "Open for any transport provider",
            "accommodation" => "Open for any hotel or guesthouse",
            "guide" => "Open for any guide",
            "meals" => "Open for any restaurant",
            _ => "Open for any partner",
        };
        shown["name"] = anyone.into();
        shown["openForAll"] = true.into();
    } else {
        put(&mut shown, "businessPartnerId", business);
        shown["name"] = text(&partner["name"]).into();
        put(&mut shown, "unitTypeId", some_words(&partner["unitTypeId"]));
    }
    for name in ["notes", "time", "endTime", "unitType"] {
        put(&mut shown, name, some_words(&partner[name]));
    }
    let units = &partner["unitsRequested"];
    let units = (!units.is_null() && *units != "")
        .then(|| http::number(units))
        .flatten();
    put(&mut shown, "unitsRequested", units.map(json::number));
    Some(shown)
}

fn itinerary_day(day: &Value) -> Value {
    let mut partners: Vec<Value> = items(&day["partners"])
        .iter()
        .filter_map(itinerary_partner)
        .collect();
    if partners.is_empty() {
        let older = [
            ("accommodation", "accommodation"),
            ("meals", "meals"),
            ("activities", "other"),
        ];
        partners = older
            .into_iter()
            .filter_map(|(field, role)| {
                Some(json!({ "role": role, "name": some_words(&day[field])? }))
            })
            .collect();
    }
    let mut shown = json!({
        "id": some_words(&day["id"]).unwrap_or_else(|| new_id("day")),
        "day": words(&day["day"]), "title": words(&day["title"]),
        "description": words(&day["description"]), "destination": words(&day["destination"]),
        "partners": partners,
    });
    let place = day["destinationId"].as_str().filter(|id| !id.is_empty());
    put(&mut shown, "destinationId", place);
    put(
        &mut shown,
        "date",
        is_truthy(&day["date"]).then(|| moment(&day["date"])),
    );
    shown
}

fn fact(fact: &Value) -> Value {
    let kind = &fact["field_type"];
    let mut value = fact["value"].clone();
    if let Some(text) = value.as_str().filter(|text| text.starts_with(['[', '{'])) {
        value = serde_json::from_str(text).unwrap_or(value);
    }
    if kind == "Multi Select" && !value.is_array() {
        value = if is_truthy(&value) {
            json!([value])
        } else {
            json!([])
        };
    } else if kind == "Plain Text" && value.is_array() {
        value = value.get(0).cloned().unwrap_or_else(|| "".into());
    }
    if !is_truthy(&value) || value.as_array().is_some_and(Vec::is_empty) {
        value = if kind == "Plain Text" {
            json!("")
        } else {
            json!([])
        };
    }
    let mut shown = json!({ "title": words(&fact["title"]), "field_type": or_words(kind, "Plain Text"), "value": value, "icon": words(&fact["icon"]) });
    let id = either(&[&fact["factId"], &fact["_id"]]);
    put(&mut shown, "factId", Some(id).filter(|id| !id.is_null()));
    shown
}

fn faq(faq: &Value) -> Value {
    let mut shown = json!({ "question": words(&faq["question"]), "answer": words(&faq["answer"]) });
    let id = either(&[&faq["faqId"], &faq["_id"]]);
    put(&mut shown, "faqId", Some(id).filter(|id| !id.is_null()));
    shown
}

fn picture(item: &Value) -> Value {
    let mut shown = json!({ "image": words(&either(&[&item["image"], &item["url"]])) });
    put(&mut shown, "caption", some_words(&item["caption"]));
    shown
}

fn location(value: &Value) -> Option<Value> {
    let place = parsed(value);
    if !is_truthy(&place) {
        return None;
    }
    let mut shown = json!({ "lat": number(&place["lat"], 0.0), "lng": number(&place["lng"], 0.0) });
    for name in ["street", "city", "state", "country", "map", "zip"] {
        shown[name] = words(&place[name]).into();
    }
    Some(shown)
}

fn departure(departure: &Value) -> Value {
    let categories = texts(&departure["pricingCategory"]);
    let chosen = &departure["selectedPricingOptions"];
    let mut shown = json!({
        "id": some_words(&departure["id"]).unwrap_or_else(|| new_id("departure")),
        "label": or_words(&departure["label"], "Departure"),
        "isRecurring": flag(&departure["isRecurring"]),
        "recurrenceInterval": number(&departure["recurrenceInterval"], 1.0),
        "selectedPricingOptions": if chosen.is_array() { texts(chosen) } else { categories.clone() },
        "pricingCategory": categories,
    });
    put(&mut shown, "dateRange", range(&departure["dateRange"]));
    let capacity = &departure["capacity"];
    put(
        &mut shown,
        "capacity",
        (!capacity.is_null()).then(|| number(capacity, 0.0)),
    );
    let weekly = is_truthy(&departure["isRecurring"]).then(|| "weekly".to_owned());
    let pattern = some_words(&departure["recurrencePattern"]).or(weekly);
    put(&mut shown, "recurrencePattern", pattern);
    let end = &departure["recurrenceEndDate"];
    put(
        &mut shown,
        "recurrenceEndDate",
        is_truthy(end).then(|| moment(end)),
    );
    shown
}

fn tour_dates(value: &Value) -> Option<Value> {
    let dates = parsed(value);
    if !is_truthy(&dates) {
        return None;
    }
    let departures: Vec<Value> = items(&dates["departures"]).iter().map(departure).collect();
    let categories = if dates["scheduleType"] == "multiple" && !departures.is_empty() {
        let mut all: Vec<String> = Vec::new();
        for option in departures
            .iter()
            .flat_map(|departure| texts(&departure["selectedPricingOptions"]))
        {
            if !all.contains(&option) {
                all.push(option);
            }
        }
        all
    } else if dates["pricingCategory"].is_array() {
        texts(&dates["pricingCategory"])
    } else {
        some_words(&dates["pricingCategory"]).into_iter().collect()
    };
    let mut shown = json!({
        "scheduleType": or_words(&dates["scheduleType"], "flexible"),
        "days": number(&dates["days"], 0.0), "nights": number(&dates["nights"], 0.0),
        "departures": departures, "isRecurring": flag(&dates["isRecurring"]),
        "recurrencePattern": or_words(&dates["recurrencePattern"], "weekly"),
        "recurrenceInterval": number(&dates["recurrenceInterval"], 1.0), "pricingCategory": categories,
    });
    put(&mut shown, "defaultDateRange", range(&dates["dateRange"]));
    let end = &dates["recurrenceEndDate"];
    put(
        &mut shown,
        "recurrenceEndDate",
        is_truthy(end).then(|| moment(end)),
    );
    Some(shown)
}

/// A discount's dates, left out unless both are real and in order.
fn discount_range(value: &Value) -> Option<Value> {
    let value = parsed(value);
    let (from, to) = (date(&text(&value["from"]))?, date(&text(&value["to"]))?);
    (from <= to).then(|| json!({ "from": http::iso(&from), "to": http::iso(&to) }))
}

/// Reads a whole tour, or with `partial` (an edit) only the fields that were sent.
pub fn read(body: &Value, partial: bool) -> Result<TourForm, ApiError> {
    let sent = |name: &str| body.get(name);
    let needed = |name: &str| !partial || sent(name).is_some();
    let mut columns = Map::new();
    let mut set = |name: &str, value: Value| columns.insert(name.to_owned(), value);
    let pricing = parsed(&body["pricing"]);

    for name in [
        "title",
        "code",
        "excerpt",
        "description",
        "coverImage",
        "file",
        "tourStatus",
        "outline",
    ] {
        if let Some(value) = sent(name) {
            set(name, value.clone());
        }
    }
    for name in ["price", "minSize", "maxSize"] {
        if needed(name) {
            set(name, number(&body[name], 0.0));
        }
    }
    for name in ["enquiry", "isSpecialOffer"] {
        if needed(name) {
            set(name, flag(&body[name]).into());
        }
    }
    let per_person = pricing["pricePerPerson"] != false;
    if needed("pricing") {
        set("pricePerPerson", per_person.into());
        if !per_person {
            set("groupSize", number(&body["groupSize"], 1.0));
        }
    }
    if let Some(enabled) = sent("pricingOptionsEnabled").or(pricing.get("pricingOptionsEnabled")) {
        set("pricingOptionsEnabled", enabled.clone());
    }
    let payment = sent("paymentOptions").or(pricing.get("paymentOptions"));
    if !partial || payment.is_some() {
        set(
            "paymentOptions",
            payment_options(payment.unwrap_or(&Value::Null)),
        );
    }
    let older = ["discountEnabled", "discountPrice", "discountDateRange"];
    if !partial
        || pricing.get("discount").is_some()
        || older.iter().any(|name| sent(name).is_some())
    {
        let nested = &pricing["discount"];
        let of = |name: &str| nested.get(name).unwrap_or(&body[name]);
        let mut discount = json!({
            "discountEnabled": flag(of("discountEnabled")), "discountPrice": number(of("discountPrice"), 0.0),
            "discountPercentage": number(&nested["discountPercentage"], 0.0), "percentageOrPrice": flag(&nested["percentageOrPrice"]),
        });
        let dates = either(&[&nested["dateRange"], &body["discountDateRange"]]);
        put(&mut discount, "discountDateRange", discount_range(&dates));
        for name in ["discountCode", "description"] {
            if is_truthy(&nested[name]) {
                discount[name] = text(&nested[name]).into();
            }
        }
        set("discount", discount);
    }
    let options = either(&[&body["pricingOptions"], &pricing["pricingOptions"]]);
    if is_truthy(&options) {
        set("pricingOptions", list(&options, pricing_option));
    }
    let lock = either(&[&pricing["priceLockDate"], &body["priceLockDate"]]);
    if is_truthy(&lock) {
        let time = moment(&lock);
        if time.is_null() {
            return Err(ApiError::bad("priceLockDate is not a valid date"));
        }
        set("priceLockDate", time);
    } else if pricing.get("priceLockDate") == Some(&Value::Null) {
        // An explicit null takes the date away.
        set("priceLockDate", Value::Null);
    }
    if is_truthy(&body["dates"])
        && let Some(dates) = tour_dates(&body["dates"])
    {
        set("tourDates", dates);
    }
    let lists: [(&str, ReadItem); 4] = [
        ("itinerary", itinerary_day),
        ("facts", fact),
        ("faqs", faq),
        ("gallery", picture),
    ];
    for (name, read) in lists {
        if is_truthy(&body[name]) {
            set(name, list(&body[name], read));
        }
    }
    for name in ["include", "exclude"] {
        if is_truthy(&body[name]) {
            set(name, stored(&body[name]));
        }
    }
    if let Some(place) = location(&body["location"]) {
        set("location", place);
    }
    if let Some(place) = sent("destination") {
        set("destinationId", http::or_null(place));
    }
    // Sent under their own names, these are taken as they are.
    for name in [
        "destinationId",
        "saleEnabled",
        "salePrice",
        "pricePerPerson",
    ] {
        if let Some(value) = sent(name) {
            set(name, value.clone());
        }
    }
    for name in ["fixedDepartures", "pricingGroups", "discount"] {
        if let Some(value) = sent(name) {
            set(name, stored(value));
        }
    }
    Ok(TourForm {
        columns,
        categories: is_truthy(&body["category"]).then(|| categories(&body["category"])),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_edit_only_touches_what_was_sent() {
        let form = read(&json!({ "title": "New", "price": "12.50" }), true).unwrap();
        assert_eq!(
            Value::Object(form.columns),
            json!({ "title": "New", "price": 12.5 })
        );
        assert!(form.categories.is_none());
        let whole = read(&json!({}), false).unwrap().columns;
        assert_eq!(whole["paymentOptions"]["fullPaymentEnabled"], true);
        assert_eq!(whole["maxSize"], 0);
    }

    #[test]
    fn categories_come_in_many_shapes() {
        assert_eq!(categories(&json!("[\"a\",{\"id\":\"b\"}]")), ["a", "b"]);
        assert_eq!(categories(&json!([{ "categoryId": "c" }, "d"])), ["c", "d"]);
        assert_eq!(categories(&json!({ "value": "e" })), ["e"]);
        assert!(categories(&json!("nonsense")).is_empty());
    }

    #[test]
    fn an_open_slot_has_no_business() {
        let open = itinerary_partner(
            &json!({ "role": "guide", "openForAll": "true", "unitsRequested": "2" }),
        )
        .unwrap();
        assert_eq!(
            open,
            json!({ "role": "guide", "name": "Open for any guide", "openForAll": true, "unitsRequested": 2 })
        );
        let named = itinerary_partner(&json!({ "role": "guide", "openForAll": true, "businessPartnerId": "b", "name": "Pema" })).unwrap();
        assert_eq!(
            named,
            json!({ "role": "guide", "businessPartnerId": "b", "name": "Pema" })
        );
        assert!(itinerary_partner(&json!({ "role": "pilot", "name": "x" })).is_none());
    }

    #[test]
    fn a_discount_needs_dates_in_order() {
        assert!(
            discount_range(&json!("{\"from\":\"2027-01-02\",\"to\":\"2027-01-01\"}")).is_none()
        );
        assert_eq!(
            discount_range(&json!({ "from": "2027-01-01", "to": "2027-01-01" })).unwrap()["to"],
            "2027-01-01T00:00:00.000Z"
        );
    }
}
