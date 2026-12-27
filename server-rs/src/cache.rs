//! The Redis cache, shared with the Node API: same keys, same values, same stale-write guard.
//! Redis is only ever a shortcut. When it fails, callers carry on with Postgres.

use std::time::Duration;

use redis::{
    AsyncCommands, Client, RedisResult, Script,
    aio::{ConnectionManager, ConnectionManagerConfig},
};
use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Goes up on every invalidation; see [`Cache::store`].
const EPOCH_KEY: &str = "cache:epoch";

pub struct Cache {
    redis: ConnectionManager,
    store_script: Script,
    hit_script: Script,
}

/// What a lookup found. `epoch` is `None` when Redis did not answer.
#[derive(Debug, Default)]
pub struct Lookup {
    pub value: Option<String>,
    pub epoch: Option<String>,
}

/// A finished reply, as Node's `cacheRoute` stores it.
#[derive(Deserialize, Serialize)]
struct CachedReply {
    status: u16,
    body: Value,
}

impl Cache {
    pub fn new(url: &str) -> anyhow::Result<Self> {
        let config = ConnectionManagerConfig::new()
            .set_connection_timeout(Some(Duration::from_secs(2)))
            .set_response_timeout(Some(Duration::from_secs(1)))
            .set_number_of_retries(1);
        Ok(Self {
            redis: ConnectionManager::new_lazy_with_config(Client::open(url)?, config)?,
            store_script: Script::new(
                "if (redis.call('GET', KEYS[2]) or '0') == ARGV[2] then
                   redis.call('SET', KEYS[1], ARGV[1], 'EX', tonumber(ARGV[3]))
                   return 1
                 end
                 return 0",
            ),
            hit_script: Script::new(
                "local hits = redis.call('INCR', KEYS[1])
                 local ttl = redis.call('PTTL', KEYS[1])
                 if ttl <= 0 then
                   redis.call('PEXPIRE', KEYS[1], tonumber(ARGV[1]))
                   ttl = tonumber(ARGV[1])
                 end
                 return { hits, ttl }",
            ),
        })
    }

    pub async fn lookup(&self, key: &str) -> Lookup {
        let found: RedisResult<(Option<String>, Option<String>)> =
            self.redis.clone().mget((key, EPOCH_KEY)).await;
        match found {
            Ok((value, epoch)) => Lookup {
                value,
                epoch: Some(epoch.unwrap_or_else(|| "0".to_owned())),
            },
            Err(error) => {
                tracing::warn!(%error, key, "cache lookup failed, using Postgres");
                Lookup::default()
            }
        }
    }

    /// Stores `value` unless something was invalidated since `epoch` was read. Otherwise a slow request
    /// could put an old answer back after the write that replaced it.
    pub async fn store(&self, key: &str, value: &str, ttl_seconds: u32, epoch: Option<&str>) {
        let Some(epoch) = epoch else { return };
        let stored: RedisResult<i64> = self
            .store_script
            .key(key)
            .key(EPOCH_KEY)
            .arg(value)
            .arg(epoch)
            .arg(ttl_seconds)
            .invoke_async(&mut self.redis.clone())
            .await;
        if let Err(error) = stored {
            tracing::warn!(%error, key, "cache write failed");
        }
    }

    /// The JSON text of a cached 200 reply, and the epoch to pass to [`Cache::store_reply`].
    pub async fn reply(&self, key: &str) -> Lookup {
        let found = self.lookup(key).await;
        let value = found
            .value
            .and_then(|text| serde_json::from_str::<CachedReply>(&text).ok())
            .filter(|reply| reply.status == 200)
            .map(|reply| match reply.body {
                Value::String(text) => text,
                other => other.to_string(),
            });
        Lookup {
            value,
            epoch: found.epoch,
        }
    }

    pub async fn store_reply(
        &self,
        key: &str,
        body: String,
        ttl_seconds: u32,
        epoch: Option<&str>,
    ) {
        let reply = CachedReply {
            status: 200,
            body: Value::String(body),
        };
        match serde_json::to_string(&reply) {
            Ok(text) => self.store(key, &text, ttl_seconds, epoch).await,
            Err(error) => tracing::warn!(%error, key, "cache entry could not be written as JSON"),
        }
    }

    /// Takes a short lock so only one request rebuilds an expired entry. Also true when Redis is down:
    /// then there is nothing to wait for.
    pub async fn try_lock(&self, key: &str, ttl_seconds: u32) -> bool {
        let taken: RedisResult<Option<String>> = redis::cmd("SET")
            .arg(key)
            .arg("1")
            .arg("EX")
            .arg(ttl_seconds)
            .arg("NX")
            .query_async(&mut self.redis.clone())
            .await;
        taken.map_or(true, |reply| reply.is_some())
    }

    pub async fn remove(&self, key: &str) {
        let removed: RedisResult<()> = self.redis.clone().del(key).await;
        if let Err(error) = removed {
            tracing::warn!(%error, key, "cache removal failed");
        }
    }

    /// Stores `value` whatever was invalidated meanwhile.
    pub async fn set(&self, key: &str, value: &str, ttl_seconds: u64) {
        let stored: RedisResult<()> = self.redis.clone().set_ex(key, value, ttl_seconds).await;
        if let Err(error) = stored {
            tracing::warn!(%error, key, "cache write failed");
        }
    }

    pub async fn bump_epoch(&self) {
        let bumped: RedisResult<i64> = self.redis.clone().incr(EPOCH_KEY, 1).await;
        if let Err(error) = bumped {
            tracing::warn!(%error, "cache epoch not raised");
        }
    }

    pub async fn remove_all(&self, keys: &[String]) {
        if keys.is_empty() {
            return;
        }
        let removed: RedisResult<()> = self.redis.clone().unlink(keys).await;
        if let Err(error) = removed {
            tracing::warn!(%error, "cache removal failed");
        }
    }

    /// Removes every key matching `pattern`, in steps that don't block Redis.
    pub async fn remove_matching(&self, pattern: &str) {
        let mut cursor = 0_u64;
        loop {
            let step: RedisResult<(u64, Vec<String>)> = redis::cmd("SCAN")
                .arg(cursor)
                .arg("MATCH")
                .arg(pattern)
                .arg("COUNT")
                .arg(200)
                .query_async(&mut self.redis.clone())
                .await;
            let (next, keys) = match step {
                Ok(step) => step,
                Err(error) => {
                    tracing::warn!(%error, pattern, "cache removal failed");
                    return;
                }
            };
            self.remove_all(&keys).await;
            if next == 0 {
                return;
            }
            cursor = next;
        }
    }

    /// Counts one request against `key`: how many so far, and the milliseconds until the count restarts.
    pub async fn count_hit(&self, key: &str, window: Duration) -> RedisResult<(i64, i64)> {
        self.hit_script
            .key(key)
            .arg(window.as_millis().to_string())
            .invoke_async(&mut self.redis.clone())
            .await
    }

    /// Adds a tour view, saved later by [`crate::jobs`].
    pub async fn buffer_view(&self, tour_id: &str) -> RedisResult<()> {
        redis::pipe()
            .incr(format!("tour:views:pending:{tour_id}"), 1)
            .ignore()
            .sadd("tour:views:dirty", tour_id)
            .ignore()
            .query_async(&mut self.redis.clone())
            .await
    }

    /// The views counted since the last call, by tour.
    pub async fn take_views(&self) -> RedisResult<Vec<(String, i64)>> {
        let mut redis = self.redis.clone();
        let tours: Vec<String> = redis.smembers("tour:views:dirty").await?;
        if tours.is_empty() {
            return Ok(Vec::new());
        }
        // Off the list first: a view that comes in now puts its tour back on it.
        let mut commands = redis::pipe();
        commands.srem("tour:views:dirty", &tours).ignore();
        for tour in &tours {
            commands.getset(format!("tour:views:pending:{tour}"), 0);
        }
        let counts: Vec<Option<i64>> = commands.query_async(&mut redis).await?;
        let views = tours.into_iter().zip(counts);
        Ok(views
            .filter_map(|(tour, count)| Some((tour, count.filter(|count| *count > 0)?)))
            .collect())
    }

    /// Puts views back that could not be saved.
    pub async fn return_views(&self, views: &[(String, i64)]) -> RedisResult<()> {
        let mut commands = redis::pipe();
        for (tour, count) in views {
            commands
                .incr(format!("tour:views:pending:{tour}"), *count)
                .ignore()
                .sadd("tour:views:dirty", tour)
                .ignore();
        }
        commands.query_async(&mut self.redis.clone()).await
    }

    pub async fn is_up(&self) -> bool {
        let answer: RedisResult<String> = redis::cmd("PING")
            .query_async(&mut self.redis.clone())
            .await;
        answer.is_ok_and(|text| text == "PONG")
    }
}
