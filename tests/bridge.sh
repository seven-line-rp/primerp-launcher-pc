#!/usr/bin/env bash
# CI uses a disposable local MySQL database and synthetic player only.
set -euo pipefail
mysql_args=(--host=127.0.0.1 --user="$DB_USER" "$DB_DATABASE")
export MYSQL_PWD="$DB_PASSWORD"
mysql "${mysql_args[@]}" <<'SQL'
CREATE TABLE users (u_name VARCHAR(24) PRIMARY KEY, u_password CHAR(32));
INSERT INTO users VALUES ('QA_Player', MD5('0'));
SQL
php -l server/login.php
php -S 127.0.0.1:18881 -t server >/dev/null 2>&1 &
bridge=$!
trap 'kill "$bridge" 2>/dev/null || true' EXIT
for _ in {1..30}; do
  if curl -s -o /dev/null http://127.0.0.1:18881/login.php; then break; fi
  sleep 0.2
done
post() {
  curl -sS -o "$response" -w '%{http_code}' -H "X-Launcher-Key: $1" \
    -H 'Content-Type: application/json' --data "$2" http://127.0.0.1:18881/login.php
}
response=$(mktemp)
valid='{"nick":"QA_Player","password":"0"}'
test "$(post "$LAUNCHER_BRIDGE_KEY" "$valid")" = 200
test "$(cat "$response")" = '{"nickname":"QA_Player"}'
test "$(post wrong-key "$valid")" = 503
test "$(post "$LAUNCHER_BRIDGE_KEY" '{"nick":"QA_Player","password":"wrong"}')" = 401
mysql "${mysql_args[@]}" -e 'ALTER TABLE users ADD u_vk_id_status INT DEFAULT 1'
test "$(post "$LAUNCHER_BRIDGE_KEY" "$valid")" = 403
