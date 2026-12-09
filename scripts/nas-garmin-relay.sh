#!/bin/sh
set -eu
umask 077
root="$HOME/.local/share/running-page-relay"
exec "$root/venv/bin/python" -E -s "$root/current/run_page/garmin_sync_cn_global.py" "$@"
