#!/usr/bin/env bash
# scripts/db-sync.test.sh — smoke tests for db-sync.sh (no SSH required).

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SCRIPT="$SCRIPT_DIR/db-sync.sh"
PASS=0
FAIL=0
FAILED=()

assert_exit_code() {
  local name="$1" expected="$2"; shift 2
  local actual
  set +e
  ( "$@" ) >/dev/null 2>&1
  actual=$?
  set -e
  if [ "$actual" -eq "$expected" ]; then
    printf '  PASS: %s\n' "$name"
    PASS=$((PASS+1))
  else
    printf '  FAIL: %s (expected exit %d, got %d)\n' "$name" "$expected" "$actual"
    FAILED+=("$name")
    FAIL=$((FAIL+1))
  fi
}

assert_output_contains() {
  local name="$1" needle="$2"; shift 2
  local out
  set +e
  out=$( "$@" 2>&1 )
  set -e
  if printf '%s' "$out" | grep -q -- "$needle"; then
    printf '  PASS: %s\n' "$name"
    PASS=$((PASS+1))
  else
    printf '  FAIL: %s (no match for: %s)\n' "$name" "$needle"
    FAILED+=("$name")
    FAIL=$((FAIL+1))
  fi
}

echo "== usage / dispatcher =="
assert_exit_code        "no args exits 1"      1 "$SCRIPT"
assert_output_contains  "no args prints usage" "Usage: db-sync.sh" "$SCRIPT"
assert_exit_code        "unknown cmd exits 1"  1 "$SCRIPT" foo
assert_output_contains  "unknown cmd warning"  "unknown command"   "$SCRIPT" foo
assert_exit_code        "--help exits 0"       0 "$SCRIPT" --help

echo
echo "== backup / list / restore round-trip =="
# precondition: postgres container must be running
COMPOSE_FILE="$SCRIPT_DIR/../docker-compose.yml"
pg_running() { [ -n "$(docker compose -f "$COMPOSE_FILE" ps -q --status running postgres 2>/dev/null)" ]; }
if ! pg_running; then
  echo "  SKIP: postgres not running — bring it up via docker compose first"
else
  # only nuke fixtures this round-trip will create — preserve any pre-pull/pre-push backups
  rm -f "$SCRIPT_DIR/../.db-sync-backups"/manual-*.dump 2>/dev/null || true
  assert_exit_code        "backup creates dump" 0 "$SCRIPT" backup
  dump_count=$(ls -1 "$SCRIPT_DIR/../.db-sync-backups"/*.dump 2>/dev/null | wc -l)
  if [ "$dump_count" -ge 1 ]; then
    printf '  PASS: %s\n' "dump file present"; PASS=$((PASS+1))
  else
    printf '  FAIL: %s\n' "dump file present"; FAILED+=("dump file present"); FAIL=$((FAIL+1))
  fi
  assert_output_contains  "list shows dump" ".dump" "$SCRIPT" list-backups
  latest=$(ls -1t "$SCRIPT_DIR/../.db-sync-backups"/*.dump | head -1)
  assert_exit_code        "restore from latest" 0 "$SCRIPT" restore "$latest"
fi

echo
echo "== local pre-flight =="
# Stop postgres temporarily to verify pre-flight rejection.
if pg_running; then
  docker compose -f "$SCRIPT_DIR/../docker-compose.yml" stop postgres >/dev/null 2>&1 || true
  assert_exit_code        "backup aborts when postgres stopped" 1 "$SCRIPT" backup
  assert_output_contains  "abort mentions postgres"             "postgres container is not running" "$SCRIPT" backup
  docker compose -f "$SCRIPT_DIR/../docker-compose.yml" start postgres >/dev/null 2>&1
  # wait for healthcheck
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    docker compose -f "$COMPOSE_FILE" exec -T postgres pg_isready -U postgres >/dev/null 2>&1 && break
    sleep 1
  done
fi

echo
echo "== pull arg validation =="
assert_exit_code        "pull with no alias exits 1" 1 "$SCRIPT" pull
assert_output_contains  "pull no-alias hint"         "missing <ssh-alias>" "$SCRIPT" pull
assert_exit_code        "pull unknown flag exits 1"  1 "$SCRIPT" pull alias --bogus

echo
echo "== push arg validation =="
assert_exit_code        "push with no alias exits 1" 1 "$SCRIPT" push
assert_output_contains  "push no-alias hint"         "missing <ssh-alias>" "$SCRIPT" push

echo
printf 'Passed: %d, Failed: %d\n' "$PASS" "$FAIL"
[ "$FAIL" -eq 0 ]
