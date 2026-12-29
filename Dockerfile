# The database migrations. The API is server-rs/Dockerfile; the website is static files on Cloudflare.
FROM node:22-slim
WORKDIR /app
COPY package.json ./
COPY shared shared
COPY frontend/package.json frontend/
COPY server/package.json server/
RUN npm install --legacy-peer-deps --workspace=server --workspace=shared && npm cache clean --force
COPY server/src/db/migrate.ts server/src/db/
COPY server/drizzle server/drizzle
WORKDIR /app/server
# Same as the old deploy: a failed migration changes nothing, is loud in the log, and doesn't stop the site.
CMD ["sh", "-c", "npx tsx src/db/migrate.ts || echo 'MIGRATIONS FAILED: new features that need them will error until fixed'"]
