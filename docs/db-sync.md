# DB Sync — Runbook

Tool: `scripts/db-sync.sh` (also `pnpm db:pull` / `pnpm db:push` / `pnpm db:backup` / `pnpm db:list-backups` / `pnpm db:restore`).

## Prerequisites

- Local Docker running with the project's compose stack: `docker compose up -d postgres`.
- An SSH alias for the other machine in `~/.ssh/config`. Example:

  ```
  Host laptop-home
      HostName laptop-home.tailnet-XXXX.ts.net
      User vitalii
      IdentityFile ~/.ssh/id_ed25519
  ```

- The other machine has the same project running, with the `postgres` service (and `backend` / `scraper` as needed) up. Containers are found by their compose service label, not by name. If more than one copy of the project runs on the remote host, set `DB_SYNC_REMOTE_PROJECT` to its compose project name (by default, its folder name).
- Both machines run the same major version of PostgreSQL (16.x). Mismatch aborts unless you pass `--force` (and is likely to fail at restore — the safeguard exists for a reason).

## Common operations

```bash
pnpm db:pull laptop-home          # remote → local
pnpm db:push laptop-home          # local → remote
pnpm db:backup                    # snapshot local DB to .db-sync-backups/
pnpm db:list-backups              # newest first
pnpm db:restore .db-sync-backups/pre-pull-20260502-143055.dump
```

`--force` is accepted by `pull` and `push` to bypass the version check.

## What the script does

For both `pull` and `push`:

1. Pre-flight: SSH reachable, the `postgres` service running on both sides, Postgres major versions match, target volume has enough free space.
2. Stops the target's `backend` and `scraper` (locally via `docker compose stop`, remotely via `docker stop` on the containers of those services).
3. Dumps the target DB to a backup file (local: `.db-sync-backups/`, remote: `~/.db-sync-backups/`). Keeps the latest 5 per side.
4. Drops and recreates the target DB.
5. Streams `pg_dump -Fc` from the source over an SSH pipe directly into `pg_restore` on the target.
6. Restarts the target's `backend` and `scraper`.

If anything fails, an `EXIT` trap restarts whatever services were stopped.

### Backup rotation

All `*.dump` files in `.db-sync-backups/` (and `~/.db-sync-backups/` on the remote) share a single 5-slot rotation pool — `manual-*.dump` from `pnpm db:backup`, `pre-pull-*.dump`, and `pre-push-*.dump` are all retained newest-first and the 6th-oldest is pruned. If you've manually run `pnpm db:backup` several times, those slots count against the pool. Promote a backup you want to keep by moving it out of `.db-sync-backups/` into a different directory.

## Recovery

If a sync fails midway and your local DB is empty/partial, the most recent `pre-pull-*.dump` (or `pre-push-*.dump` on the remote side) is the snapshot taken **before** the destructive step. Restore it locally with:

```bash
pnpm db:restore .db-sync-backups/pre-pull-20260502-143055.dump
```

For remote recovery: SSH in and run `pg_restore` against the file in `~/.db-sync-backups/` directly, or use `pnpm db:pull <self-alias>` from the other side.

## Manual integration test plan

Run these once after the script lands and after any later changes that touch SSH or Docker behavior:

1. **Happy-path pull.** `pnpm db:pull laptop-home`. Verify:
   - Local row count of `users` (or any seeded table) matches the remote's row count.
   - `docker compose ps` shows `backend` and `scraper` running.
   - A `pre-pull-*.dump` is present in `.db-sync-backups/`.
2. **Happy-path push.** `pnpm db:push laptop-home`. SSH into `laptop-home` and verify the same.
3. **Offline host.** Bring Tailscale down (or use a wrong alias). `pnpm db:pull laptop-home` aborts before stopping any service; `docker ps` shows everything still running.
4. **Active client during pull.** Open DBeaver / `psql` against the local DB, then `pnpm db:pull laptop-home`. Should succeed (the `WITH (FORCE)` drop terminates the open connection).
5. **Version mismatch.** With remote on Postgres 17 and local on 16: `pnpm db:pull laptop-home` aborts. `pnpm db:pull laptop-home --force` proceeds and is expected to fail at `pg_restore` — that confirms the safeguard exists for the right reason.
6. **Smoke tests.** `bash scripts/db-sync.test.sh` passes locally with the `postgres` service up.

## Troubleshooting

- **`another db-sync is running (lock: /tmp/db-sync.lock)`** — a prior invocation crashed and held the lock. Confirm no `db-sync.sh` process is running, then `rm /tmp/db-sync.lock`.
- **`failed to restart local services — start them manually`** — run `docker compose start backend scraper` (the same command in the project folder on the remote host).
- **SSH hangs or asks for a password** — pre-flight should catch this via `BatchMode=yes`. If it didn't, your alias is misconfigured (or the host lost the cached key); fix `~/.ssh/config` and re-run.
