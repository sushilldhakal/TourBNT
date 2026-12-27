//! Tour agencies as visitors see them (`/agencies`, `/tours/{id}/business`).

use axum::{Router, http::StatusCode, routing::get};
use serde_json::{Value, json};

use crate::{
    app::{App, AppState},
    db,
    http::{self, Page, Reply, Req, success},
    json::{self, is_truthy, str},
    reply::ApiError,
    tours,
};

const TTL_SECONDS: u32 = 60;

pub fn routes() -> Router<AppState> {
    Router::new()
        .route("/", get(list))
        .route("/{agency_id}", get(detail))
}

fn missing(message: &str) -> ApiError {
    http::failed(StatusCode::NOT_FOUND, message)
}

/// One decimal, null without reviews.
fn rating(weighted: &Value, reviews: &Value) -> Value {
    match (weighted.as_f64(), reviews.as_f64()) {
        (Some(weighted), Some(reviews)) if reviews > 0.0 => {
            json::number((weighted / reviews * 10.0).round() / 10.0)
        }
        _ => Value::Null,
    }
}

async fn list(req: Req) -> Reply {
    let whole = |name, usual: i64| {
        req.query
            .integer(name)
            .filter(|number| *number != 0)
            .unwrap_or(usual)
    };
    let page = Page {
        page: whole("page", 1).max(1),
        limit: whole("limit", 24).clamp(1, 60),
    };
    req.cached("agencies-list", TTL_SECONDS, async {
        let search = req.query.text("search").map(str::trim).filter(|search| !search.is_empty());
        let query = sqlx::query(
            "with agencies as (select u.id, coalesce(nullif(trim(u.seller_info->>'companyName'), ''), u.name) as name, \
               nullif(u.seller_info->>'businessDescription', '') as description, \
               nullif(concat_ws(', ', nullif(u.seller_info->'businessAddress'->>'city', ''), nullif(u.seller_info->'businessAddress'->>'country', '')), '') as location, \
               count(t.id)::int as tour_count, coalesce(sum(t.approved_review_count), 0)::int as review_count, \
               coalesce(sum(t.average_rating * t.approved_review_count), 0)::float8 as weighted \
             from users u join tour_authors ta on ta.user_id = u.id join tours t on t.id = ta.tour_id and t.tour_status = 'Published' \
             where (u.seller_info->>'isApproved')::boolean is true group by u.id) \
             select *, count(*) over() as total from agencies where $1::text is null or name ilike $1 order by review_count desc, name",
        );
        let all = db::all(&req.app.db, query.bind(search.map(http::contains))).await?;
        let from = usize::try_from(page.offset()).unwrap_or(usize::MAX);
        let take = usize::try_from(page.limit).unwrap_or_default();
        let items: Vec<Value> = all
            .iter()
            .skip(from)
            .take(take)
            .map(|agency| {
                json!({ "id": agency["id"], "name": agency["name"], "description": agency["description"], "location": agency["location"],
                    "tourCount": agency["tourCount"], "reviewCount": agency["reviewCount"], "rating": rating(&agency["weighted"], &agency["reviewCount"]) })
            })
            .collect();
        let mut data = page.meta(i64::try_from(all.len()).unwrap_or(i64::MAX));
        data["totalPages"] = data["totalPages"].as_i64().unwrap_or(1).max(1).into();
        data["items"] = items.into();
        Ok(success(data, "Agencies retrieved successfully"))
    })
    .await
}

async fn detail(req: Req) -> Reply {
    req.cached("agency-detail", TTL_SECONDS, async {
        let id = req.param("agency_id");
        let agency = profile(&req.app, id).await?;
        let tours = tours::published_by(&req.app.db, id).await?;
        Ok(success(
            json!({ "agency": agency, "tours": tours }),
            "Agency retrieved successfully",
        ))
    })
    .await
}

/// The agency behind a tour.
pub async fn of_tour(req: Req) -> Reply {
    req.cached("tour-business", TTL_SECONDS, async {
        let author: Option<String> =
            sqlx::query_scalar("select user_id from tour_authors where tour_id = $1 limit 1")
                .bind(req.param("tour_id"))
                .fetch_optional(&req.app.db)
                .await?;
        let author = author.ok_or_else(|| missing("No business found for this tour"))?;
        Ok(success(
            profile(&req.app, &author).await?,
            "Business retrieved successfully",
        ))
    })
    .await
}

async fn profile(app: &App, id: &str) -> Result<Value, ApiError> {
    let query = sqlx::query(
        "select u.id, u.name, u.email, u.phone, u.seller_info, s.* from users u, lateral ( \
           select count(*)::int as tour_count, coalesce(sum(approved_review_count), 0)::int as reviews, \
             coalesce(sum(average_rating * approved_review_count), 0)::float8 as weighted \
           from tours where tour_status = 'Published' and id in (select tour_id from tour_authors where user_id = u.id)) s where u.id = $1",
    );
    let owner = db::first(&app.db, query.bind(id)).await?;
    let owner = owner
        .filter(|owner| is_truthy(&owner["sellerInfo"]["isApproved"]))
        .ok_or_else(|| missing("Agency not found"))?;
    let info = &owner["sellerInfo"];
    let company = str(&info["companyName"]).trim();
    let phone = if is_truthy(&info["phone"]) {
        &info["phone"]
    } else {
        &owner["phone"]
    };
    let address = [
        &info["businessAddress"]["city"],
        &info["businessAddress"]["country"],
    ];
    let place: Vec<&str> = address
        .into_iter()
        .map(str)
        .filter(|part| !part.is_empty())
        .collect();
    Ok(json!({
        "id": owner["id"], "name": if company.is_empty() { str(&owner["name"]) } else { company }, "description": info["businessDescription"],
        "phone": http::or_null(phone), "email": owner["email"], "website": http::or_null(&info["website"]),
        "location": http::or_null(&place.join(", ").into()), "rating": rating(&owner["weighted"], &owner["reviews"]),
        "reviewCount": owner["reviews"], "tourCount": owner["tourCount"],
    }))
}
