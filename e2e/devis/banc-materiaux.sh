#!/bin/bash
# Remet le banc « dimensions des matériaux » à zéro (base jetable banc7, données fictives) puis lance le serveur local 127.0.0.1:8084.
# Les données sont celles du début de materiaux-dimensions-jetable.sql (lignes créées AVANT la proposition, puis la proposition telle quelle),
# complétées par deux remplissages de Claude (dont un à épaisseur supposée) et un ajout fait par une personne.
. e2e/devis/monter-jetable.sh
pkill -f "e2e/devis/banc-server.ts" 2>/dev/null; for i in 1 2 3 4 5; do pgrep -f "e2e/devis/banc-server.ts" >/dev/null || break; sleep 1; done
nouvelle banc7 2>/dev/null
{ sed '/^-- ===================== 0. Reprise/,$d' e2e/devis/materiaux-dimensions-jetable.sql; cat <<'SQL'
SELECT pg_temp.moi(:'c1','client-fictif');
SELECT pg_temp.claude(:'dB', pg_temp.mat(:'lb', jsonb_build_object('materiau_id',:'p12','quantite',1,'epaisseur_mm',12,'epaisseur_supposee',true))) \gset x_
SELECT pg_temp.claude(:'dB', pg_temp.mat(:'lb', jsonb_build_object('materiau_id',:'p30','quantite',2,'epaisseur_mm',30))) \gset x_
SELECT pg_temp.moi(:'c1');
SELECT public.devis_materiau_enregistrer(:'lb', jsonb_build_object('materiau_id',:'colle','quantite',3));
SQL
} > e2e/devis/_banc_materiaux_tmp.sql
$P -d banc7 -v ON_ERROR_STOP=1 -f e2e/devis/_banc_materiaux_tmp.sql >/tmp/jet/banc7.log 2>&1 || { rm -f e2e/devis/_banc_materiaux_tmp.sql; grep -E "ERROR|ÉCHEC" /tmp/jet/banc7.log | head -5; exit 1; }
rm -f e2e/devis/_banc_materiaux_tmp.sql
BANC_BASE=banc7 BANC_PAGE=banc-materiaux-app.tsx BANC_CLIENT=banc-materiaux-client.ts nohup bun e2e/devis/banc-server.ts > /tmp/banc-materiaux.log 2>&1 &
for i in $(seq 1 40); do curl -s -o /dev/null http://127.0.0.1:8084/ && break; sleep 1; done
