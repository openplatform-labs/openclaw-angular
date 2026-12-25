#!/bin/sh
set -eu

# Seed once: afterwards the gateway owns the file in the volume.
config="$OPENCLAW_STATE_DIR/openclaw.json"
if [ ! -e "$config" ]; then
  install -m 600 /opt/openclaw-angular/openclaw.json "$config"
fi

OPENCLAW_GATEWAY_TOKEN="$(cat /run/secrets/gateway_token)"
export OPENCLAW_GATEWAY_TOKEN
exec "$@"
