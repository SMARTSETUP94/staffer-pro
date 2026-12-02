#!/bin/bash
# Monte la base jetable locale (structure seule de l'application, aucune ligne réelle). À sourcer : `. e2e/devis/monter-jetable.sh`
# puis `nouvelle <nom>` crée une base vide de données, prête pour les essais ; `$P -d <nom> -f …` lance un script.
L="env -u PGHOST -u PGPORT -u PGUSER -u PGPASSWORD -u PGDATABASE -u PGSSLMODE"
P="$L psql -h /tmp/jetable -p 5544 -U postgres -q"
U="setpriv --reuid=1000 --regid=1000 --clear-groups"
mkdir -p /tmp/jetable /tmp/jet
if [ ! -s /tmp/jet/structure.sql ]; then
  pg_dump --schema-only -n public --no-owner > /tmp/jet/structure.sql
  pg_dump --data-only --no-owner -t public.capabilities -t public.role_capabilities -t public.metiers > /tmp/jet/ref.sql
fi
chown -R 1000:1000 /tmp/jetable /tmp/jet
if [ ! -d /tmp/jetable-data ]; then mkdir -p /tmp/jetable-data; chown 1000:1000 /tmp/jetable-data; $U $L initdb -D /tmp/jetable-data -U postgres >/tmp/jet/initdb.log 2>&1; fi
$U $L pg_ctl -D /tmp/jetable-data status >/dev/null 2>&1 || $U $L pg_ctl -D /tmp/jetable-data -o "-p 5544 -k /tmp/jetable -c listen_addresses=''" -l /tmp/jet/pg.log -w start | tail -1
nouvelle() {
  $L dropdb --if-exists -h /tmp/jetable -p 5544 -U postgres "$1"; $L createdb -h /tmp/jetable -p 5544 -U postgres "$1"
  $P -d "$1" -f e2e/devis/bouchons-jetable.sql >/dev/null 2>&1; $P -d "$1" -f /tmp/jet/structure.sql >/dev/null 2>&1; $P -d "$1" -f /tmp/jet/ref.sql >/dev/null 2>&1
}
