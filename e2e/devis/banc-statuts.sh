#!/bin/bash
# Remet le banc « statuts des devis » à zéro (base jetable banc5, données fictives) puis lance le serveur local 127.0.0.1:8084.
. e2e/devis/monter-jetable.sh
pkill -f "e2e/devis/banc-server.ts" 2>/dev/null; for i in 1 2 3 4 5; do pgrep -f "e2e/devis/banc-server.ts" >/dev/null || break; sleep 1; done
nouvelle banc5 2>/dev/null
$P -d banc5 -v ON_ERROR_STOP=1 -f docs/propositions/devis-statuts-simplification-a-approuver.sql >/tmp/jet/p.log 2>&1 || { tail -3 /tmp/jet/p.log; exit 1; }
$P -d banc5 -v ON_ERROR_STOP=1 -f e2e/devis/statuts-banc-donnees.sql >/tmp/jet/banc5.log 2>&1 || { tail -5 /tmp/jet/banc5.log; exit 1; }
BANC_BASE=banc5 BANC_PAGE=banc-statuts-app.tsx BANC_CLIENT=banc-statuts-client.ts nohup bun e2e/devis/banc-server.ts > /tmp/banc-statuts.log 2>&1 &
for i in $(seq 1 40); do curl -s -o /dev/null http://127.0.0.1:8084/ && break; sleep 1; done
