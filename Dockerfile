# The website (target "web") and the database migrations (target "migrate"). The API is server-rs/Dockerfile.
FROM node:22-slim AS base
WORKDIR /app
COPY package.json ./
COPY shared shared
COPY frontend/package.json frontend/
COPY server/package.json server/

FROM base AS migrate
RUN npm install --legacy-peer-deps --workspace=server --workspace=shared && npm cache clean --force
COPY server/src/db/migrate.ts server/src/db/
COPY server/drizzle server/drizzle
WORKDIR /app/server
# Same as the old deploy: a failed migration changes nothing, is loud in the log, and doesn't stop the site.
CMD ["sh", "-c", "npx tsx src/db/migrate.ts || echo 'MIGRATIONS FAILED: new features that need them will error until fixed'"]

FROM base AS web
RUN npm install --legacy-peer-deps --workspace=frontend --workspace=shared && npm cache clean --force
COPY frontend frontend
# Next.js writes these into the pages, so they must be known while building.
ARG NEXT_PUBLIC_BACKEND_URL
ARG NEXT_PUBLIC_SITE_URL
ARG NEXT_PUBLIC_GOOGLE_CLIENT_ID
ARG NEXT_PUBLIC_FACEBOOK_APP_ID
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY
ARG NEXT_PUBLIC_GA_ID
ARG NEXT_PUBLIC_SENTRY_DSN
WORKDIR /app/frontend
# The running site writes finished pages into .next.
RUN npm run build && rm -rf .next/cache && chown -R node .next
ENV NODE_ENV=production
USER node
EXPOSE 3000
CMD ["npx", "next", "start", "-p", "3000", "-H", "0.0.0.0"]
