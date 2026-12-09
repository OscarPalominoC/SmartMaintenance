# Deployment guide (C-21)

SmartMaintenance runs on a VPS with Docker under a sub-path (`https://www.example.com/smartmaintenance`). Two containers listen only on loopback: the backend API on `127.0.0.1:8005` and the frontend (React on nginx) on `127.0.0.1:5178`. The reverse proxy on the VPS handles HTTPS.

## 1. Prerequisites on the VPS

- Docker Engine and the Compose plugin.
- Ports 80 and 443 open. Ports 8005, 5178 and the database port must **not** be open to the internet: compose already publishes them only on `127.0.0.1`.
- A DNS record for the domain pointing to the VPS.

## 2. First deployment

```bash
git clone <repo> /opt/smartmaintenance && cd /opt/smartmaintenance
cp .env.example .env    # edit: POSTGRES_PASSWORD, JWT_SECRET_KEY (32+ characters), SMTP_*
```

Set these variables in `.env` for the sub-path:

| Variable | Value |
|---|---|
| `PUBLIC_BASE_PATH` | `/smartmaintenance/` (it is baked in when the image is built: rebuild after changing it) |
| `ROOT_PATH` | `/smartmaintenance` |
| `CORS_ORIGINS` | `https://www.example.com` |
| `PUBLIC_APP_URL` | `https://www.example.com/smartmaintenance` (links in the emails) |
| `ALERT_EMAIL_HOUR_UTC` | e.g. `11` (06:00 in Colombia), or leave it empty and use cron with `python -m app.jobs.daily_alerts` |

```bash
docker compose up -d --build
curl -fsS http://127.0.0.1:8005/health/ready   # backend
curl -fsS http://127.0.0.1:5178/healthz        # frontend
```

On startup the image runs `alembic upgrade head`.

## 3. HTTPS with the reverse proxy

Pick **one** option:

- **Caddy** (recommended: issues and renews the Let's Encrypt certificate by itself): copy `deploy/Caddyfile` to `/etc/caddy/Caddyfile`, replace `www.example.com` and run `sudo systemctl reload caddy`.
- **Nginx**: copy `deploy/nginx/smartmaintenance.conf` to `/etc/nginx/sites-available/`, get the certificate with `sudo certbot certonly --nginx -d www.example.com`, enable the site and run `sudo nginx -t && sudo systemctl reload nginx`.

Both configurations:

- redirect HTTP to HTTPS and send HSTS (`max-age=31536000`);
- send `/smartmaintenance/api/` to the backend (`127.0.0.1:8005`, prefix stripped) and the rest of `/smartmaintenance/` to the frontend (`127.0.0.1:5178`, prefix kept: the build lives there);
- expose `/smartmaintenance/health/ready` for the uptime monitor;
- overwrite `X-Forwarded-*`.

Uvicorn trusts those headers only from `FORWARDED_ALLOW_IPS` (the Docker gateway). That way the audit log and the rate limits see the real client IP.

To check, run `curl -I https://www.example.com/smartmaintenance/health/ready`. You should get `200` with the `Strict-Transport-Security` header.

## 3b. Public demo accounts (optional)

For client demos the sign-in page can list one login per role of a fictitious company
(`Metalmecánica Demo S.A.S.`, accounts `*@demo.example.com`). It is off by default.

1. Set `DEMO_PASSWORD` in `.env` (8+ characters; it is shown publicly, never reuse a real one) and run `docker compose up -d`.
2. Create the demo: `docker compose exec backend python -m app.jobs.demo`.
3. Restore it every night, because visitors may change the passwords or deactivate users. In the host crontab:
   `0 6 * * * cd /opt/smartmaintenance && docker compose exec -T backend python -m app.jobs.demo`

The command never drops data and never touches other companies: the first run creates the demo
company with sample equipment, a preventive plan, open work orders and incidents; later runs only
put the demo logins back (password, active, role). Data that visitors add stays until you remove it.
To turn the demo off, empty `DEMO_PASSWORD` and run `docker compose up -d`: the panel disappears.

## 4. Updates

1. Take a manual **snapshot** of the VPS in Hostinger and run `deploy/backup.sh`.
2. `git pull && docker compose up -d --build`. The migrations run when the app starts. If the schema does not match, the app refuses to start.
3. Check `/health/ready` and sign in.

## 5. Backups

`deploy/backup.sh` saves the following to `BACKUP_DIR` (default `/var/backups/smartmaintenance`, mode 700):

- the database (`pg_dump --format=custom`);
- the evidence photos and selfies (volume `evidence_data`);
- the reports (volume `exports_data`);
- a `SHA256SUMS` file.

It deletes copies older than `RETENTION_DAYS` (default 56 days, so 8 weekly copies).

Weekly cron job (Sunday 03:00):

```cron
0 3 * * 0 /opt/smartmaintenance/deploy/backup.sh >> /var/log/smartmaintenance-backup.log 2>&1
```

Accepted RPO: 7 days (risk R-08). Also keep Hostinger's weekly snapshot and copy `BACKUP_DIR` **off the VPS**, for example with `rclone` or `scp` to another machine: a backup on the same disk does not survive the loss of the server.

## 6. Restore

```bash
deploy/restore.sh 20261209-030000     # the stamp of the files in BACKUP_DIR
```

The script:

1. Checks the checksums and refuses to continue if any file is corrupt.
2. Asks you to type `RESTORE`.
3. Stops the app.
4. Runs `pg_restore --clean --if-exists` and replaces the volume contents.
5. Starts the app again; the migrations bring an older backup up to the current schema.

Take a snapshot before restoring in production.

**Rehearsal on 09/12/2026.** The rehearsal ran on a throwaway stack with only the database (`COMPOSE_PROJECT=smrehearsal`, `START_APP=0`, `CONFIRM=RESTORE`), in these steps:

1. Migrations up to 0006, one company and one photo.
2. Backup.
3. The company and the photo were deleted.
4. Restore.

Results:

- The company and the photo came back and the schema stayed at revision 0006.
- With a corrupted archive, the restore stopped at the checksum check without touching anything.

Repeat the rehearsal on the VPS every quarter, using the same variables.

## 7. Uptime monitor

Set up an external monitor, for example UptimeRobot or Better Stack (free tier). It should run a `GET https://www.example.com/smartmaintenance/health/ready` every 5 minutes and alert by email. That endpoint checks the database. `/health/live` only shows that the process is up.

## 8. CI

`.github/workflows/ci.yml` runs on every pull request and on every push to `main`. Its jobs:

| Job | What it runs |
|---|---|
| backend | ruff, mypy (with the debt list in `backend/pyproject.toml`, which can only shrink), bandit, pip-audit and pytest, including the migration tests against a PostgreSQL 17 service |
| frontend | `npm audit --omit=dev --audit-level=high`, tsc, vitest and build |
| image | `docker build` with `PUBLIC_BASE_PATH=/smartmaintenance/` |

To make CI mandatory, open GitHub > Settings > Branches > rule for `main`. Enable "Require status checks to pass" with `backend`, `frontend` and `image`, plus "Require a pull request before merging".

Pending:

- The OpenAPI contract check arrives with C-11.
- `frontend/package-lock.json` is ignored by git. Committing it would make `npm ci` and the audit reproducible.
