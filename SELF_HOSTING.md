# Self-hosting with Docker Compose

| Goal                                      | Command                                                  |
| ----------------------------------------- | -------------------------------------------------------- |
| Local / evaluation, bundled Postgres      | `docker compose --profile default up -d --build`         |
| Your own Postgres (production style)      | `docker compose --profile default-no-db up -d --build`   |

Both read `./.env` (start from `.env.example`) and apply database migrations
before the app starts. Use one profile at a time. `.env` is needed to build the
image as well as to run it: keep the `VITE_*` entries from the example.

**The bundled database is not durable storage.** It has no named volume, so
`docker compose down` followed by `up` starts with an empty database (the old
data is left in an orphaned anonymous volume). Use `stop` / `start` to keep it,
or use an external database.

The `backend`, `app`, `admin` and `just-backend` profiles run split services and
**always start the bundled database** (published on port 5432 with a well-known
password). They are not a supported external-database path.

**The `deprecated` profile is broken.** Its three images (`hoppscotch-old-*`)
fail to build, and it has no migration service. Use `default` or `default-no-db`.

## External database

### 1. Prepare Postgres

Create a database and a role that owns it. Superuser is not needed. The
migrations create the `pg_trgm` extension, which a database owner may do on
PostgreSQL 13+ (some providers require allow-listing it first).

```sql
CREATE ROLE hoppscotch LOGIN PASSWORD 'change-me';
CREATE DATABASE hoppscotch OWNER hoppscotch;
```

### 2. Edit `.env`

```sh
DATABASE_URL=postgresql://hoppscotch:change-me@db.example.com:5432/hoppscotch?sslmode=require
DATA_ENCRYPTION_KEY=<your own 32 characters, e.g. from: openssl rand -hex 16>
```

Also set the `VITE_*` URLs and `WHITELISTED_ORIGINS` to your public addresses.

- **Back up `DATA_ENCRYPTION_KEY`.** Changing or losing it makes the encrypted
  settings in the database unreadable.
- **Host:** `localhost` means the container itself. For a database on the Docker
  host use `host.docker.internal` (on Linux Engine, also add
  `extra_hosts: ["host.docker.internal:host-gateway"]` to both `default-no-db`
  services).
- **Password:** percent-encode URL characters (`@` is `%40`, `#` is `%23`,
  `$` is `%24`).
- **TLS:** add `?sslmode=require` if the server requires TLS. The backend
  encrypts but does **not** verify the certificate in this mode.
- **Do not set** `connect_timeout` below 1000 (the backend reads milliseconds,
  the migration tool reads seconds) or `schema` other than `public`.
- **Pooling:** use a direct or session-mode connection. Prisma migrations are
  not reliable through a transaction-mode pooler (for example PgBouncer).

### 3. Start

```sh
docker compose --profile default-no-db up -d --build
```

`hoppscotch-migrate-external` checks the settings and the connection, runs
`prisma migrate deploy`, and exits. The app starts only if it succeeds. On a
first start the app restarts itself once after writing its initial settings.

```sh
docker compose --profile default-no-db logs hoppscotch-migrate-external
curl http://localhost:3170/health   # reports database status
```

(With `ENABLE_SUBPATH_BASED_ACCESS=true` use `http://localhost:3080/backend/health`.)

### Upgrading

Migrations are applied automatically and are not reversible. Take a database
backup first, then stop the app so the old version is not running against the
new schema:

```sh
docker compose --profile default-no-db down
git pull
docker compose --profile default-no-db up -d --build
```

To run only the check and migrations (for example as a separate release step):

```sh
docker compose --profile default-no-db build
docker compose --profile default-no-db run --rm hoppscotch-migrate-external
```

If a migration fails part way, later runs stop with error `P3009`. Restore the
backup, or repair the database and record the outcome with
`prisma migrate resolve` (see Prisma's documentation).

### Limits

- Run a single app instance. Real-time subscriptions are held in process memory.
- Compose publishes plain HTTP ports. Put a TLS reverse proxy in front.

## Verifying changes to this setup

`scripts/test-external-db.sh` builds the image, starts a throwaway TLS-only
Postgres, and exercises the `default-no-db` path end to end. It needs only
Docker with Compose 2.24.4+. It leaves an existing `.env` unchanged, and creates a
temporary one for the image build if there is none.
