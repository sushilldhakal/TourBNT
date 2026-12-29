//! Clears cached replies after a write, and the scripts in `server/` use the same rules (`server/src/services/cacheInvalidation.ts`).
//! A failure is only logged: the entries then run out by themselves.

use crate::{app::App, catalog};

/// Cached lists that show tours.
const TOUR_LISTS: [&str; 9] = [
    "tours",
    "tours-search",
    "tours-latest",
    "tours-by-rating",
    "tours-discounted",
    "tours-special-offers",
    "tour-search",
    "tour-search-latest",
    "agencies-list",
];

impl App {
    /// Drops whole groups of cached replies, such as `posts`.
    pub async fn invalidate(&self, prefixes: &[&str]) {
        self.cache.bump_epoch().await;
        for prefix in prefixes {
            self.cache
                .remove_matching(&format!("route:{prefix}:*"))
                .await;
        }
    }

    /// Tours changed. Give `authors` when the tours are being deleted; otherwise they are looked up.
    pub async fn invalidate_tours(&self, ids: &[String], authors: Option<Vec<String>>) {
        if ids.is_empty() {
            return;
        }
        let authors = match authors {
            Some(authors) => authors,
            None => sqlx::query_scalar(
                "select distinct user_id from tour_authors where tour_id = any($1)",
            )
            .bind(ids)
            .fetch_all(&self.db)
            .await
            .unwrap_or_else(|error| {
                tracing::warn!(%error, "tour authors not found, agency pages will age out");
                Vec::new()
            }),
        };
        self.cache.bump_epoch().await;
        let mut keys: Vec<String> = ids.iter().flat_map(|id| tour_keys(id)).collect();
        keys.extend(authors.iter().map(|id| agency_key(id)));
        self.cache.remove_all(&keys).await;
        self.invalidate(&TOUR_LISTS).await;
        self.invalidate(&["home-feed"]).await;
    }

    /// A partner's public details changed. Only the tours that list it show them.
    pub async fn invalidate_partner(&self, id: &str, tours: Option<Vec<String>>) {
        let tours = match tours {
            Some(tours) => tours,
            None => sqlx::query_scalar(
                "select distinct tour_id from tour_itinerary_partners where business_partner_id = $1",
            )
            .bind(id)
            .fetch_all(&self.db)
            .await
            .unwrap_or_default(),
        };
        self.cache.bump_epoch().await;
        let keys: Vec<String> = tours.iter().map(|id| format!("tour:by-id:{id}")).collect();
        self.cache.remove_all(&keys).await;
    }

    /// A seller's profile or approval changed.
    pub async fn invalidate_agency(&self, user: &str) {
        let tours: Vec<String> =
            sqlx::query_scalar("select tour_id from tour_authors where user_id = $1")
                .bind(user)
                .fetch_all(&self.db)
                .await
                .unwrap_or_default();
        self.cache.bump_epoch().await;
        let mut keys = vec![agency_key(user)];
        keys.extend(tours.iter().flat_map(|id| tour_keys(id)));
        self.cache.remove_all(&keys).await;
        self.invalidate(&TOUR_LISTS).await;
    }

    /// A user's row changed. `public` is whether something visitors can see (name, photo, role) did.
    pub async fn invalidate_user(&self, id: &str, public: bool) {
        self.cache.remove(&format!("user:{id}")).await;
        if public {
            self.invalidate_agency(id).await;
            self.invalidate(&["home-feed", "reviews"]).await;
        }
    }
}

/// Some areas clear their lists after any successful write; the others do it themselves.
pub async fn after_write(app: &App, path: &str) {
    if path.starts_with("/api/v1/reviews") {
        app.invalidate(&["reviews", "home-feed"]).await;
    } else if path.starts_with("/api/v1/global/") {
        app.invalidate(catalog::cached_groups(path)).await;
        // Tours show the names of their categories.
        if path.starts_with("/api/v1/global/categories") {
            app.invalidate(&TOUR_LISTS).await;
        }
    }
}

fn tour_keys(id: &str) -> [String; 2] {
    [
        format!("tour:by-id:{id}"),
        format!("route:tour-business:/api/v1/tours/{id}/business"),
    ]
}

fn agency_key(user: &str) -> String {
    format!("route:agency-detail:/api/v1/agencies/{user}")
}
