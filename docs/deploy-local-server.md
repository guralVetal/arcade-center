# Deploying to a local (LAN) server

Production stack: `docker-compose.prod.yml` — Postgres, one-shot `migrate` + `seed` jobs, backend (Node, prod build),
scraper (Node + headless Chrome), frontend (static bundle in nginx, proxies `/api` and `/uploads` to backend),
and Caddy in front on port 80.

## Server prerequisites

- Docker Engine + Docker Compose v2, with the Docker service enabled on boot (`sudo systemctl enable docker`) —
  all containers use `restart: always`, so the app comes back after a reboot.
- Port 80 free on the server (and 443 if you later switch to a public domain).
- `pnpm` is optional: the `pnpm *:prod` scripts are just shortcuts for the `docker compose` commands shown below.

## First deploy

1. Get the code onto the server:

   ```bash
   git clone <repo-url> my-mono-app && cd my-mono-app
   ```

2. Copy the secrets that are not in git (from the dev machine):

   ```bash
   scp .env.prod <server>:~/my-mono-app/.env.prod
   scp secrets/firebase-service-account.json <server>:~/my-mono-app/secrets/
   ```

   No `.env.prod` yet? Create one from the template: `cp .env.prod.example .env.prod` and fill it in.
   Set `DB_PASSWORD` **before the first start** (`openssl rand -hex 24`) — Postgres only reads it when the
   `pgdata` volume is created; changing it later requires `ALTER USER` inside the DB.

3. Start:

   ```bash
   pnpm start:prod
   # or: docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --build
   ```

   The first build takes several minutes (Chrome for Puppeteer is downloaded into the scraper image).

4. Open `http://<server-ip-or-hostname>/`.

5. **Firebase:** Firebase Console → Authentication → Settings → Authorized domains → add the server's hostname
   (or IP). Without it, Google sign-in fails with `auth/unauthorized-domain`.

6. Sign in with the `ADMIN_EMAIL` account. On sign-in the backend grants that user the admin role
   if they have no role yet, so the Admin menu appears right away. If the user already had another
   role, re-run the seed to force the admin role back:

   ```bash
   docker compose --env-file .env.prod -f docker-compose.prod.yml up seed
   ```

## Alternative: build here, run on another machine (no source, no build there)

Both machines must have the same CPU architecture (`uname -m` → `x86_64`); Puppeteer ships no Linux arm64 Chrome.

On the build machine:

```bash
docker compose --env-file .env.prod -f docker-compose.prod.yml build   # VITE_* are baked in here
docker pull postgres:16-alpine && docker pull caddy:2-alpine
docker save mma-prod-backend mma-prod-scraper mma-prod-frontend mma-prod-tools \
  postgres:16-alpine caddy:2-alpine | gzip > mma-images.tar.gz          # ~1 GB
scp mma-images.tar.gz docker-compose.prod.yml Caddyfile .env.prod <server>:~/my-mono-app/
scp secrets/firebase-service-account.json <server>:~/my-mono-app/secrets/
```

On the target machine (`~/my-mono-app` holds only those files):

```bash
docker load -i mma-images.tar.gz
docker compose --env-file .env.prod -f docker-compose.prod.yml up -d --no-build
```

To update: rebuild, `docker save` again (only the `mma-prod-*` images are needed), copy, `docker load`, and run
the same `up -d --no-build` — containers whose image changed are recreated, data volumes stay.

## Moving data from the dev machine

The prod stack keeps the `mma-*` container names, so `scripts/db-sync.sh` works against the server
(SSH alias in `~/.ssh/config`, see [db-sync.md](db-sync.md)):

```bash
pnpm db:push <server-alias>   # dev DB → server (backs up the server DB first)
pnpm db:pull <server-alias>   # server DB → dev
```

Uploaded avatars live in the `uploads` Docker volume on the server and are not synced.

## Updating

```bash
git pull
pnpm start:prod      # rebuilds images, runs pending migrations, restarts changed containers
```

`VITE_*` values are baked into the frontend bundle at build time — after changing them, run `pnpm start:prod` again.

## Day-to-day

| Task | Command |
|---|---|
| Logs (all services) | `pnpm logs:prod` |
| Logs (one service) | `docker compose --env-file .env.prod -f docker-compose.prod.yml logs -f backend` |
| Status | `docker compose --env-file .env.prod -f docker-compose.prod.yml ps -a` |
| Stop (data kept) | `pnpm stop:prod` |
| DB backup | `pnpm db:backup` (on the server) |

Never add `-v` to `down` unless you mean to delete the database and uploaded avatars.

## Switching to a public domain with HTTPS

Point a DNS record at the server, open ports 80/443, and set in `.env.prod`:

```env
DOMAIN=app.example.com
ACME_EMAIL=you@example.com
```

Then `pnpm start:prod`. Caddy obtains and renews the Let's Encrypt certificate automatically.
Add the domain to Firebase authorized domains as well.
