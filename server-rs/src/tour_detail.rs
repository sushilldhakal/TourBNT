//! `GET /tours/{id}`: one tour with its live facts and itinerary partners.

use std::{collections::HashMap, time::Duration};

use axum::{
    extract::{Path, Request, State},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::Serialize;
use serde_json::{Map, Value, json};
use sqlx::{AssertSqlSafe, FromRow, PgPool};

use crate::{
    app::{App, AppState},
    auth::Viewer,
    http,
    json::{Float, Json, is_truthy},
    reply::{self, ApiError},
    tours::{self, Relations, TOUR_COLUMNS, Tour},
};

const TTL_SECONDS: u32 = 60;

#[derive(FromRow)]
struct TourRow {
    #[sqlx(flatten)]
    tour: Tour,
    outline: Option<String>,
    itinerary: Option<Json>,
    include: Option<Json>,
    exclude: Option<Json>,
    facts: Option<Json>,
    faqs: Option<Json>,
    gallery: Option<Json>,
}

#[derive(Serialize)]
struct TourDetail {
    #[serde(flatten)]
    tour: Tour,
    outline: Option<String>,
    itinerary: Value,
    include: Option<Json>,
    exclude: Option<Json>,
    facts: Option<Value>,
    faqs: Option<Json>,
    gallery: Option<Json>,
    #[serde(flatten)]
    relations: Relations,
}

pub async fn detail(
    State(app): State<AppState>,
    Path(id): Path<String>,
    viewer: Option<Viewer>,
    request: Request,
) -> Response {
    if id.trim().is_empty() {
        return ApiError::bad("Invalid tourId format").into_response();
    }
    let mut tour = match find(&app, &id).await {
        Ok(tour) => tour,
        Err(error) => {
            count_view(app, id);
            return error.into_response();
        }
    };
    count_view(app, id);
    if tour.get("tourStatus").and_then(Value::as_str) == Some("Draft") {
        let mut authors = tour["author"].as_array().into_iter().flatten();
        let may_see = viewer.is_some_and(|viewer| {
            viewer.is_admin || authors.any(|author| author["id"] == viewer.id.as_str())
        });
        if !may_see {
            return http::failed(StatusCode::NOT_FOUND, "Tour not found").into_response();
        }
    }

    if let Some(Value::Array(facts)) = tour.get_mut("facts") {
        facts.iter_mut().for_each(flatten_choices);
    }
    let breadcrumbs = json!([{
        "label": tour.get("title"),
        "url": format!("/tours/{}", tour.get("id").and_then(Value::as_str).unwrap_or_default()),
    }]);
    match reply::success(
        &json!({ "tour": tour, "breadcrumbs": breadcrumbs }),
        "Tour retrieved successfully",
    ) {
        Ok(body) => reply::text(request.headers(), body),
        Err(error) => error.into_response(),
    }
}

/// Records the view after the reply. Views are buffered in Redis and saved by [`crate::jobs`].
fn count_view(app: AppState, id: String) {
    // Scanners request /tours/<anything>; that must not leave keys behind.
    if !is_uuid(&id) {
        return;
    }
    tokio::spawn(async move {
        if let Err(error) = app.cache.buffer_view(&id).await {
            tracing::warn!(%error, "view not buffered, writing it to Postgres");
            let saved = sqlx::query("update tours set views = views + 1 where id = $1")
                .bind(&id)
                .execute(&app.db)
                .await;
            if let Err(error) = saved {
                tracing::error!(%error, tour = id, "view lost");
            }
        }
    });
}

fn is_uuid(id: &str) -> bool {
    id.len() == 36
        && id.bytes().enumerate().all(|(index, byte)| match index {
            8 | 13 | 18 | 23 => byte == b'-',
            _ => byte.is_ascii_hexdigit(),
        })
}

/// The tour as JSON, from the cache it shares with the Node API or from Postgres.
async fn find(app: &App, id: &str) -> Result<Map<String, Value>, ApiError> {
    let key = format!("tour:by-id:{id}");
    let found = app.cache.lookup(&key).await;
    if let Some(tour) = found.value.as_deref().and_then(parse) {
        return Ok(tour);
    }

    // When a popular tour's entry expires, one request rebuilds it and the others wait for that.
    let lock = format!("lock:{key}");
    let locked = app.cache.try_lock(&lock, 5).await;
    if !locked {
        for _ in 0..6 {
            tokio::time::sleep(Duration::from_millis(100)).await;
            if let Some(tour) = app
                .cache
                .lookup(&key)
                .await
                .value
                .as_deref()
                .and_then(parse)
            {
                return Ok(tour);
            }
        }
    }

    let loaded = async {
        let text = serde_json::to_string(&load(&app.db, id).await?)?;
        app.cache
            .store(&key, &text, TTL_SECONDS, found.epoch.as_deref())
            .await;
        Ok(serde_json::from_str(&text)?)
    }
    .await;
    if locked {
        app.cache.remove(&lock).await;
    }
    loaded
}

fn parse(text: &str) -> Option<Map<String, Value>> {
    serde_json::from_str(text).ok()
}

async fn load(db: &PgPool, id: &str) -> Result<TourDetail, ApiError> {
    let sql = format!(
        "select {TOUR_COLUMNS}, outline, itinerary, include, exclude, facts, faqs, gallery from tours where id = $1"
    );
    let row: Option<TourRow> = sqlx::query_as(AssertSqlSafe(sql))
        .bind(id)
        .fetch_optional(db)
        .await?;
    let row = row.ok_or(ApiError::NotFound("Tour not found"))?;

    let ids = [row.tour.id.clone()];
    let itinerary = row
        .itinerary
        .map_or_else(|| json!([]), |itinerary| itinerary.0);
    let (mut relations, facts, itinerary) = tokio::try_join!(
        tours::relations(db, &ids),
        with_live_facts(db, row.facts.map(|facts| facts.0)),
        with_live_partners(db, itinerary),
    )?;
    Ok(TourDetail {
        relations: relations.remove(&row.tour.id).unwrap_or_default(),
        tour: row.tour,
        outline: row.outline,
        itinerary,
        include: row.include,
        exclude: row.exclude,
        facts,
        faqs: row.faqs,
        gallery: row.gallery,
    })
}

/// The non-empty text ids found under `field`.
fn ids<'a>(items: impl Iterator<Item = &'a Value>, field: &str) -> Vec<String> {
    items
        .filter_map(|item| item.get(field)?.as_str())
        .filter(|id| !id.is_empty())
        .map(str::to_owned)
        .collect()
}

/// Gives each fact its current name, icon and type from the facts table.
async fn with_live_facts(db: &PgPool, facts: Option<Value>) -> Result<Option<Value>, sqlx::Error> {
    #[derive(FromRow)]
    struct Fact {
        id: String,
        name: String,
        icon: Option<String>,
        field_type: String,
    }

    let Some(Value::Array(mut facts)) = facts else {
        return Ok(facts);
    };
    let fact_ids = ids(facts.iter(), "factId");
    if fact_ids.is_empty() {
        return Ok(Some(Value::Array(facts)));
    }
    let live: Vec<Fact> =
        sqlx::query_as("select id, name, icon, field_type from facts where id = any($1)")
            .bind(fact_ids)
            .fetch_all(db)
            .await?;
    let live: HashMap<String, Fact> = live
        .into_iter()
        .map(|fact| (fact.id.clone(), fact))
        .collect();
    for fact in facts.iter_mut().filter_map(Value::as_object_mut) {
        let Some(current) = fact
            .get("factId")
            .and_then(Value::as_str)
            .and_then(|id| live.get(id))
        else {
            continue;
        };
        fact.insert("title".to_owned(), json!(current.name));
        fact.insert("name".to_owned(), json!(current.name));
        fact.insert("icon".to_owned(), json!(current.icon));
        fact.insert("field_type".to_owned(), json!(current.field_type));
    }
    Ok(Some(Value::Array(facts)))
}

#[derive(FromRow)]
struct Partner {
    id: String,
    name: String,
    slug: String,
    kind: String,
    average_rating: Float,
    approved_review_count: i32,
    approved: bool,
}

/// Gives each itinerary partner its business's current name and rating. A business that is gone or no
/// longer approved becomes plain text: the link is dropped and the saved name stays.
async fn with_live_partners(db: &PgPool, mut itinerary: Value) -> Result<Value, sqlx::Error> {
    let Some(days) = itinerary.as_array_mut() else {
        return Ok(itinerary);
    };
    let partners = days
        .iter()
        .filter_map(|day| day.get("partners")?.as_array())
        .flatten();
    let partner_ids = ids(partners, "businessPartnerId");
    if partner_ids.is_empty() {
        return Ok(itinerary);
    }
    let live: Vec<Partner> = sqlx::query_as(
        "select id, name, slug, type::text as kind, average_rating, approved_review_count, \
         approval_status = 'approved' as approved from business_partners where id = any($1)",
    )
    .bind(partner_ids)
    .fetch_all(db)
    .await?;
    let live: HashMap<String, Partner> = live
        .into_iter()
        .map(|partner| (partner.id.clone(), partner))
        .collect();

    let partners = days
        .iter_mut()
        .filter_map(|day| day.get_mut("partners")?.as_array_mut())
        .flatten();
    for partner in partners.filter_map(Value::as_object_mut) {
        refresh_partner(partner, &live);
    }
    Ok(itinerary)
}

fn refresh_partner(partner: &mut Map<String, Value>, live: &HashMap<String, Partner>) {
    let Some(id) = partner.get("businessPartnerId").filter(|id| is_truthy(id)) else {
        return;
    };
    match id
        .as_str()
        .and_then(|id| live.get(id))
        .filter(|current| current.approved)
    {
        Some(current) => {
            partner.insert("name".to_owned(), json!(current.name));
            partner.insert("businessPartnerSlug".to_owned(), json!(current.slug));
            partner.insert("businessPartnerType".to_owned(), json!(current.kind));
            partner.insert(
                "businessPartnerRating".to_owned(),
                json!(current.average_rating),
            );
            partner.insert(
                "businessPartnerReviewCount".to_owned(),
                json!(current.approved_review_count),
            );
        }
        None => {
            partner.shift_remove("businessPartnerId");
        }
    }
}

/// Multi-select values saved as `{ label, value }` pairs go out as plain values.
fn flatten_choices(fact: &mut Value) {
    let Some(Value::Array(choices)) = fact.get_mut("value") else {
        return;
    };
    if choices
        .first()
        .and_then(|choice| choice.get("value"))
        .is_some_and(is_truthy)
    {
        for choice in choices {
            *choice = choice.get_mut("value").map_or(Value::Null, Value::take);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn choices_become_plain_values() {
        let mut fact = json!({ "title": "Season", "value": [{ "label": "Spring", "value": "spring" }, { "label": "?" }] });
        flatten_choices(&mut fact);
        assert_eq!(fact["value"], json!(["spring", null]));
        let mut plain = json!({ "value": ["a", "b"] });
        flatten_choices(&mut plain);
        assert_eq!(plain["value"], json!(["a", "b"]));
    }

    #[test]
    fn an_unapproved_business_becomes_plain_text() {
        let mut partner = Map::from_iter([
            ("name".to_owned(), json!("Lodge")),
            ("businessPartnerId".to_owned(), json!("gone")),
        ]);
        refresh_partner(&mut partner, &HashMap::new());
        assert_eq!(Value::Object(partner), json!({ "name": "Lodge" }));
    }

    #[test]
    fn only_uuids_count_views() {
        assert!(is_uuid("7418e3fc-f0c8-4ef6-8533-d22b533fb7e5"));
        assert!(!is_uuid("${e.id}"));
        assert!(!is_uuid("7418e3fc-f0c8-4ef6-8533-d22b533fb7eg"));
    }
}
