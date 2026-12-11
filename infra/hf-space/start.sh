#!/bin/sh
# Boot script for the Hugging Face Space image (infra/hf-space/Dockerfile).
# Every setting can be overridden in the Space's "Variables and secrets".
set -e
cd "${APP_DIR:-/app}"

# 1. Database: use DATABASE_URL if given, otherwise start the Postgres inside this container.
if [ -z "$DATABASE_URL" ]; then
  PGBIN="${PGBIN:-$(ls -d /usr/lib/postgresql/*/bin | tail -1)}"
  PGDATA="${PGDATA:-/tmp/pgdata}"
  LOCAL_PG_PORT="${LOCAL_PG_PORT:-5432}"
  if [ ! -s "$PGDATA/PG_VERSION" ]; then
    "$PGBIN/initdb" -D "$PGDATA" -U wellmora -A trust -E UTF8 >/dev/null
  fi
  if ! "$PGBIN/pg_ctl" -D "$PGDATA" status >/dev/null 2>&1; then
    "$PGBIN/pg_ctl" -D "$PGDATA" -l "$PGDATA/../postgres.log" -w \
      -o "-c listen_addresses=127.0.0.1 -p $LOCAL_PG_PORT -k $PGDATA" start >/dev/null
  fi
  "$PGBIN/createdb" -h 127.0.0.1 -p "$LOCAL_PG_PORT" -U wellmora wellmora 2>/dev/null || true
  export DATABASE_URL="postgresql://wellmora@127.0.0.1:$LOCAL_PG_PORT/wellmora"
  echo "[start] using the Postgres inside this container (demo data resets when the Space restarts)"
fi

# 2. Login secrets: generated per boot if not set (signed-in users then sign in again after a restart).
random() { node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))"; }
[ -n "$JWT_ACCESS_SECRET" ] || JWT_ACCESS_SECRET="$(random)"
[ -n "$JWT_REFRESH_SECRET" ] || JWT_REFRESH_SECRET="$(random)"
export JWT_ACCESS_SECRET JWT_REFRESH_SECRET

# 3. Video signalling socket: the Space's own public host (Spaces set SPACE_HOST).
if [ -z "$PUBLIC_WS_URL" ] && [ -n "$SPACE_HOST" ]; then
  export PUBLIC_WS_URL="wss://$SPACE_HOST/ws/signal"
fi

npx prisma migrate deploy
exec node --import tsx src/server.ts
