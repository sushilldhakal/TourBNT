//! Where a tour goes each day (`/tours/{id}/route-map`). Places come from the destinations table, and
//! those it doesn't know from OpenStreetMap, whose rules allow one search per second.

use std::{
    collections::HashMap,
    time::{Duration, Instant},
};

use axum::http::StatusCode;
use serde_json::{Value, json};
use tokio::sync::Mutex;

use crate::{
    app::App,
    db,
    http::{Reply, Req, failed, ok, text},
    json::str,
    query::strict_number,
    reply::ApiError,
};

/// Searches one request may wait for; the page asks again while some are left.
const MOST_SEARCHES: u32 = 3;
const GAP: Duration = Duration::from_millis(1100);
/// A partner this far from the day's town is not where that day is spent.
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
    /// The place itself is not known; this is the region or town it is in.
    Near(Point),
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
    /// Where the tour starts, as its operator entered it.
    start: Option<(String, Point)>,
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
        let found = self.locate(name.trim(), &key).await;
        self.seen.insert(key, found);
        found
    }

    /// Operators write "Ulleri, Annapurna Region, Nepal". OpenStreetMap does not know tour regions, so
    /// the place is searched for by its own name, and the region is only where to fall back to.
    async fn locate(&mut self, name: &str, key: &str) -> Found {
        let at = |place: &Value| Point::read(place, "latitude", "longitude");
        if let Some(point) = self.by_id(name).and_then(at) {
            return Found::At(point);
        }
        let parts: Vec<&str> = key
            .split(',')
            .map(str::trim)
            .filter(|part| !part.is_empty())
            .collect();
        let Some(&first) = parts.first() else {
            return Found::Nowhere;
        };
        let lower = |place: &Value, field: &str| str(&place[field]).trim().to_lowercase();
        let own = self
            .known
            .iter()
            .find(|place| lower(place, "name") == first)
            .or_else(|| {
                // "Kathmandu" is the destination "Kathmandu Valley".
                let start = format!("{first} ");
                self.known
                    .iter()
                    .find(|place| lower(place, "name").starts_with(&start))
            });
        if let Some(point) = own.and_then(at) {
            return Found::At(point);
        }
        let country = match parts[..] {
            [_, .., last] => last.to_owned(),
            _ => self.country.clone(),
        };
        let mut found = self.look_up(first, &country).await;
        if let (Found::Nowhere, Some(short)) = (found, first.strip_suffix(" village")) {
            found = self.look_up(short, &country).await;
        }
        if let Found::At(_) = found {
            return found;
        }
        if let Some((city, point)) = &self.start
            && city == first
        {
            return Found::At(*point);
        }
        let region = self.known.iter().find(|place| {
            let (name, city) = (lower(place, "name"), lower(place, "city"));
            parts.contains(&name.as_str())
                || parts.contains(&city.as_str())
                || first.starts_with(&format!("{name} "))
        });
        region.and_then(at).map_or(found, Found::Near)
    }

    async fn look_up(&mut self, name: &str, country: &str) -> Found {
        let query = format!("{name}, {country}");
        let around = self.anchor.map_or_else(String::new, |at| {
            format!(
                "{},{},{},{}",
                at.lng - 1.2,
                at.lat + 1.2,
                at.lng + 1.2,
                at.lat - 1.2
            )
        });
        let key = format!("place:{}@{around}", query.to_lowercase());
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
            .query(&[("format", "jsonv2"), ("limit", "5"), ("q", query)])
            .header("user-agent", "TourBnT/1.0 (itinerary route maps)")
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
        let point = best(&places);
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

/// The result most likely to be the place itself: a village before a park or a peak, and never a road,
/// a river or a restaurant that is only named after it.
fn best(places: &Value) -> Option<Point> {
    let rank = |place: &Value| match (str(&place["category"]), str(&place["type"])) {
        ("place", _) => Some(0),
        ("natural" | "leisure" | "historic" | "landuse" | "boundary" | "aeroway", _)
        | ("amenity", "place_of_worship")
        | ("tourism", "attraction" | "viewpoint" | "museum") => Some(1),
        _ => None,
    };
    let places = places.as_array()?;
    let (_, place) = places
        .iter()
        .filter_map(|place| Some((rank(place)?, place)))
        .min_by_key(|(rank, _)| *rank)?;
    let number = |name: &str| strict_number(place[name].as_str()?);
    Some(Point {
        lat: number("lat")?,
        lng: number("lon")?,
    })
}

/// The day an itinerary entry belongs to. Entries that are both labelled "Day 1" share a day; one with
/// no number, or a number already passed, is the next day. The tour page counts the same way
/// (`itineraryLabels` in `frontend/lib/tourUtils.ts`).
fn day_number(label: &str, previous: Option<usize>) -> usize {
    let label = label.trim().to_lowercase();
    let label = label.strip_prefix("day").unwrap_or(&label).trim_start();
    let digits = label.bytes().take_while(u8::is_ascii_digit).count();
    match label[..digits].parse() {
        Ok(number) if previous.is_none_or(|previous| number >= previous) => number,
        _ => previous.unwrap_or(0) + 1,
    }
}

pub async fn of_tour(req: Req) -> Reply {
    ok(
        build(&req.app, req.param("tour_id")).await?,
        "Route map retrieved successfully",
    )
}

async fn build(app: &App, id: &str) -> Result<Value, ApiError> {
    let query = sqlx::query("select itinerary, destination_id, location from tours where id = $1");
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
        start: Point::read(&tour["location"], "lat", "lng")
            .map(|point| (str(&tour["location"]["city"]).trim().to_lowercase(), point)),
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
    let query = sqlx::query("select id, details from business_partners where id = any($1)");
    let businesses = db::all(&app.db, query.bind(ids)).await?;

    let mut days: Vec<Value> = Vec::new();
    let mut unresolved = Vec::new();
    let mut previous = str(&tour["destinationId"]).to_owned();
    let (mut last_day, mut named) = (None, false);
    for day in itinerary {
        let number = day_number(&text(&day["day"]), last_day);
        last_day = Some(number);
        let own = text(&day["destination"]).trim().to_owned();
        if !own.is_empty() {
            previous = own;
            named = true;
        }
        let place = places
            .by_id(&previous)
            .map_or(previous.as_str(), |place| str(&place["name"]))
            .to_owned();
        if place.is_empty() {
            continue;
        }
        // Until a day names its place, all that is known is the tour's destination.
        let (base, approximate) = match places.find(&previous).await {
            Found::At(point) => (point, !named),
            Found::Near(point) => (point, true),
            Found::Nowhere => {
                unresolved.push(place);
                continue;
            }
            Found::Unknown => continue,
        };
        let title = text(&day["title"]);
        let (mut pins, mut there) = (Vec::new(), Vec::new());
        for (role, kind) in [("meals", "meal"), ("accommodation", "stay")] {
            let partners = day["partners"].as_array().into_iter().flatten();
            for partner in partners.filter(|partner| partner["role"] == role) {
                let business = businesses
                    .iter()
                    .find(|business| business["id"] == partner["businessPartnerId"]);
                let point = business
                    .and_then(|business| Point::read(&business["details"], "latitude", "longitude"))
                    .filter(|point| point.km_to(base) <= NEAR_KM);
                // Only a business with its own address gets a pin; the others are named on the day's pin.
                match point {
                    Some(point) => pins.push(json!({ "kind": kind, "name": partner["name"], "place": place, "lat": point.lat, "lng": point.lng })),
                    None => there.push(json!({ "kind": kind, "name": partner["name"] })),
                }
            }
        }
        let stop = json!({ "kind": "location", "name": place, "place": place, "title": title, "lat": base.lat, "lng": base.lng, "approximate": approximate, "partners": there });
        pins.insert(0, stop);
        match days.last_mut() {
            Some(last) if last["day"] == number => {
                if let Some(stops) = last["stops"].as_array_mut() {
                    stops.append(&mut pins);
                }
            }
            _ => days.push(json!({ "day": number, "title": title, "place": place, "stops": pins })),
        }
    }
    for day in &mut days {
        let number = day["day"].clone();
        let Some(stops) = day["stops"].as_array_mut() else {
            continue;
        };
        // The day's places come first, so their letters match the itinerary below the map.
        stops.sort_by_key(|stop| stop["kind"] != "location");
        let alone = stops.len() == 1;
        for (stop, letter) in stops.iter_mut().zip('A'..) {
            stop["label"] = if alone {
                number.to_string()
            } else {
                format!("{number}{letter}")
            }
            .into();
            stop["day"] = number.clone();
        }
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

    #[test]
    fn a_village_wins_over_a_road_or_hotel_named_after_it() {
        let hit = |category: &str, kind: &str, lat: &str| json!({ "category": category, "type": kind, "lat": lat, "lon": "84" });
        let found = |places: Value| best(&places).map(|point| point.lat);
        let pisang = json!([
            hit("tourism", "hotel", "1"),
            hit("natural", "peak", "2"),
            hit("place", "village", "3"),
            hit("place", "hamlet", "4")
        ]);
        assert_eq!(found(pisang), Some(3.0));
        assert_eq!(found(json!([hit("highway", "trunk", "1")])), None);
        assert_eq!(found(json!([])), None);
    }

    #[test]
    fn entries_with_the_same_day_label_share_a_number() {
        let numbers = |labels: &[&str]| {
            let mut previous = None;
            let next = |label: &&str| {
                let number = day_number(label, previous);
                previous = Some(number);
                number
            };
            labels.iter().map(next).collect::<Vec<_>>()
        };
        assert_eq!(
            numbers(&["Day 1", "Day 1 - evening", "Day 2", "day 3"]),
            [1, 1, 2, 3]
        );
        assert_eq!(numbers(&["", "Arrival", "Day 1", "Day 7"]), [1, 2, 3, 7]);
        assert_eq!(numbers(&["Day 0", "Day 1"]), [0, 1]);
    }
}
