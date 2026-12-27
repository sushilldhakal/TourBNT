FROM rust:1.100 AS build
WORKDIR /app
COPY . .
RUN --mount=type=cache,target=/usr/local/cargo/registry --mount=type=cache,target=/app/target \
    cargo build --release --locked && cp target/release/tourbnt-api /tourbnt-api

FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
COPY --from=build /tourbnt-api /usr/local/bin/
USER nobody
EXPOSE 8001
CMD ["tourbnt-api"]
