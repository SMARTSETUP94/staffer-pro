# Essais « devis signé → refusé » sur base jetable

Rien ici ne touche la base réelle. La base jetable est un PostgreSQL local (socket `/tmp/jetable`, port 5544) qui contient **la structure seule** de l'application (tables, fonctions et déclencheurs réels, aucune ligne réelle), plus des comptes, chantiers et devis fictifs.

1. Structure : `pg_dump --schema-only -n public` (lecture seule), chargée après quelques bouchons (`auth.uid()`, `auth.jwt()`, rôles).
2. Proposition : `docs/propositions/devis-signe-refuse-a-approuver.sql` exécutée telle quelle.
3. Essais SQL : `psql -d essai -f e2e/devis/refus-signe-jetable.sql` (37 contrôles : droits, motif, quatre cas, reprise sans doublon).
4. Banc navigateur : `bun e2e/devis/banc-server.ts` (127.0.0.1:8084) puis `python3 e2e/devis/parcours.py`. La fenêtre de confirmation, l'historique et la règle du bandeau Fabrication sont les composants réels ; l'éditeur de devis et la liste des devis ne sont pas chargés dans ce banc (leur branchement est seulement compilé). Le paramètre `?fonction=absente` simule la base avant migration pour vérifier que le bouton reste masqué ; le banc normal vérifie sa réapparition.

Limites : les droits d'accès par table (RLS) ne sont pas exercés ; l'identité est simulée par `request.jwt.claim.sub`.
