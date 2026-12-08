#!/usr/bin/env bash
# End-to-end check of the `default-no-db` Compose path against a throwaway
# Postgres that is not part of the Compose project, requires TLS, and where the
# app role is not a superuser. Publishes no host ports. The containers do not use
# ./.env, and an existing one is left unchanged.
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
ID="hopp-extdb-$$"
DB="$ID-db"
APP="$ID-aio"
TMP=$(mktemp -d)
CREATED_ENV=false

cat >"$TMP/override.yml" <<YAML
services:
  hoppscotch-aio-no-db:
    container_name: $APP
    env_file: !override ["$TMP/env"]
    ports: !override []
  hoppscotch-migrate-external:
    env_file: !override ["$TMP/env"]
networks:
  default:
    name: $ID
    external: true
YAML

# The base file declares `env_file: ./.env`; it is replaced by the override.
compose() {
  docker compose -p "$ID" --project-directory "$ROOT" \
    -f "$ROOT/docker-compose.yml" -f "$TMP/override.yml" \
    --profile default-no-db "$@"
}

cleanup() {
  compose down --rmi local >/dev/null 2>&1 || true
  docker rm -fv "$DB" >/dev/null 2>&1 || true
  docker network rm "$ID" >/dev/null 2>&1 || true
  rm -rf "$TMP"
  if [ "$CREATED_ENV" = true ]; then rm -f "$ROOT/.env"; fi
}
trap cleanup EXIT

fail() {
  echo "FAIL: $*" >&2
  compose logs --tail 40 >&2 || true
  exit 1
}

write_env() { # $1 = DATABASE_URL, $2 = DATA_ENCRYPTION_KEY
  grep -vE '^(DATABASE_URL|DATA_ENCRYPTION_KEY)=' "$ROOT/.env.example" >"$TMP/env"
  printf 'DATABASE_URL=%s\nDATA_ENCRYPTION_KEY=%s\n' "$1" "${2-0123456789abcdef0123456789abcdef}" >>"$TMP/env"
}

psql_db() { docker exec "$DB" psql -U postgres -d hoppscotch -tAc "$1"; }

wait_healthy() {
  for _ in $(seq 90); do
    # The app restarts itself once on first boot, so require a stable result.
    if docker exec "$APP" curl -fs http://localhost:3170/health >/dev/null 2>&1; then
      sleep 8
      docker exec "$APP" curl -fs http://localhost:3170/health >/dev/null 2>&1 && return 0
    fi
    sleep 2
  done
  fail "app did not become healthy"
}

expect_rejected() { # $1 = expected message, rest = write_env arguments
  local expected=$1 out
  shift
  write_env "$@"
  if out=$(compose run --rm -T hoppscotch-migrate-external 2>&1); then
    fail "preflight accepted a config that should fail: $expected"
  fi
  grep -qF -- "$expected" <<<"$out" || fail "expected '$expected', got: $out"
  grep -qF 's3cretpass' <<<"$out" && fail "password leaked into output"
  echo "ok - rejects: $expected"
}

GOOD="postgresql://hopp:s3cretpass@$DB:5432/hoppscotch?sslmode=require"

docker network create "$ID" >/dev/null
docker run -d --name "$DB" --network "$ID" -e POSTGRES_PASSWORD=adminpass postgres:15 \
  -c ssl=on \
  -c ssl_cert_file=/etc/ssl/certs/ssl-cert-snakeoil.pem \
  -c ssl_key_file=/etc/ssl/private/ssl-cert-snakeoil.key >/dev/null
# -h 127.0.0.1 skips the temporary socket-only server used during initdb
for _ in $(seq 60); do
  docker exec "$DB" pg_isready -h 127.0.0.1 -U postgres >/dev/null 2>&1 && break
  sleep 1
done
docker exec "$DB" psql -U postgres -qc "CREATE ROLE hopp LOGIN PASSWORD 's3cretpass'" \
  -c "CREATE DATABASE hoppscotch OWNER hopp"
# Refuse non-TLS connections over the network
docker exec "$DB" sh -c 'printf "local all all trust\nhostssl all all all scram-sha-256\n" >"$PGDATA/pg_hba.conf"'
docker exec "$DB" psql -U postgres -qc "SELECT pg_reload_conf()" >/dev/null

write_env "$GOOD"
# The frontend build reads VITE_* values from ./.env in the build context
if [ ! -f "$ROOT/.env" ]; then
  cp "$ROOT/.env.example" "$ROOT/.env"
  CREATED_ENV=true
fi
compose build

services=$(compose config --services | sort | tr '\n' ' ')
[ "$services" = "hoppscotch-aio-no-db hoppscotch-migrate-external " ] ||
  fail "unexpected services in default-no-db: $services"

expect_rejected 'points to "hoppscotch-db"' "postgresql://u:s3cretpass@hoppscotch-db:5432/hoppscotch"
expect_rejected 'points to "localhost"' "postgresql://u:s3cretpass@localhost:5432/hoppscotch"
expect_rejected 'MILLISECONDS' "$GOOD&connect_timeout=300"
expect_rejected 'Only the "public" schema' "$GOOD&schema=hopp"
expect_rejected 'exactly 32 characters' "$GOOD" "too-short"
expect_rejected 'db-preflight: ERROR' "${GOOD/s3cretpass/wrongpass}"
expect_rejected 'sslmode=require' "${GOOD%\?*}" # TLS-only server, no sslmode

# A failing preflight must keep the app from starting
write_env "${GOOD/s3cretpass/wrongpass}"
compose up -d >/dev/null 2>&1 && fail "'up' succeeded with bad credentials"
[ "$(docker inspect -f '{{.State.Running}}' "$APP" 2>/dev/null || echo false)" = false ] ||
  fail "app started although the preflight failed"
[ "$(psql_db "SELECT to_regclass('public._prisma_migrations') IS NULL")" = t ] ||
  fail "database was modified by a failing preflight"
echo "ok - failed preflight blocks the app"

write_env "$GOOD"
compose up -d
wait_healthy
expected=$(find "$ROOT/packages/hoppscotch-backend/prisma/migrations" -name migration.sql | wc -l)
applied=$(psql_db 'SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL')
[ "$applied" -eq "$expected" ] || fail "applied $applied of $expected migrations"
for port in 3000 3100; do
  docker exec "$APP" curl -fs -o /dev/null "http://localhost:$port" || fail "port $port not serving"
done
echo "ok - fresh deployment: $applied migrations, app healthy"

secret_before=$(psql_db "SELECT value FROM \"InfraConfig\" WHERE name = 'JWT_SECRET'")
[ -n "$secret_before" ] || fail "InfraConfig was not populated"
compose down >/dev/null 2>&1
compose up -d
wait_healthy
[ "$(psql_db "SELECT value FROM \"InfraConfig\" WHERE name = 'JWT_SECRET'")" = "$secret_before" ] ||
  fail "settings changed across redeploy"
echo "ok - redeploy is idempotent and keeps data"

echo "PASS"
