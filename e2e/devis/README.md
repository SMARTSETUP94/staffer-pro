# Essais « devis signé → refusé » sur base jetable

Rien ici ne touche la base réelle. La base jetable est un PostgreSQL local (socket `/tmp/jetable`, port 5544) qui contient **la structure seule** de l'application (tables, fonctions et déclencheurs réels, aucune ligne réelle), plus des comptes, chantiers et devis fictifs.

1. Structure : `pg_dump --schema-only -n public` (lecture seule), chargée après quelques bouchons (`auth.uid()`, `auth.jwt()`, rôles).
2. Proposition : `docs/propositions/devis-signe-refuse-a-approuver.sql` exécutée telle quelle.
3. Essais SQL : `psql -d banc -f e2e/devis/refus-signe-jetable.sql` (50 contrôles : droits, motif, quatre cas, phase du chantier inchangée, chiffre signé sans le devis refusé, reprise sans doublon).
4. Banc navigateur : `bun e2e/devis/banc-server.ts` (127.0.0.1:8084) puis `python3 e2e/devis/parcours.py`. La fenêtre de confirmation, l'historique et la règle du bandeau Fabrication sont les composants réels ; l'éditeur de devis et la liste des devis ne sont pas chargés dans ce banc (leur branchement est seulement compilé). Le paramètre `?fonction=absente` simule la base avant migration pour vérifier que le bouton reste masqué ; le banc normal vérifie sa réapparition.

Montage : PostgreSQL local lancé sous le compte `lovable` (il refuse le compte root), `bouchons-jetable.sql`, puis la structure, les 7 métiers et les droits de référence (`capabilities`, `role_capabilities`, sans donnée personnelle). La base réelle accorde par défaut les droits de table aux rôles connectés : c'est l'absence de règle d'écriture qui protège le journal, l'essai le vérifie par une écriture réelle refusée.

Décision de Gabin (01/12) : le chantier reste « signé » quand son dernier devis signé est refusé ; les essais vérifient que phase et statut du chantier ne bougent dans aucun des quatre cas.

Limites : les droits d'accès par table (RLS) ne sont pas exercés ; l'identité est simulée par `request.jwt.claim.sub`.

## Droits du journal et page Qualité (01/12)

- `docs/propositions/devis-journal-droits-a-approuver.sql` (appliquée en 0178) puis `psql -d banc2 -f e2e/devis/journal-droits-jetable.sql` : droits retirés, lecture conservée, 6 écritures directes refusées ; les 50 contrôles « signé → refusé » repassent ensuite.
- Page Qualité réelle sur données fictives : `psql -d banc3 -f e2e/devis/qualite-jetable.sql`, puis `BANC_BASE=banc3 bun e2e/devis/banc-qualite-server.ts` (127.0.0.1:8085, lecture seule ; lecture admin, identité et liens remplacés par `banc-qualite-stubs.tsx`).
- Sans `su` dans le bac à sable, PostgreSQL local se lance avec `setpriv --reuid=1000 --regid=1000 --clear-groups`.
