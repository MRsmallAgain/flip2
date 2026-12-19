#!/usr/bin/env bash
# Deprecated wrapper: use flip2 shattered-pd start
exec "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/start-phone.sh" "$@"
