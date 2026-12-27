//! Where a tour goes each day (`/tours/{id}/route-map`). Places come from the destinations table, and
//! those it doesn't know from OpenStreetMap, whose rules allow one search per second.

use std::{
    collections::HashMap,
    f64::consts::PI,
    time::{Duration, Instant},
};

use axum::http::StatusCode;
use serde_json::{Value, json};
use tokio::sync::Mutex;

use crate::{
    app::App,
    db,
    http::{Reply, Req, failed, ok, text},
    json::{is_truthy, str},
    query::strict_number,
    reply::ApiError,
};

/// Searches one request may wait for; the page asks again while some are left.
const MOST_SEARCHES: u32 = 3;
const GAP: Duration = Duration::from_millis(1100);
/// A partner this far from the day's town is drawn in the town instead.
const NEAR_KM: f64 = 25.0;
/// A found place this far from the tour's destination is a different place with the same name.
const FAR_KM: f64 = 250.0;
const YEAR_SECONDS: u64 = 365 * 24 * 3600;

/// When the last search was sent. Holding it also keeps searches one after another.
static LAST_SEARCH: Mutex<Option<Instant>> = Mutex::const_new(None);

#[derive(Clone, Copy, Debug, PartialEq)]
struct Point {
    lat: f64,
    lng: f64,
}

impl Point {
    fn read(value: &Value, lat: &str, lng: &str) -> Option<Self> {
        Some(Self {
            lat: value[lat].as_f64()?,
            lng: value[lng].as_f64()?,
        })
    }

    fn km_to(self, other: Self) -> f64 {
        let (lat, lng) = (
            (other.lat - self.lat).to_radians(),
            (other.lng - self.lng).to_radians(),
        );
        let h = (lat / 2.0).sin().powi(2)
            + self.lat.to_radians().cos()
                * other.lat.to_radians().cos()
                * (lng / 2.0).sin().powi(2);
        12742.0 * h.sqrt().asin()
    }
}

/// What a search found. `Unknown` means it is worth asking again later.
#[derive(Clone, Copy)]
enum Found {
    At(Point),
    Nowhere,
    Unknown,
}

/// Looks places up for one tour.
struct Places<'a> {
    app: &'a App,
    /// Destinations that have coordinates.
    known: Vec<Value>,
    country: String,
    anchor: Option<Point>,
    seen: HashMap<String, Found>,
    searches: u32,
    pending: u32,
}

impl Places<'_> {
    fn by_id(&self, id: &str) -> Option<&Value> {
        self.known.iter().find(|place| place["id"] == id)
    }

    async fn find(&mut self, name: &str) -> Found {
        let key = name.trim().to_lowercase();
        if let Some(found) = self.seen.get(&key) {
            return *found;
        }
        let lower = |place: &Value, field: &str| str(&place[field]).trim().to_lowercase();
        let known = self
            .by_id(name.trim())
            .or_else(|| {
                self.known
                    .iter()
                    .find(|place| lower(place, "name") == key || lower(place, "city") == key)
            })
            .or_else(|| {
                self.known.iter().find(|place| {
                    let name = lower(place, "name");
                    name.starts_with(&key) || key.starts_with(&name)
                })
            });
        let found = match known.and_then(|place| Point::read(place, "latitude", "longitude")) {
            Some(point) => Found::At(point),
            None => self.look_up(name).await,
        };
        self.seen.insert(key, found);
        found
    }

    async fn look_up(&mut self, name: &str) -> Found {
        let query = format!("{name}, {}", self.country);
        let around = self.anchor.map_or_else(String::new, |at| {
            format!(
                "{},{},{},{}",
                at.lng - 1.2,
                at.lat + 1.2,
                at.lng + 1.2,
                at.lat - 1.2
            )
        });
        let key = format!("geocode:{}@{around}", query.to_lowercase());
        let mut found = self.saved(&key).await;
        if matches!(found, Found::Unknown) && self.searches < MOST_SEARCHES {
            self.searches += 1;
            found = self.search(&key, &query, &around).await;
        }
        match (found, self.anchor) {
            (Found::Unknown, _) => self.pending += 1,
            (Found::At(point), Some(anchor)) if point.km_to(anchor) > FAR_KM => {
                return Found::Nowhere;
            }
            _ => {}
        }
        found
    }

    async fn saved(&self, key: &str) -> Found {
        let saved = self.app.cache.lookup(key).await.value;
        let Some(place) = saved.and_then(|text| serde_json::from_str::<Value>(&text).ok()) else {
            return Found::Unknown;
        };
        Point::read(&place, "lat", "lng").map_or(Found::Nowhere, Found::At)
    }

    async fn search(&self, key: &str, query: &str, around: &str) -> Found {
        let mut last = LAST_SEARCH.lock().await;
        // Someone else may have searched for it while this waited.
        let saved = self.saved(key).await;
        if !matches!(saved, Found::Unknown) {
            return saved;
        }
        if let Some(last) = *last {
            tokio::time::sleep(GAP.saturating_sub(last.elapsed())).await;
        }
        *last = Some(Instant::now());
        let mut request = self
            .app
            .web
            .get("https://nominatim.openstreetmap.org/search")
            .query(&[("format", "jsonv2"), ("limit", "1"), ("q", query)])
            .header("user-agent", "TourBNT/1.0 (itinerary route maps)")
            .timeout(Duration::from_secs(8));
        if !around.is_empty() {
            request = request.query(&[("viewbox", around), ("bounded", "1")]);
        }
        let reply = async {
            request
                .send()
                .await?
                .error_for_status()?
                .json::<Value>()
                .await
        };
        let places = match reply.await {
            Ok(places) => places,
            Err(error) => {
                tracing::warn!(%error, "place search failed");
                return Found::Unknown;
            }
        };
        let number = |name: &str| strict_number(places[0][name].as_str()?);
        let point = number("lat")
            .zip(number("lon"))
            .map(|(lat, lng)| Point { lat, lng });
        let saved = point.map_or(
            Value::Null,
            |point| json!({ "lat": point.lat, "lng": point.lng }),
        );
        self.app
            .cache
            .set(key, &saved.to_string(), YEAR_SECONDS)
            .await;
        point.map_or(Found::Nowhere, Found::At)
    }
}

pub async fn of_tour(req: Req) -> Reply {
    ok(
        build(&req.app, req.param("tour_id")).await?,
        "Route map retrieved successfully",
    )
}

async fn build(app: &App, id: &str) -> Result<Value, ApiError> {
    let query = sqlx::query("select itinerary, destination_id from tours where id = $1");
    let tour = db::first(&app.db, query.bind(id)).await?;
    let tour = tour.ok_or_else(|| failed(StatusCode::NOT_FOUND, "Tour not found"))?;
    let query =
        sqlx::query("select id, name, city, country, latitude, longitude from global_destinations");
    let destinations = db::all(&app.db, query).await?;
    let destination = destinations
        .iter()
        .find(|place| place["id"] == tour["destinationId"]);
    let country = destination
        .map_or("Nepal", |place| str(&place["country"]))
        .to_owned();
    let anchor = destination.and_then(|place| Point::read(place, "latitude", "longitude"));
    let known = destinations
        .into_iter()
        .filter(|place| Point::read(place, "latitude", "longitude").is_some());
    let mut places = Places {
        app,
        known: known.collect(),
        country,
        anchor,
        seen: HashMap::new(),
        searches: 0,
        pending: 0,
    };

    let itinerary = tour["itinerary"].as_array().map_or(&[][..], Vec::as_slice);
    let partners = itinerary
        .iter()
        .filter_map(|day| day["partners"].as_array())
        .flatten();
    let ids: Vec<&str> = partners
        .filter_map(|partner| partner["businessPartnerId"].as_str())
        .collect();
    let query =
        sqlx::query("select id, destination_id, details from business_partners where id = any($1)");
    let businesses = db::all(&app.db, query.bind(ids)).await?;

    let mut visits: HashMap<String, f64> = HashMap::new();
    let (mut days, mut unresolved) = (Vec::new(), Vec::new());
    let mut previous = str(&tour["destinationId"]).to_owned();
    for (index, day) in itinerary.iter().enumerate() {
        let own = text(&day["destination"]).trim().to_owned();
        if !own.is_empty() {
            previous = own;
        }
        let place = places
            .by_id(&previous)
            .map_or(previous.as_str(), |place| str(&place["name"]))
            .to_owned();
        if place.is_empty() {
            continue;
        }
        let base = match places.find(&previous).await {
            Found::At(point) => point,
            Found::Nowhere => {
                unresolved.push(place);
                continue;
            }
            Found::Unknown => continue,
        };
        let spot = |partner: &Value| {
            let business = businesses
                .iter()
                .find(|business| business["id"] == partner["businessPartnerId"])?;
            let point =
                Point::read(&business["details"], "latitude", "longitude").or_else(|| {
                    Point::read(
                        places.by_id(str(&business["destinationId"]))?,
                        "latitude",
                        "longitude",
                    )
                })?;
            (point.km_to(base) <= NEAR_KM).then_some(point)
        };
        // Days in the same town are drawn next to each other.
        let visit = visits
            .entry(format!("{:.3},{:.3}", base.lat, base.lng))
            .or_default();
        let center = Point {
            lat: base.lat,
            lng: base.lng + *visit * 0.007,
        };
        *visit += 1.0;
        let mut stops = vec![
            json!({ "kind": "location", "name": place, "lat": center.lat, "lng": center.lng }),
        ];
        let mut angle = PI / 4.0;
        for (role, kind) in [("meals", "meal"), ("accommodation", "stay")] {
            let partners = day["partners"].as_array().into_iter().flatten();
            for partner in partners.filter(|partner| partner["role"] == role) {
                let exact = spot(partner);
                let point = exact.unwrap_or(Point {
                    lat: center.lat + 0.006 * angle.sin(),
                    lng: center.lng + 0.008 * angle.cos(),
                });
                angle += PI / 2.0;
                stops.push(json!({ "kind": kind, "name": partner["name"], "lat": point.lat, "lng": point.lng, "approximate": exact.is_none() }));
            }
        }
        let number = index + 1;
        let alone = stops.len() == 1;
        for (stop, letter) in stops.iter_mut().zip('A'..) {
            stop["day"] = number.into();
            stop["place"] = place.as_str().into();
            stop["label"] = if alone {
                number.to_string()
            } else {
                format!("{number}{letter}")
            }
            .into();
        }
        let title = if is_truthy(&day["title"]) {
            str(&day["title"])
        } else {
            ""
        };
        days.push(json!({ "day": number, "title": title, "place": place, "stops": stops }));
    }
    Ok(json!({ "days": days, "pending": places.pending, "unresolved": unresolved }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn distances_are_in_km() {
        let kathmandu = Point {
            lat: 27.7172,
            lng: 85.324,
        };
        let pokhara = Point {
            lat: 28.2096,
            lng: 83.9856,
        };
        assert!((kathmandu.km_to(pokhara) - 142.0).abs() < 3.0);
    }
}
