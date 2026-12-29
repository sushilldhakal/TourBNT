//! What a booking costs. The price always comes from the tour, never from the visitor.

use chrono::Utc;
use serde_json::{Value, json};

use crate::{
    http,
    json::{is_truthy, number, str},
    promo,
    reply::ApiError,
};

const CHILD_SHARE: f64 = 0.7;
const USUAL_DEPOSIT: f64 = 20.0;
const MOST_PEOPLE: f64 = 100.0;
const PAYMENT_TYPES: [&str; 3] = ["full_payment", "deposit_percentage", "pay_on_arrival"];

/// Rounded to cents the way JavaScript does it.
pub fn cents(amount: f64) -> f64 {
    (amount * 100.0 + 0.5).floor() / 100.0
}

#[derive(Clone, Copy, Debug)]
pub struct People {
    pub adults: f64,
    pub children: f64,
    pub infants: f64,
}

impl People {
    pub fn read(sent: &Value) -> Result<Self, ApiError> {
        if !sent.is_object() && !sent.is_array() {
            return Err(ApiError::bad("Participants are required"));
        }
        let count = |name: &str| {
            let count = match &sent[name] {
                Value::Null => Some(0.0),
                value @ (Value::Number(_) | Value::String(_)) => http::number(value),
                _ => None,
            };
            count
                .filter(|count| count.fract() == 0.0 && (0.0..=MOST_PEOPLE).contains(count))
                .ok_or_else(|| {
                    ApiError::bad(format!(
                        "Number of {name} must be a whole number between 0 and {MOST_PEOPLE}"
                    ))
                })
        };
        let people = Self {
            adults: count("adults")?,
            children: count("children")?,
            infants: count("infants")?,
        };
        if people.seats() < 1.0 {
            return Err(ApiError::bad("A booking needs at least one adult or child"));
        }
        Ok(people)
    }

    /// Infants travel on a lap.
    pub fn seats(self) -> f64 {
        self.adults + self.children
    }

    pub fn json(self) -> Value {
        json!({ "adults": number(self.adults), "children": number(self.children), "infants": number(self.infants) })
    }
}

pub fn payment_type(sent: &Value) -> Result<&str, ApiError> {
    match sent {
        Value::Null => Ok(PAYMENT_TYPES[0]),
        Value::String(kind) if kind.is_empty() => Ok(PAYMENT_TYPES[0]),
        Value::String(kind) if PAYMENT_TYPES.contains(&kind.as_str()) => Ok(kind),
        _ => Err(ApiError::bad(format!(
            "Payment type must be one of: {}",
            PAYMENT_TYPES.join(", ")
        ))),
    }
}

/// How a booking is to be paid, and for what.
#[derive(Clone, Copy)]
pub struct Order<'a> {
    pub tour: &'a Value,
    pub people: People,
    pub payment: &'a str,
    /// The price option chosen, empty for the usual one.
    pub option: &'a str,
}

/// The price in the shape bookings store it.
pub struct Price {
    base: f64,
    adults: f64,
    children: f64,
    pub total: f64,
    due: Due,
    promo: Option<(String, f64)>,
}

struct Due {
    now: f64,
    later: f64,
    deposit: Option<f64>,
}

impl Price {
    pub fn json(&self) -> Value {
        let mut price = json!({
            "basePrice": number(self.base), "adultPrice": number(self.adults), "childPrice": number(self.children), "infantPrice": 0,
            "totalPrice": number(self.total), "currency": "USD", "amountDueNow": number(self.due.now), "amountDueLater": number(self.due.later),
        });
        if let Some(deposit) = self.due.deposit {
            price["depositPercentage"] = number(deposit);
        }
        if let Some((code, amount)) = &self.promo {
            price["promo"] = json!({ "code": code, "amount": number(*amount) });
        }
        price
    }
}

impl Order<'_> {
    pub fn price(&self) -> Result<Price, ApiError> {
        let tour = self.tour;
        let on_sale = tour["saleEnabled"] == true && !tour["salePrice"].is_null();
        let usual = amount(&tour[if on_sale { "salePrice" } else { "price" }]);
        // A sale price already is the discount.
        let reduced = |price| {
            if on_sale {
                price
            } else {
                discounted(price, &tour["discount"])
            }
        };
        let people = self.people;
        let (base, adults, children) = if tour["pricePerPerson"] == false {
            let group = reduced(usual);
            (group, group, 0.0)
        } else if let Some(options) = tour["pricingOptions"]
            .as_array()
            .filter(|options| !options.is_empty() && tour["pricingOptionsEnabled"] == true)
        {
            let adult = options.iter().find(|option| {
                if self.option.is_empty() {
                    option["category"] == "adult"
                } else {
                    option["id"] == self.option && option["category"] != "child"
                }
            });
            let adult = adult.ok_or_else(|| {
                ApiError::bad("This tour has pricing options enabled but no matching adult pricing option was found")
            })?;
            let child = options.iter().find(|option| option["category"] == "child");
            let child = child.unwrap_or(adult);
            let cost = |option: &Value, count| {
                discounted(amount(&option["price"]), &option["discount"]) * count
            };
            (
                amount(&adult["price"]),
                cost(adult, people.adults),
                cost(child, people.children),
            )
        } else {
            // Children pay their share of what an adult pays.
            let one = reduced(usual);
            (
                usual,
                one * people.adults,
                one * CHILD_SHARE * people.children,
            )
        };
        let (adults, children) = (cents(adults), cents(children));
        let total = cents(adults + children);
        Ok(Price {
            base,
            adults,
            children,
            total,
            due: self.due(total)?,
            promo: None,
        })
    }

    /// Takes a promo code's amount off a price.
    pub fn with_promo(&self, price: Price, code: &str, amount: f64) -> Result<Price, ApiError> {
        let amount = cents(amount.min(price.total));
        let total = cents(price.total - amount).max(0.0);
        let ratio = if price.total > 0.0 {
            total / price.total
        } else {
            1.0
        };
        let adults = cents(price.adults * ratio);
        Ok(Price {
            adults,
            children: cents(total - adults),
            total,
            due: self.due(total)?,
            promo: Some((code.to_owned(), amount)),
            ..price
        })
    }

    fn due(&self, total: f64) -> Result<Due, ApiError> {
        let options = &self.tour["paymentOptions"];
        let offered = |name: &str, usual: bool| {
            if options.is_null() {
                usual
            } else {
                is_truthy(&options[name])
            }
        };
        let offered = match self.payment {
            "deposit_percentage" => offered("depositEnabled", false),
            "pay_on_arrival" => offered("payOnArrivalEnabled", false),
            _ => offered("fullPaymentEnabled", true),
        };
        if !offered {
            let kind = self.payment.replacen('_', " ", 1);
            return Err(ApiError::bad(format!(
                "This tour does not offer \"{kind}\" as a payment option"
            )));
        }
        Ok(match self.payment {
            "deposit_percentage" => {
                let deposit = options["depositPercentage"]
                    .as_f64()
                    .unwrap_or(USUAL_DEPOSIT);
                let now = cents(total * (deposit / 100.0));
                Due {
                    now,
                    later: cents(total - now),
                    deposit: Some(deposit),
                }
            }
            "pay_on_arrival" => Due {
                now: 0.0,
                later: total,
                deposit: None,
            },
            _ => Due {
                now: total,
                later: 0.0,
                deposit: None,
            },
        })
    }
}

fn amount(value: &Value) -> f64 {
    http::number(value).unwrap_or(0.0).max(0.0)
}

/// One person's price (or the group's) after its discount: "$40 off" comes off each person.
fn discounted(price: f64, discount: &Value) -> f64 {
    let now = Utc::now();
    let day = |name: &str| promo::date(str(&discount["discountDateRange"][name]));
    if !is_truthy(&discount["discountEnabled"])
        || day("from").is_some_and(|from| now < from)
        // `to` is the start of the last day, and that day still counts.
        || day("to").is_some_and(|to| now >= to + chrono::Duration::days(1))
    {
        return price;
    }
    let reduced = if is_truthy(&discount["percentageOrPrice"]) {
        price * (1.0 - amount(&discount["discountPercentage"]) / 100.0)
    } else {
        price - amount(&discount["discountPrice"])
    };
    reduced.max(0.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn order<'a>(tour: &'a Value, payment: &'a str) -> Order<'a> {
        let people = People::read(&json!({ "adults": 2, "children": "1" })).unwrap();
        Order {
            tour,
            people,
            payment,
            option: "",
        }
    }

    #[test]
    fn children_discounts_deposits_and_promos_add_up() {
        let tour = json!({
            "price": 100, "discount": { "discountEnabled": true, "percentageOrPrice": true, "discountPercentage": 10 },
            "paymentOptions": { "depositEnabled": true, "depositPercentage": 25 },
        });
        let order = order(&tour, "deposit_percentage");
        let price = order.price().unwrap();
        assert!((price.total - 243.0).abs() < 1e-9);
        let price = order.with_promo(price, "TEN", 43.0).unwrap().json();
        assert_eq!(price["totalPrice"], 200);
        assert_eq!(
            (&price["amountDueNow"], &price["amountDueLater"]),
            (&json!(50), &json!(150))
        );
        assert_eq!(price["promo"], json!({ "code": "TEN", "amount": 43 }));
    }

    #[test]
    fn a_fixed_discount_comes_off_each_person_and_runs_through_its_last_day() {
        let tour = |hours_ago| {
            let to = Utc::now() - chrono::Duration::hours(hours_ago);
            json!({ "price": 300, "discount": { "discountEnabled": true, "discountPrice": 40, "discountDateRange": { "to": to.to_rfc3339() } } })
        };
        // Two adults and a child, who pays 70%.
        let total = |tour: &Value| {
            order(tour, "full_payment").price().unwrap().json()["totalPrice"].clone()
        };
        assert_eq!(total(&tour(12)), 702);
        assert_eq!(total(&tour(25)), 810);
        let mut options = tour(12);
        options["pricingOptionsEnabled"] = json!(true);
        options["pricingOptions"] = json!([{ "id": "a", "category": "adult", "price": 300, "discount": options["discount"] }]);
        assert_eq!(total(&options), 780);
    }

    #[test]
    fn prices_are_whole_cents_and_never_negative() {
        let tour = json!({ "price": 33.33, "discount": { "discountEnabled": true, "percentageOrPrice": true, "discountPercentage": 7 } });
        let order = order(&tour, "full_payment");
        let price = order.price().unwrap();
        let shown = price.json();
        assert_eq!(shown["adultPrice"], 61.99);
        assert_eq!(shown["childPrice"], 21.7);
        assert_eq!(shown["totalPrice"], 83.69);
        let shown = order.with_promo(price, "P", 10.004).unwrap().json();
        assert_eq!(shown["totalPrice"], 73.69);
        assert_eq!(shown["amountDueNow"], 73.69);
        assert_eq!(shown["promo"]["amount"], 10);

        let free = json!({ "price": -50 });
        let price = super::tests::order(&free, "full_payment").price().unwrap();
        assert_eq!(price.json()["totalPrice"], 0);
    }

    #[test]
    fn a_group_price_ignores_the_head_count_and_a_sale_replaces_the_discount() {
        let tour = json!({
            "price": 500, "pricePerPerson": false, "saleEnabled": true, "salePrice": 400,
            "discount": { "discountEnabled": true, "discountPrice": 100 },
        });
        assert_eq!(
            order(&tour, "full_payment").price().unwrap().json()["totalPrice"],
            400
        );
        assert!(order(&tour, "pay_on_arrival").price().is_err());
    }

    #[test]
    fn odd_head_counts_are_refused() {
        for people in [
            json!({}),
            json!({ "infants": 1 }),
            json!({ "adults": 1.5 }),
            json!({ "adults": -1 }),
            json!("2"),
        ] {
            assert!(People::read(&people).is_err(), "{people}");
        }
    }
}
