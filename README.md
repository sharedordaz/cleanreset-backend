# CleanReset Backend

Node.js 22 + TypeScript + Express 5 API backed by PostgreSQL and Prisma. The API uses opaque, revocable bearer tokens (not JWT); only SHA-256 token hashes are persisted.

## Local development

1. Install Node.js 22.12+ and Docker Compose.
2. Copy `.env.example` to `.env` and set a local PostgreSQL connection. `compose.yaml` starts a local PostgreSQL database if desired.
3. Run `npm install`.
4. Run `npm run db:deploy` to apply the checked-in migrations.
5. Run `npm run dev` (API defaults to port 3000).
6. Run `npm test` and `npm run build`.

For a complete local stack, run `docker compose up --build`; the API container applies migrations before start. Do not use the example database password in production. Production must use HTTPS, encrypted database/backups, secret injection, and a shared/proxy-backed login throttle rather than the in-process limiter.

## Integration tests

Run `npm run test:integration` with Docker, or `npm run test:integration:local` on a Unix system with PostgreSQL's `initdb` and `pg_ctl` on your PATH. Run the local command as a non-root user.

Both commands apply migrations to a fresh database. The local runner uses a private Unix socket under `/tmp` and removes the temporary cluster after the suite. The concurrent journal test can produce Prisma uniqueness and write-conflict logs while checking how the API handles competing requests.

## API

All routes are under `/api/v1`. Only register/login are public. Private responses are marked `Cache-Control: no-store`. Dates are strict `YYYY-MM-DD`; the user time zone determines today, while persisted entry dates do not shift on travel.

- `POST /register`, `POST /login`, `POST /logout`
- `GET /me`, `PATCH /me`, `PUT /me/password`, `DELETE /me`
- `GET /daily`, `GET /daily/{date}`, `PUT /daily/{date}`
- `GET /calendar?from=YYYY-MM-DD&to=YYYY-MM-DD`, `GET /stats`, `GET /tools?level=safe`

`PUT /daily/{date}` uses `version: 0` for creation and the returned version for edits. Entries and selected tool associations are written transactionally. A stale request is idempotent when its requested content matches the persisted content; otherwise it returns `409 ENTRY_CONFLICT`.

API contract details: [openapi.yaml](openapi.yaml).
