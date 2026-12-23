#!/usr/bin/env sh
# Loads grafana/buildlens-dashboard.json into the local Grafana (http://localhost:3001, admin/admin).
set -e
cd "$(dirname "$0")"
node -e 'process.stdout.write(JSON.stringify({dashboard: require("./buildlens-dashboard.json"), overwrite: true}))' |
  curl -sf -u admin:admin -H 'Content-Type: application/json' -X POST http://127.0.0.1:3001/api/dashboards/db --data-binary @- && echo
