#!/bin/sh
set -eu

ROOT=${NETBIRD_ROOT:-/opt/veic/netbird}
ADMIN_ENV="$ROOT/shared/netbird-admin.env"

fail() {
    printf 'verify: %s\n' "$1" >&2
    exit 1
}

for container in netbird-server netbird-dashboard netbird-nginx; do
    running=$(docker inspect -f '{{.State.Running}}' "$container" 2>/dev/null || true)
    [ "$running" = true ] || fail "$container is not running"
done

check_image() {
    container=$1
    expected=$2
    actual=$(docker inspect -f '{{.Config.Image}}' "$container")
    [ "$actual" = "$expected" ] || fail "$container is not using its pinned image"
}

check_image netbird-server \
    netbirdio/netbird-server@sha256:ec97e2fcdf9666af849c293eeaaf0f4ff742f4f6e886d8873f129de8f4f6b7ef
check_image netbird-dashboard \
    netbirdio/dashboard@sha256:558d95770a4a8c50712a6b6efbd1280cab2090b2e7e777911ba3b018604aefce
check_image netbird-nginx \
    nginx@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10

netbird_count=$(docker ps --format '{{.Names}}' | awk '/^netbird-(server|dashboard|nginx)$/ {count++} END {print count + 0}')
[ "$netbird_count" -eq 3 ] || fail "unexpected NetBird container set"

for attempt in 1 2 3 4 5 6; do
    if curl -fsS --max-time 10 http://127.0.0.1:18081/api/instance >/dev/null; then
        break
    fi
    [ "$attempt" -lt 6 ] || fail "local NetBird API did not become ready"
    sleep 2
done

wait_for_http() {
    label=$1
    url=$2
    for attempt in 1 2 3 4 5 6; do
        if curl -fsS --max-time 15 "$url" >/dev/null; then
            return 0
        fi
        [ "$attempt" -lt 6 ] || fail "$label is unavailable"
        sleep 2
    done
}

nginx -t >/dev/null 2>&1 || fail "host Nginx configuration is invalid"
wait_for_http "public Dashboard/API endpoint" https://netbird.veic.tech/api/instance
wait_for_http "direct Management API endpoint" https://nb-mgmt.veic.tech/api/instance

management_root_status=$(curl -sk --max-time 15 -o /dev/null -w '%{http_code}' \
    https://nb-mgmt.veic.tech/ || true)
[ "$management_root_status" = 404 ] || fail "direct Management endpoint serves a browser page"

alpn=$(printf '' | openssl s_client -connect nb-mgmt.veic.tech:443 -servername nb-mgmt.veic.tech \
    -alpn h2 2>/dev/null | awk -F': ' '/ALPN protocol/ {print $2; exit}')
[ "$alpn" = h2 ] || fail "direct Management endpoint did not negotiate HTTP/2"

for service in management.ManagementService signalexchange.SignalExchange management.ProxyService; do
    grpc_ready=0
    for attempt in 1 2 3 4 5 6; do
        headers=$(curl --http2 -fsSk --max-time 15 -D - -o /dev/null -X POST \
            -H 'content-type: application/grpc' --data-binary '' \
            "https://nb-mgmt.veic.tech/$service/" 2>/dev/null | tr -d '\r' || true)
        if printf '%s\n' "$headers" | grep -q '^HTTP/2 200' && \
            printf '%s\n' "$headers" | grep -qi '^grpc-status: 12'; then
            grpc_ready=1
            break
        fi
        sleep 2
    done
    [ "$grpc_ready" -eq 1 ] || fail "$service did not reach gRPC"
done

relay_ready=0
for attempt in 1 2 3 4 5 6; do
    relay_status=$(curl --http1.1 -sk --max-time 15 -o /dev/null -w '%{http_code}' \
        https://nb-mgmt.veic.tech/relay 2>/dev/null || true)
    if [ "$relay_status" = 426 ]; then
        relay_ready=1
        break
    fi
    sleep 2
done
[ "$relay_ready" -eq 1 ] || fail "Relay upgrade endpoint is unavailable"

if [ "${REQUIRE_EMPTY_NETBIRD_STATE:-0}" = 1 ]; then
    [ -f "$ADMIN_ENV" ] || fail "missing shared NetBird administrator environment"
    set -a
    . "$ADMIN_ENV"
    set +a
    [ -n "${NETBIRD_API_TOKEN:-}" ] || fail "NETBIRD_API_TOKEN is not configured"

    api_get() {
        curl -fsS --max-time 15 -H "Authorization: Token $NETBIRD_API_TOKEN" \
            "https://nb-mgmt.veic.tech/api/$1"
    }

    [ "$(api_get peers | jq 'length')" -eq 0 ] || fail "peers are not empty"
    [ "$(api_get setup-keys | jq 'length')" -eq 0 ] || fail "setup keys are not empty"
    [ "$(api_get policies | jq 'length')" -eq 0 ] || fail "policies are not empty"
    [ "$(api_get networks | jq 'length')" -eq 0 ] || fail "networks are not empty"
    [ "$(api_get groups | jq '[.[] | select(.name != "All")] | length')" -eq 0 ] || \
        fail "custom groups are not empty"
fi

printf 'verify: NetBird runtime and endpoints are healthy\n'
