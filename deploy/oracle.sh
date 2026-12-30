#!/usr/bin/env bash
# Run from the extracted project on a dedicated Ubuntu VM.
set -euo pipefail
cd "$(dirname "$0")/.."
host=${1:?Supply the DNS hostname, without https://}
if [[ ! "$host" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$ ]]; then
  echo "Invalid DNS name" >&2
  exit 2
fi
getent ahostsv4 "$host" >/dev/null || { echo "DNS lookup failed" >&2; exit 1; }
if ! sudo docker compose version >/dev/null 2>&1; then
  sudo apt-get update
  sudo apt-get install -y docker.io docker-compose-v2 docker-buildx
fi
sudo systemctl enable --now docker
umask 077
mkdir -p .runtime
config=.runtime/stack.env
if [[ ! -e "$config" ]]; then
  tmp=$(mktemp .runtime/first-boot.XXXXXX)
  for name in DB_PASSWORD BROKER_PASSWORD JWT_SECRET INVENTORY_SERVICE_TOKEN BOOKING_SERVICE_TOKEN OPS_TOKEN; do
    printf '%s=%s\n' "$name" "$(openssl rand -hex 32)" >> "$tmp"
  done
  mv -n "$tmp" "$config"
fi
chmod 600 "$config"
# Avoid carrying the operator's cloud API keys into the demo by default.
compose() {
  sudo env TRAVEL_HOST="$host" COMPOSE_PARALLEL_LIMIT=2 docker compose --env-file "$config" -f compose.yaml -f compose.oci.yaml "$@"
}
compose config --quiet
compose up --build --detach --wait --wait-timeout 600
for attempt in {1..30}; do
  if curl -fsS --max-time 8 --resolve "$host:443:127.0.0.1" "https://$host/health" | grep -q '"gateway"'; then
    echo "HTTPS ready at https://$host"
    exit 0
  fi
  sleep 5
done
echo "Check DNS, inbound TCP 80/443 and certificate logs" >&2
compose logs --tail 20 edge
exit 1
