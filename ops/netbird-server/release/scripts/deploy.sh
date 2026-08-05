#!/bin/sh
set -eu

ROOT=${NETBIRD_ROOT:-/opt/veic/netbird}
RELEASE_DIR=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd -P)
SHARED_DIR="$ROOT/shared"
CURRENT_PATH="$ROOT/current"
PROJECT_NAME=veic_netbird_staging

fail() {
    printf 'deploy: %s\n' "$1" >&2
    exit 1
}

[ "$(id -u)" -eq 0 ] || fail "run as root"
[ -f "$RELEASE_DIR/MANIFEST.sha256" ] || fail "missing MANIFEST.sha256"
[ -f "$RELEASE_DIR/docker-compose.yml" ] || fail "missing docker-compose.yml"

cd "$RELEASE_DIR"
sha256sum -c MANIFEST.sha256

required_kb=$(du -sk "$RELEASE_DIR/images" | awk '{print $1 * 2}')
available_kb=$(df -Pk "$ROOT" | awk 'NR == 2 {print $4}')
[ "$available_kb" -gt "$required_kb" ] || fail "insufficient free disk space"

mkdir -p "$SHARED_DIR" "$ROOT/releases"
chmod 700 "$SHARED_DIR"

if [ ! -f "$SHARED_DIR/config.yaml" ]; then
    [ -f "$CURRENT_PATH/config.yaml" ] || fail "shared config.yaml is not provisioned"
    install -m 600 "$CURRENT_PATH/config.yaml" "$SHARED_DIR/config.yaml"
fi

if [ ! -f "$SHARED_DIR/dashboard.env" ]; then
    [ -f "$CURRENT_PATH/dashboard.env" ] || fail "shared dashboard.env is not provisioned"
    install -m 600 "$CURRENT_PATH/dashboard.env" "$SHARED_DIR/dashboard.env"
fi

chmod 600 "$SHARED_DIR/config.yaml" "$SHARED_DIR/dashboard.env"

for archive in "$RELEASE_DIR"/images/*.tar; do
    [ -f "$archive" ] || fail "release has no image archives"
    docker load --input "$archive"
done

[ -f "$RELEASE_DIR/tools/docker-compose" ] || fail "release has no Docker Compose CLI"
mkdir -p /usr/local/lib/docker/cli-plugins
install -m 755 "$RELEASE_DIR/tools/docker-compose" /usr/local/lib/docker/cli-plugins/docker-compose
docker compose version >/dev/null 2>&1 || fail "packaged Docker Compose CLI is unavailable"

docker image inspect \
    netbirdio/netbird-server@sha256:ec97e2fcdf9666af849c293eeaaf0f4ff742f4f6e886d8873f129de8f4f6b7ef \
    netbirdio/dashboard@sha256:558d95770a4a8c50712a6b6efbd1280cab2090b2e7e777911ba3b018604aefce \
    nginx@sha256:65645c7bb6a0661892a8b03b89d0743208a18dd2f3f17a54ef4b76fb8e2f2a10 \
    >/dev/null

docker network inspect veic-netbird >/dev/null 2>&1 || docker network create veic-netbird >/dev/null
docker volume inspect veic_netbird_staging_netbird_data >/dev/null 2>&1 || \
    fail "NetBird data volume is missing"

compose() { docker compose "$@"; }

compose -p "$PROJECT_NAME" -f "$RELEASE_DIR/docker-compose.yml" config --quiet

previous_target=""
legacy_path=""
nginx_changed=0
nginx_backup="$ROOT/.nginx-rollback-$$"
mkdir -m 700 "$nginx_backup"
cp -p /etc/nginx/conf.d/00-default-404.conf "$nginx_backup/00-default-404.conf"
cp -p /etc/nginx/conf.d/nb-mgmt.veic.tech.conf "$nginx_backup/nb-mgmt.veic.tech.conf"
if [ -L "$CURRENT_PATH" ]; then
    previous_target=$(readlink -f "$CURRENT_PATH")
elif [ -d "$CURRENT_PATH" ]; then
    mkdir -p "$ROOT/legacy"
    legacy_path="$ROOT/legacy/pre-managed-$(date -u +%Y%m%dT%H%M%SZ)"
    mv "$CURRENT_PATH" "$legacy_path"
fi

ln -s "$RELEASE_DIR" "$ROOT/current.next"
mv -Tf "$ROOT/current.next" "$CURRENT_PATH"

restore_previous() {
    if [ "$nginx_changed" -eq 1 ]; then
        cp -p "$nginx_backup/00-default-404.conf" /etc/nginx/conf.d/00-default-404.conf || true
        cp -p "$nginx_backup/nb-mgmt.veic.tech.conf" /etc/nginx/conf.d/nb-mgmt.veic.tech.conf || true
        nginx -t >/dev/null 2>&1 && systemctl reload nginx || true
    fi
    rm -f "$CURRENT_PATH"
    if [ -n "$previous_target" ]; then
        ln -s "$previous_target" "$CURRENT_PATH"
        compose -p "$PROJECT_NAME" -f "$previous_target/docker-compose.yml" up -d --remove-orphans || true
    elif [ -n "$legacy_path" ] && [ -d "$legacy_path" ]; then
        mv "$legacy_path" "$CURRENT_PATH"
        compose -p "$PROJECT_NAME" -f "$CURRENT_PATH/docker-compose.yml" up -d --remove-orphans || true
    fi
    rm -f "$nginx_backup/00-default-404.conf" "$nginx_backup/nb-mgmt.veic.tech.conf"
    rmdir "$nginx_backup" 2>/dev/null || true
}

trap restore_previous HUP INT TERM
if ! compose -p "$PROJECT_NAME" -f "$RELEASE_DIR/docker-compose.yml" up -d --remove-orphans; then
    restore_previous
    fail "Compose deployment failed and the previous release was restored"
fi

install -m 644 "$RELEASE_DIR/host-nginx/00-default-404.conf" /etc/nginx/conf.d/00-default-404.conf
install -m 644 "$RELEASE_DIR/host-nginx/nb-mgmt.veic.tech.conf" /etc/nginx/conf.d/nb-mgmt.veic.tech.conf
nginx_changed=1
if ! nginx -t || ! systemctl reload nginx; then
    restore_previous
    fail "host Nginx validation failed and the previous release was restored"
fi

if ! sh "$RELEASE_DIR/scripts/verify.sh"; then
    restore_previous
    fail "verification failed and the previous release was restored"
fi

trap - HUP INT TERM
rm -f "$nginx_backup/00-default-404.conf" "$nginx_backup/nb-mgmt.veic.tech.conf"
rmdir "$nginx_backup"
basename "$RELEASE_DIR" >"$ROOT/last-successful-release"
chmod 600 "$ROOT/last-successful-release"
printf 'deploy: release %s is active\n' "$(basename "$RELEASE_DIR")"
