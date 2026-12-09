#!/usr/bin/env bash
set -euo pipefail

echo "=== SochIoT Independent BMS Local On-Premise Server Installer ==="

if ! command -v docker >/dev/null 2>&1; then
  echo "ERROR: Docker Engine is required (Ubuntu 24.04 LTS recommended)."
  exit 1
fi

if [ ! -f ".env" ]; then
  cp .env.example .env
  sed -i 's/SERVER_MODE=CLOUD_HOSTED/SERVER_MODE=LOCAL_ON_PREM/' .env
  sed -i 's/CLOUD_BRIDGE_ENABLED=false/CLOUD_BRIDGE_ENABLED=true/' .env
  echo "Created .env configured for LOCAL_ON_PREM offline-first mode. Review passwords before production!"
fi

mkdir -p storage/ota storage/certs infrastructure/nginx/certs infrastructure/wireguard

echo "Starting PostgreSQL, MongoDB, Redis, EMQX, Backend, Frontend, Nginx (Local Mode)..."
docker compose -f docker-compose.yml -f docker-compose.local.yml up -d --build

echo "Running Prisma schema push & seed..."
docker compose exec backend npx prisma db push
docker compose exec backend npm run prisma:seed

echo "Local BMS Server ready at http://localhost (UI/API) and tcp://localhost:1883 (MQTT)."
