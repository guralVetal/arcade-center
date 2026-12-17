#!/usr/bin/env bash
# scripts/db-sync.sh — sync currencydb between two dev machines over SSH.
# See docs/db-sync.md for usage; see docs/superpowers/specs/2026-05-02-db-sync-design.md for design.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$SCRIPT_DIR")"

# --- Logging ---
if [ -t 2 ]; then
  C_RED=$'\033[0;31m'; C_YELLOW=$'\033[0;33m'; C_GREEN=$'\033[0;32m'; C_RESET=$'\033[0m'
else
  C_RED=""; C_YELLOW=""; C_GREEN=""; C_RESET=""
fi
log()  { printf '%s[db-sync]%s %s\n' "$C_GREEN"  "$C_RESET" "$*" >&2; }
warn() { printf '%s[db-sync]%s %s\n' "$C_YELLOW" "$C_RESET" "$*" >&2; }
err()  { printf '%s[db-sync]%s %s\n' "$C_RED"    "$C_RESET" "$*" >&2; }
die()  { err "$*"; exit 1; }

# --- Config ---
# Containers are found by their compose service name (no fixed container_name),
# so several copies of the project can coexist on one Docker host.
PG_SERVICE=postgres
DB_NAME=currencydb
DB_USER=postgres
LOCAL_BACKUP_DIR="$REPO_ROOT/.db-sync-backups"
REMOTE_BACKUP_DIR='~/.db-sync-backups'   # single-quoted: must expand on remote shell
MAX_BACKUPS=5
LOCAL_COMPOSE_SERVICES=(backend scraper)
REMOTE_SERVICES=(backend scraper)
# Optional: compose project name on the remote host (e.g. its folder name), needed
# only if more than one copy of the project runs there.
REMOTE_PROJECT="${DB_SYNC_REMOTE_PROJECT:-}"
SSH_OPTS=(-o BatchMode=yes -o ConnectTimeout=10)
COMPOSE_FILE="$REPO_ROOT/docker-compose.yml"

CONTAINER=""          # local postgres container id, set by check_local_prereqs
REMOTE_CONTAINER=""   # remote postgres container id, set by check_remote_prereqs
REMOTE_CONTAINERS=()  # remote backend/scraper ids stopped by stop_remote_services

ensure_local_backup_dir() {
  mkdir -p "$LOCAL_BACKUP_DIR"
}

# --- Pre-flight ---
check_local_prereqs() {
  command -v docker >/dev/null || die "docker not found in PATH"
  CONTAINER=$(docker compose -f "$COMPOSE_FILE" ps -q --status running "$PG_SERVICE" 2>/dev/null || true)
  [ -n "$CONTAINER" ] || die "$PG_SERVICE container is not running — try: docker compose up -d $PG_SERVICE"
}

# Prints ids of running containers of a compose service on the remote host.
remote_service_ids() {
  local alias="$1" svc="$2"
  local filters="--filter label=com.docker.compose.service=$svc"
  [ -n "$REMOTE_PROJECT" ] && filters="$filters --filter label=com.docker.compose.project=$REMOTE_PROJECT"
  ssh "${SSH_OPTS[@]}" "$alias" "docker ps -q $filters"
}

check_remote_prereqs() {
  local alias="$1"
  ssh "${SSH_OPTS[@]}" "$alias" "command -v docker >/dev/null" \
    || die "cannot SSH to '$alias' or docker is missing there — check ~/.ssh/config and that the host is reachable"
  local ids count
  ids=$(remote_service_ids "$alias" "$PG_SERVICE")
  count=$(printf '%s' "$ids" | grep -c . || true)
  [ "$count" -ge 1 ] || die "remote $PG_SERVICE container is not running on '$alias'"
  [ "$count" -eq 1 ] || die "found $count running $PG_SERVICE containers on '$alias' — set DB_SYNC_REMOTE_PROJECT to the remote compose project name"
  REMOTE_CONTAINER="$ids"
}

acquire_lock() {
  local lockfile=/tmp/db-sync.lock
  exec 9>"$lockfile" || die "cannot open lock file $lockfile"
  flock -n 9 || die "another db-sync is running (lock: $lockfile)"
}

get_local_pg_major() {
  docker exec "$CONTAINER" postgres --version | grep -oE '[0-9]+' | head -1
}
get_remote_pg_major() {
  local alias="$1"
  ssh "${SSH_OPTS[@]}" "$alias" "docker exec $REMOTE_CONTAINER postgres --version" | grep -oE '[0-9]+' | head -1
}

check_pg_version_match() {
  local alias="$1" force="$2"
  local lv rv
  lv=$(get_local_pg_major)
  rv=$(get_remote_pg_major "$alias")
  if [ "$lv" != "$rv" ]; then
    if [ "$force" = "1" ]; then
      warn "Postgres major mismatch (local=$lv, remote=$rv) — proceeding because --force"
    else
      die "Postgres major mismatch (local=$lv, remote=$rv). Re-run with --force to override (likely to fail at restore)."
    fi
  fi
}

# Returns 0 if target has >= 2× DB size free; non-zero otherwise.
check_disk_space_local() {
  local size_bytes free_kb
  size_bytes=$(docker exec "$CONTAINER" psql -U "$DB_USER" -d postgres -tAc "SELECT pg_database_size('$DB_NAME')" 2>/dev/null || echo 0)
  free_kb=$(docker exec "$CONTAINER" df -P /var/lib/postgresql/data | awk 'NR==2 {print $4}')
  local free_bytes=$((free_kb * 1024))
  local need=$((size_bytes * 2))
  if [ "$need" -gt 0 ] && [ "$free_bytes" -lt "$need" ]; then
    warn "Local Postgres volume has ${free_bytes}B free, db size ${size_bytes}B — restore may fail."
    return 1
  fi
  return 0
}

check_disk_space_remote() {
  local alias="$1"
  local size_bytes free_kb
  size_bytes=$(ssh "${SSH_OPTS[@]}" "$alias" "docker exec $REMOTE_CONTAINER psql -U $DB_USER -d postgres -tAc \"SELECT pg_database_size('$DB_NAME')\"" 2>/dev/null || echo 0)
  free_kb=$(ssh "${SSH_OPTS[@]}" "$alias" "docker exec $REMOTE_CONTAINER df -P /var/lib/postgresql/data | awk 'NR==2 {print \$4}'")
  local free_bytes=$((free_kb * 1024))
  local need=$((size_bytes * 2))
  if [ "$need" -gt 0 ] && [ "$free_bytes" -lt "$need" ]; then
    warn "Remote Postgres volume has ${free_bytes}B free, db size ${size_bytes}B — restore may fail."
    return 1
  fi
  return 0
}

# Splits "alias --force" or "alias" into ALIAS / FORCE_FLAG (0 or 1). die's if no alias.
parse_alias_and_flags() {
  ALIAS=""; FORCE_FLAG=0
  for arg in "$@"; do
    case "$arg" in
      --force) FORCE_FLAG=1 ;;
      -*) die "unknown flag: $arg" ;;
      *)  if [ -z "$ALIAS" ]; then ALIAS="$arg"; else die "extra positional arg: $arg"; fi ;;
    esac
  done
  [ -n "$ALIAS" ] || die "missing <ssh-alias>"
}

# --- Cleanup state ---
NEEDS_LOCAL_RESTART=0
NEEDS_REMOTE_RESTART=""   # holds ssh alias if remote services were stopped

cleanup() {
  local rc=$?
  set +e
  if [ "$NEEDS_LOCAL_RESTART" = "1" ]; then
    log "Restarting local services: ${LOCAL_COMPOSE_SERVICES[*]}"
    docker compose -f "$COMPOSE_FILE" start "${LOCAL_COMPOSE_SERVICES[@]}" \
      || err "failed to restart local services — start them manually"
  fi
  if [ -n "$NEEDS_REMOTE_RESTART" ]; then
    log "Restarting remote services on $NEEDS_REMOTE_RESTART: ${REMOTE_SERVICES[*]}"
    ssh "${SSH_OPTS[@]}" "$NEEDS_REMOTE_RESTART" docker start "${REMOTE_CONTAINERS[@]}" \
      || err "failed to restart remote services on $NEEDS_REMOTE_RESTART — restart them manually"
  fi
  exit $rc
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# --- Local lifecycle ---
stop_local_services() {
  log "Stopping local services: ${LOCAL_COMPOSE_SERVICES[*]}"
  docker compose -f "$COMPOSE_FILE" stop "${LOCAL_COMPOSE_SERVICES[@]}"
  NEEDS_LOCAL_RESTART=1
}

start_local_services() {
  docker compose -f "$COMPOSE_FILE" start "${LOCAL_COMPOSE_SERVICES[@]}"
  NEEDS_LOCAL_RESTART=0
}

drop_recreate_local() {
  log "Dropping and recreating local $DB_NAME"
  docker exec "$CONTAINER" psql -U "$DB_USER" -d postgres -c \
    "DROP DATABASE IF EXISTS $DB_NAME WITH (FORCE);" >/dev/null
  docker exec "$CONTAINER" psql -U "$DB_USER" -d postgres -c \
    "CREATE DATABASE $DB_NAME;" >/dev/null
}

# --- Remote helpers ---
backup_remote() {
  local alias="$1" prefix="${2:-pre-push}"
  local remote_path="${REMOTE_BACKUP_DIR}/${prefix}-$(timestamp).dump"
  log "Backing up remote $DB_NAME on '$alias' → $remote_path"
  ssh "${SSH_OPTS[@]}" "$alias" "mkdir -p $REMOTE_BACKUP_DIR && docker exec $REMOTE_CONTAINER pg_dump -Fc -U $DB_USER $DB_NAME > $remote_path"
}

rotate_backups_remote() {
  local alias="$1"
  ssh "${SSH_OPTS[@]}" "$alias" "cd $REMOTE_BACKUP_DIR 2>/dev/null && ls -1t *.dump 2>/dev/null | tail -n +$((MAX_BACKUPS+1)) | xargs -r rm -f" || true
}

stop_remote_services() {
  local alias="$1"
  local svc id
  REMOTE_CONTAINERS=()
  for svc in "${REMOTE_SERVICES[@]}"; do
    while read -r id; do
      [ -n "$id" ] && REMOTE_CONTAINERS+=("$id")
    done < <(remote_service_ids "$alias" "$svc")
  done
  if [ "${#REMOTE_CONTAINERS[@]}" -eq 0 ]; then
    log "No running remote services (${REMOTE_SERVICES[*]}) on '$alias' — nothing to stop"
    return 0
  fi
  log "Stopping remote services on '$alias': ${REMOTE_SERVICES[*]}"
  ssh "${SSH_OPTS[@]}" "$alias" docker stop "${REMOTE_CONTAINERS[@]}"
  NEEDS_REMOTE_RESTART="$alias"
}

start_remote_services() {
  local alias="$1"
  if [ "${#REMOTE_CONTAINERS[@]}" -gt 0 ]; then
    ssh "${SSH_OPTS[@]}" "$alias" docker start "${REMOTE_CONTAINERS[@]}"
  fi
  NEEDS_REMOTE_RESTART=""
}

drop_recreate_remote() {
  local alias="$1"
  log "Dropping and recreating remote $DB_NAME on '$alias'"
  ssh "${SSH_OPTS[@]}" "$alias" "docker exec $REMOTE_CONTAINER psql -U $DB_USER -d postgres -c \"DROP DATABASE IF EXISTS $DB_NAME WITH (FORCE);\"" >/dev/null
  ssh "${SSH_OPTS[@]}" "$alias" "docker exec $REMOTE_CONTAINER psql -U $DB_USER -d postgres -c \"CREATE DATABASE $DB_NAME;\"" >/dev/null
}

do_pull() {
  parse_alias_and_flags "$@"
  acquire_lock
  check_local_prereqs
  check_remote_prereqs "$ALIAS"
  check_pg_version_match "$ALIAS" "$FORCE_FLAG"
  check_disk_space_local || warn "Continuing despite low disk space."

  stop_local_services
  backup_local "pre-pull" >/dev/null
  rotate_backups_local
  drop_recreate_local

  log "Streaming remote dump from '$ALIAS' into local $DB_NAME"
  ssh "${SSH_OPTS[@]}" "$ALIAS" "docker exec $REMOTE_CONTAINER pg_dump -Fc -U $DB_USER $DB_NAME" \
    | docker exec -i "$CONTAINER" pg_restore -U "$DB_USER" -d "$DB_NAME" --no-owner --no-acl

  start_local_services
  log "Pull from '$ALIAS' complete."
}

do_push() {
  parse_alias_and_flags "$@"
  acquire_lock
  check_local_prereqs
  check_remote_prereqs "$ALIAS"
  check_pg_version_match "$ALIAS" "$FORCE_FLAG"
  check_disk_space_remote "$ALIAS" || warn "Continuing despite low remote disk space."

  stop_remote_services "$ALIAS"
  backup_remote "$ALIAS" "pre-push"
  rotate_backups_remote "$ALIAS"
  drop_recreate_remote "$ALIAS"

  log "Streaming local dump → remote $DB_NAME on '$ALIAS'"
  docker exec "$CONTAINER" pg_dump -Fc -U "$DB_USER" "$DB_NAME" \
    | ssh "${SSH_OPTS[@]}" "$ALIAS" "docker exec -i $REMOTE_CONTAINER pg_restore -U $DB_USER -d $DB_NAME --no-owner --no-acl"

  start_remote_services "$ALIAS"
  log "Push to '$ALIAS' complete."
}

timestamp() { date +%Y%m%d-%H%M%S; }

backup_local() {
  ensure_local_backup_dir
  local prefix="${1:-manual}"
  local out="$LOCAL_BACKUP_DIR/$prefix-$(timestamp).dump"
  local tmp="$out.partial"
  log "Backing up local $DB_NAME → $out"
  docker exec "$CONTAINER" pg_dump -Fc -U "$DB_USER" "$DB_NAME" > "$tmp"
  mv "$tmp" "$out"
  printf '%s\n' "$out"
}

rotate_backups_local() {
  ensure_local_backup_dir
  ( cd "$LOCAL_BACKUP_DIR" && ls -1t *.dump 2>/dev/null | tail -n +"$((MAX_BACKUPS+1))" | xargs -r rm -f ) || true
}

do_backup() {
  check_local_prereqs
  acquire_lock
  local path
  path=$(backup_local manual)
  rotate_backups_local
  log "Done."
  printf '%s\n' "$path"
}

do_list_backups() {
  ensure_local_backup_dir
  ( cd "$LOCAL_BACKUP_DIR" && ls -1t *.dump 2>/dev/null ) || true
}

do_restore() {
  check_local_prereqs
  local file="${1:-}"
  [ -n "$file" ] || die "restore: missing <file> argument"
  [ -f "$file" ] || die "restore: file not found: $file"
  log "Restoring local $DB_NAME from $file"
  docker exec "$CONTAINER" psql -U "$DB_USER" -d postgres -c "DROP DATABASE IF EXISTS $DB_NAME WITH (FORCE);" >/dev/null
  docker exec "$CONTAINER" psql -U "$DB_USER" -d postgres -c "CREATE DATABASE $DB_NAME;" >/dev/null
  docker exec -i "$CONTAINER" pg_restore -U "$DB_USER" -d "$DB_NAME" --no-owner --no-acl < "$file"
  log "Done."
}

usage() {
  cat >&2 <<'EOF'
Usage: db-sync.sh <command> [args]

Commands:
  pull <ssh-alias> [--force]   Replace local DB with the remote DB (over SSH)
  push <ssh-alias> [--force]   Replace remote DB with the local DB (over SSH)
  backup                       Dump the local DB to .db-sync-backups/
  list-backups                 List local backups, newest first
  restore <file>               Restore local DB from a backup file

Hosts come from ~/.ssh/config aliases. See docs/db-sync.md.
EOF
}

# --- Dispatcher ---
main() {
  local cmd="${1:-}"
  shift || true
  case "$cmd" in
    pull)          do_pull "$@" ;;
    push)          do_push "$@" ;;
    backup)        do_backup ;;
    list-backups)  do_list_backups ;;
    restore)       do_restore "$@" ;;
    ""|-h|--help)
      usage; [ -z "$cmd" ] && exit 1 || exit 0
      ;;
    *)
      err "unknown command: $cmd"; usage; exit 1
      ;;
  esac
}

main "$@"
