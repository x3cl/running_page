#!/bin/sh
set -eu
cd "$(dirname "$0")"
for unit in running-page-relay.service running-page-relay.timer; do
    install -o root -g root -m 644 "$unit" "/etc/systemd/system/$unit"
done
systemctl daemon-reload
systemctl enable running-page-relay.timer
systemctl start running-page-relay.timer
systemctl is-active running-page-relay.timer
