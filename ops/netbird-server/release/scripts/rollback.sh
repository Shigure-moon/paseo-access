#!/bin/sh
set -eu

ROOT=${NETBIRD_ROOT:-/opt/veic/netbird}
RELEASE_ID=${1:-}

if [ -z "$RELEASE_ID" ]; then
    printf 'usage: %s <release-id>\n' "$0" >&2
    exit 2
fi

case "$RELEASE_ID" in
    *[!A-Za-z0-9._-]*)
        printf 'rollback: invalid release id\n' >&2
        exit 2
        ;;
esac

TARGET="$ROOT/releases/$RELEASE_ID"
[ -d "$TARGET" ] || {
    printf 'rollback: release %s is not present\n' "$RELEASE_ID" >&2
    exit 1
}

exec sh "$TARGET/scripts/deploy.sh"
