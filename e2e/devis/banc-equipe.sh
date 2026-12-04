#!/bin/bash
# Banc « export équipe » (base jetable banc8, données 100 % fictives, 127.0.0.1:8084) : un devis fictif avec matériaux du catalogue,
# achats, sous-traitance, location et forfaits inventés (dont des désignations où un prix est tapé), puis la fenêtre « Version équipe » réelle.
. e2e/devis/monter-jetable.sh
pkill -f "e2e/devis/banc-server.ts" 2>/dev/null; for i in 1 2 3 4 5; do pgrep -f "e2e/devis/banc-server.ts" >/dev/null || break; sleep 1; done
nouvelle banc8 2>/dev/null
{ sed '/^-- ===================== AVANT la proposition/,$d' e2e/devis/materiaux-dimensions-jetable.sql; cat <<'SQL'
SELECT pg_temp.moi(:'c1');
SELECT public.devis_materiau_enregistrer(:'lb', jsonb_build_object('materiau_id',:'p19','quantite',3,'epaisseur_mm',19));
SELECT public.devis_materiau_enregistrer(:'lb', jsonb_build_object('materiau_id',:'colle','quantite',2));
SELECT pg_temp.moi(NULL);
SELECT set_config('app.devis_rpc','on',false);
INSERT INTO public.devis_lignes_libres(ligne_id,categorie,forfait_cle,designation,unite,quantite,prix_achat,prix_forfait,coefficient,par_unite,ordre)
SELECT :'lb', v.cat, v.cle, v.des, v.unite, v.q, v.pa, v.pf, 1.3, false, v.o FROM (VALUES
  ('achat',NULL,'Poignées fictives laiton (prix public 12,90 € TTC)','u',4,10,NULL,1),
  ('achat',NULL,'Budget matériaux – 1 250 € HT','ens',1,1250,NULL,2),
  ('sous_traitance',NULL,'Thermolaquage fictif noir mat','ens',1,300,NULL,3),
  ('location',NULL,'Nacelle fictive 12 m, transport inclus (180 €/jour)','jour',2,180,NULL,4),
  ('forfait',NULL,'Rouleau moquette fictive noire','u',1,NULL,400,5),
  ('forfait',NULL,'Suivi de projet','ens',1,NULL,500,6),
  ('forfait','repas','Repas','repas',6,NULL,25,7),
  ('achat',NULL,'Transport aller porteur fictif','ens',1,350,NULL,8),
  ('achat',NULL,'Régularisation','ens',1,-120,NULL,9),
  ('achat',NULL,'Quincaillerie fictive','u',0,15,NULL,10)) AS v(cat,cle,des,unite,q,pa,pf,o);
UPDATE public.devis_lignes SET descriptif_client='Comptoir fictif laqué, valeur 3 000 € pièce' WHERE id=:'lb';
SELECT set_config('app.devis_rpc','',false);
SQL
} > e2e/devis/_banc_equipe_tmp.sql
$P -d banc8 -v ON_ERROR_STOP=1 -f e2e/devis/_banc_equipe_tmp.sql >/tmp/jet/banc8.log 2>&1 || { rm -f e2e/devis/_banc_equipe_tmp.sql; grep -E "ERROR|ÉCHEC" /tmp/jet/banc8.log | head -5; exit 1; }
rm -f e2e/devis/_banc_equipe_tmp.sql
BANC_BASE=banc8 BANC_PAGE=banc-equipe-app.tsx BANC_CLIENT=banc-materiaux-client.ts nohup bun e2e/devis/banc-server.ts > /tmp/banc-equipe.log 2>&1 &
for i in $(seq 1 40); do curl -s -o /dev/null http://127.0.0.1:8084/ && break; sleep 1; done
