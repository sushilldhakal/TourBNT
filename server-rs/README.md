# TourBnT API in Rust

The only TourBnT API. It replaced the Node one, whose code was removed in December 2026 and is in git history before
that. No part of it needs Node.

To run it for development: `npm run dev:server` in the project's root, with the settings in `server-rs/.env`.

## Run it in Dokploy

1. Put the production settings in `/etc/dokploy/tourbnt-api.env` on the server (owner root, mode 600).
2. Create a service of type **Docker Compose** from this repository; the file is `docker-compose.yml`.
3. Deploy. Missing database migrations run as the API starts; if one fails, the log says `MIGRATIONS FAILED` and the
   API still starts.

A push to `main` that changes `server-rs` or `docker-compose.yml` deploys it again,
through a GitHub webhook.

It listens on `127.0.0.1:8002`. nginx sends `tourbnt.com/api/` and `/api-docs` there. An older copy of
this server on 8001 answers only while Dokploy restarts the new one. The website is not here: `.github/workflows/website.yml` publishes it to Cloudflare as static files.

Don't publish the API's port. It believes the visitor address that the proxy sends, and a request without
one counts as the website's own server and has no rate limit.

## Database

Postgres, through SQLx. To change the tables, add the next numbered SQL file to `migrations/`. Never edit a file that
has run: the server refuses to go on. A database that Drizzle set up before December 2026 is recognised, and nothing
that already ran is run again.

An admin account: `ADMIN_EMAIL=... ADMIN_PASSWORD=... tourbnt-api create-admin`.

## Settings

The ones in `.env.example`, plus:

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

`tests/bug_fixes.rs` checks fixed bugs against a running API (`RUST_URL`) on a throwaway database (`RUST_DB`) loaded
with `tests/seed.sql`: `cargo test --test bug_fixes -- --ignored`, with the API's `JWT_SECRET`.
The API itself needs `MAIN_ADMIN_ID=cmp-admin` for it.

Not covered: currency rates, Turnstile, a successful Google or Facebook sign-in, a successful answer
from an AI provider, and Sentry.

## Different from the old Node API on purpose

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
