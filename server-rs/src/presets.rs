//! A seller's saved building blocks for new tours: `/users/{user_id}/tour-settings/<kind>`.

use axum::{
    Router,
    extract::Request,
    middleware::{self, Next},
    response::Response,
    routing::{get, post},
};
use serde_json::{Map, Value, json};
use sqlx::AssertSqlSafe;

use crate::{
    app::AppState,
    auth::User,
    db,
    http::{self, Reply, Req, created, ok},
    json::is_truthy,
    reply::ApiError,
};

#[derive(Debug)]
struct Kind {
    path: &'static str,
    table: &'static str,
    label: &'static str,
    /// The fields a request may set, with the value a new preset gets when none is sent (as JSON).
    fields: &'static [(&'static str, &'static str)],
    /// A field with fixed choices; anything else becomes the first one.
    choice: Option<(&'static str, &'static [&'static str])>,
}

static KINDS: [Kind; 7] = [
    Kind {
        path: "pax-presets",
        table: "pax_presets",
        label: "Pax",
        fields: &[
            ("minSize", "1"),
            ("maxSize", "10"),
            ("pricePerPerson", "true"),
            ("groupSize", "null"),
            ("defaultPricingOptionId", "null"),
            ("tags", "[]"),
        ],
        choice: None,
    },
    Kind {
        path: "discount-presets",
        table: "discount_presets",
        label: "Discount",
        fields: &[
            ("type", "null"),
            ("value", "0"),
            ("dateRange", "null"),
            ("timezone", "null"),
            ("tags", "[]"),
        ],
        choice: Some(("type", &["percentage", "price"])),
    },
    Kind {
        path: "pricing-presets",
        table: "pricing_option_presets",
        label: "Pricing",
        fields: &[("options", "[]"), ("tags", "[]")],
        choice: None,
    },
    Kind {
        path: "date-presets",
        table: "date_presets",
        label: "Date",
        fields: &[
            ("type", "null"),
            ("config", "{}"),
            ("recurrence", "null"),
            ("defaultSelectedPricingOptions", "[]"),
            ("tags", "[]"),
        ],
        choice: Some(("type", &["flexible", "fixed", "multiple"])),
    },
    Kind {
        path: "content-presets",
        table: "content_presets",
        label: "Content",
        fields: &[
            ("description", "null"),
            ("contentType", "null"),
            ("content", "null"),
            ("tags", "[]"),
        ],
        choice: Some((
            "contentType",
            &["description", "include", "exclude", "outline"],
        )),
    },
    Kind {
        path: "itinerary-presets",
        table: "itinerary_presets",
        label: "Itinerary",
        fields: &[
            ("description", "null"),
            ("days", "1"),
            ("nights", "0"),
            ("itinerary", "[]"),
            ("outline", "null"),
            ("tags", "[]"),
        ],
        choice: None,
    },
    Kind {
        path: "tour-template-presets",
        table: "tour_template_presets",
        label: "Tour template",
        fields: &[
            ("description", "null"),
            ("thumbnail", "null"),
            ("defaultCategoryId", "null"),
            ("defaultDestinationId", "null"),
            ("pricingPresetId", "null"),
            ("discountPresetId", "null"),
            ("paxPresetId", "null"),
            ("datePresetId", "null"),
            ("itineraryPresetId", "null"),
            ("descriptionPresetId", "null"),
            ("includePresetId", "null"),
            ("excludePresetId", "null"),
            ("defaultFactIds", "[]"),
            ("defaultFaqIds", "[]"),
            ("defaultGalleryIds", "[]"),
            ("tourDefaults", "null"),
            ("tags", "[]"),
        ],
        choice: None,
    },
];

pub fn routes() -> Router<AppState> {
    KINDS.iter().fold(Router::new(), |router, kind| {
        let base = format!("/{{user_id}}/tour-settings/{}", kind.path);
        let one = Router::new()
            .route(&base, get(list).post(add))
            .route(
                &format!("{base}/{{preset_id}}"),
                get(detail).put(edit).delete(remove),
            )
            .route(&format!("{base}/{{preset_id}}/duplicate"), post(duplicate))
            .route(&format!("{base}/{{preset_id}}/apply"), post(apply))
            .route_layer(middleware::from_fn(move |request, next| {
                remember(kind, request, next)
            }));
        router.merge(one)
    })
}

async fn remember(kind: &'static Kind, mut request: Request, next: Next) -> Response {
    request.extensions_mut().insert(kind);
    next.run(request).await
}

type Of = axum::Extension<&'static Kind>;

fn check(user: &User, req: &Req) -> Result<(), ApiError> {
    if user.is_admin() || user.id == req.param("user_id") {
        return Ok(());
    }
    Err(ApiError::forbidden("Forbidden"))
}

fn missing(kind: &Kind) -> ApiError {
    ApiError::missing(format!("{} preset not found", kind.label))
}

/// The dashboard still reads `_id`.
fn shaped(mut row: Value) -> Value {
    row["_id"] = row["id"].clone();
    row
}

async fn find(kind: &Kind, req: &Req) -> Result<Value, ApiError> {
    let sql = format!(
        "select * from {} where id = $1 and user_id = $2",
        kind.table
    );
    let query = sqlx::query(AssertSqlSafe(sql))
        .bind(req.param("preset_id"))
        .bind(req.param("user_id"));
    db::first(&req.app.db, query)
        .await?
        .ok_or_else(|| missing(kind))
}

async fn list(user: User, kind: Of, req: Req) -> Reply {
    check(&user, &req)?;
    let sql = format!("select * from {} where user_id = $1", kind.table);
    let rows = db::all(
        &req.app.db,
        sqlx::query(AssertSqlSafe(sql)).bind(req.param("user_id")),
    )
    .await?;
    let rows: Vec<Value> = rows.into_iter().map(shaped).collect();
    ok(
        rows,
        &format!("{} presets retrieved successfully", kind.label),
    )
}

async fn detail(user: User, kind: Of, req: Req) -> Reply {
    check(&user, &req)?;
    ok(
        shaped(find(&kind, &req).await?),
        &format!("{} preset retrieved successfully", kind.label),
    )
}

/// The fields that were sent, with choices corrected.
fn sent(kind: &Kind, req: &Req) -> Map<String, Value> {
    let names = kind.fields.iter().map(|(name, _)| *name).chain(["name"]);
    let mut fields: Map<String, Value> = names
        .filter_map(|name| req.sent(name).map(|value| (name.to_owned(), value.clone())))
        .collect();
    if let Some((name, choices)) = kind.choice
        && let Some(value) = fields.get_mut(name)
        && !choices.iter().any(|choice| value == choice)
    {
        *value = choices[0].into();
    }
    fields
}

async fn add(user: User, kind: Of, req: Req) -> Reply {
    check(&user, &req)?;
    if !is_truthy(req.field("name")) {
        return Err(ApiError::bad("Preset name is required"));
    }
    let mut fields = sent(&kind, &req);
    for (name, default) in kind.fields {
        if fields.get(*name).is_none_or(Value::is_null) {
            fields.insert((*name).to_owned(), serde_json::from_str(default)?);
        }
    }
    if let Some((name, choices)) = kind.choice
        && fields[name].is_null()
    {
        fields.insert(name.to_owned(), choices[0].into());
    }
    fields.insert("userId".to_owned(), req.param("user_id").into());
    let row = db::insert(&req.app.db, kind.table, &Value::Object(fields)).await?;
    created(
        shaped(row),
        &format!("{} preset created successfully", kind.label),
    )
}

async fn edit(user: User, kind: Of, req: Req) -> Reply {
    check(&user, &req)?;
    find(&kind, &req).await?;
    let fields = Value::Object(sent(&kind, &req));
    let row = db::update(&req.app.db, kind.table, req.param("preset_id"), &fields).await?;
    ok(
        shaped(row.ok_or_else(|| missing(&kind))?),
        &format!("{} preset updated successfully", kind.label),
    )
}

async fn remove(user: User, kind: Of, req: Req) -> Reply {
    check(&user, &req)?;
    let sql = format!("delete from {} where id = $1 and user_id = $2", kind.table);
    sqlx::query(AssertSqlSafe(sql))
        .bind(req.param("preset_id"))
        .bind(req.param("user_id"))
        .execute(&req.app.db)
        .await?;
    ok(
        Value::Null,
        &format!("{} preset deleted successfully", kind.label),
    )
}

async fn duplicate(user: User, kind: Of, req: Req) -> Reply {
    check(&user, &req)?;
    let original = find(&kind, &req).await?;
    let mut fields = json!({
        "userId": req.param("user_id"),
        "name": format!("{} (Copy)", http::text(&original["name"])),
    });
    for (name, _) in kind.fields {
        fields[*name] = original[*name].clone();
    }
    let row = db::insert(&req.app.db, kind.table, &fields).await?;
    created(
        shaped(row),
        &format!("{} preset duplicated successfully", kind.label),
    )
}

/// Counts the use and returns the values to fill into the tour form.
async fn apply(user: User, kind: Of, req: Req) -> Reply {
    check(&user, &req)?;
    let sql = format!(
        "update {} set usage_count = usage_count + 1 where id = $1 and user_id = $2 returning *",
        kind.table
    );
    let query = sqlx::query(AssertSqlSafe(sql))
        .bind(req.param("preset_id"))
        .bind(req.param("user_id"));
    let row = db::first(&req.app.db, query)
        .await?
        .ok_or_else(|| missing(&kind))?;
    ok(
        applied(&kind, &row, req.field("dateRange")),
        &format!("{} preset applied successfully", kind.label),
    )
}

fn applied(kind: &Kind, row: &Value, date_range: &Value) -> Value {
    // Empty optional values are left out, so the form keeps what it has.
    let with = |always: Value, optional: &[(&str, &Value)]| {
        let mut data = always;
        for (name, value) in optional.iter().filter(|(_, value)| !value.is_null()) {
            data[*name] = (*value).clone();
        }
        data
    };
    match kind.table {
        "pax_presets" => with(
            json!({ "minSize": row["minSize"], "maxSize": row["maxSize"], "pricePerPerson": row["pricePerPerson"] }),
            &[("groupSize", &row["groupSize"])],
        ),
        "discount_presets" => {
            let dates = if date_range.is_null() {
                &row["dateRange"]
            } else {
                date_range
            };
            with(
                json!({ "type": row["type"], "value": row["value"], "discountEnabled": true }),
                &[("dateRange", dates)],
            )
        }
        "pricing_option_presets" => {
            json!({ "pricingOptions": row["options"], "pricingOptionsEnabled": true })
        }
        "date_presets" => {
            let config = &row["config"];
            let mut dates = json!({ "type": row["type"] });
            for (name, from) in [
                ("days", "defaultDays"),
                ("nights", "defaultNights"),
                ("capacity", "defaultCapacity"),
                ("dateRange", "dateRange"),
                ("departures", "departures"),
            ] {
                if let Some(value) = config.get(from) {
                    dates[name] = value.clone();
                }
            }
            json!({ "tourDates": with(dates, &[("recurrence", &row["recurrence"])]) })
        }
        "content_presets" => {
            let mut data = json!({ "content": row["content"] });
            data[http::text(&row["contentType"])] = row["content"].clone();
            data
        }
        "itinerary_presets" => with(
            json!({ "itinerary": row["itinerary"] }),
            &[("outline", &row["outline"])],
        ),
        _ => {
            let kept = kind.fields.iter().map(|(name, _)| *name);
            let ids = kept.filter(|name| {
                name.ends_with("PresetId")
                    || name.starts_with("defaultC")
                    || name.starts_with("defaultD")
                    || *name == "tourDefaults"
            });
            let optional: Vec<(&str, &Value)> = ids.map(|name| (name, &row[name])).collect();
            with(json!({}), &optional)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_are_valid_json() {
        for (name, default) in KINDS.iter().flat_map(|kind| kind.fields) {
            assert!(serde_json::from_str::<Value>(default).is_ok(), "{name}");
        }
    }

    #[test]
    fn a_template_gives_back_only_what_it_has() {
        let row = json!({ "paxPresetId": "p", "datePresetId": null, "description": "x", "defaultCategoryId": "c", "defaultFaqIds": ["f"] });
        assert_eq!(
            applied(&KINDS[6], &row, &Value::Null),
            json!({ "paxPresetId": "p", "defaultCategoryId": "c" })
        );
    }
}
