# TourBNT API in Rust

Every route and all middleware of the Node API (`server/`), on the same Postgres database, Redis and
environment variables. Nothing is passed on to Node. To go back, point the proxy at Node again.

## Run it in Dokploy

1. Copy production's `server/.env` to `/etc/dokploy/tourbnt-api.env` on the server (owner root, mode 600).
2. Create a service of type **Docker Compose** from this repository; the file is `docker-compose.yml`.
3. Deploy. Database migrations run first; if they fail, the log says `MIGRATIONS FAILED` and the API still starts.

A push to `main` that changes `server-rs`, `server/drizzle`, `docker-compose.yml` or `Dockerfile` deploys it again,
through a GitHub webhook.

It listens on `127.0.0.1:8002`. nginx sends `tourbnt.com/api/` and `/api-docs` there, with the Node API on 8000
as backup. The website is not here: `.github/workflows/website.yml` publishes it to Cloudflare as static files.

Don't publish the API's port. It believes the visitor address that the proxy sends, and a request without
one counts as the website's own server and has no rate limit.

## Settings

The ones in `server/.env.example`, plus:

| Name | Default |
|---|---|
| `RUST_API_HOST` | `127.0.0.1`; `0.0.0.0` in a container |
| `RUST_API_PORT` | `8001` |
| `SENTRY_DSN` | off |

`DB_RLS` is ignored: row level security is not switched on per request here.

## Checks

```bash
cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
```

`tests/compare-writes.mjs` sends about 3,000 requests to both servers, each with its own copy of a throwaway
database loaded with `tests/seed.sql`, and compares replies, every table, emails and uploaded files.
`tests/compare-with-node.mjs` does it for public pages, with both servers on one database and one Redis.

`tests/bug-fixes.mjs` checks bugs that both APIs once had. `RUST_URL` can be either API.

Not covered by them: currency rates, Turnstile, a successful Google or Facebook sign-in, a successful answer
from an AI provider, and Sentry.

## Different from Node on purpose

Node has since got most of these fixes too; what is left is mainly the form of a few replies.

Replies to bad input:

- A database error says "Internal Server Error"; Node puts the SQL in the reply. A duplicate is 409, not 500.
- The same query parameter twice (`?a=1&a=2`) or with brackets is 400.
- An origin that is not allowed gets 403, not 500. An unknown route is 404 even without a login.
- Wrong upload type 400 and too large 413, not 500. A gallery upload is at most 110 MB in total.
- Dates and numbers that can't be read are 400 in partner, tour and ad forms, where Node stored something else
  or failed. Partner inventory is at most 2 years, capacities are whole numbers.
- The default commission can't be set to nothing; Node made it 0 %.
- A tour's `paymentOptions` keeps only known fields.
- Paths are case-sensitive.
- A value the database refuses (missing, too long, unreadable) is 400, not 500.

Behaviour:

- Creating a tour whose itinerary names an unknown business leaves nothing behind.
- The login limit message shows the real limit. Email links use the first address in `FRONTEND_DOMAIN`.
- `/posts/user/{id}` is 404 (it never worked). Category `/preferences` can be reached.
- `/monitoring` shows full paths; the numbers are for this process and the last hour.
- `/debug/routes` is gone.
- Prices are whole cents and never negative.
- A booking that is cancelled, refunded or marked unpaid leaves a payout that hasn't been sent yet.
- A rejected business can't lift its own rejection with a withdrawal explanation.
- An email link only works while the account still has the address it was sent to.
- A conversation shows its newest 200 messages; Node shows the oldest.
- The calendar shows repeating tours however long ago they started; Node stops after 120 departures.
- A tour review that is not approved is only for its writer, the tour's authors and admins.
- Email addresses of tour authors and of category and destination creators are not sent.
- `%` and `_` in a search are ordinary letters. Lists have a fixed order, so pages don't repeat rows.
- A rejected seller without a reason counts as rejected. An admin can't set a password under 6 characters.

## Kept on purpose

- Sellers may mark bookings of their own tours as paid.
- Any signed-in user can read a business's unit types.
- A newsletter stops halfway when the server restarts.
