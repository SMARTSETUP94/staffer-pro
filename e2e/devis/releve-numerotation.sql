-- Relevé avant / après de la numérotation des devis (lecture seule, une seule requête, sans montant par devis).
-- Fonctionne avant et après la migration ; à jouer sur la base réelle (lecture) ou sur une copie jetable.
WITH d AS (SELECT * FROM public.devis), f AS (SELECT * FROM public.devis_familles),
s AS (SELECT a.numero aff, x.numero, f.type, x.statut_redaction::text st FROM d x JOIN f ON f.id=x.famille_id JOIN public.affaires a ON a.id=x.affaire_id WHERE f.type<>'principal')
SELECT 1 n, format('devis (tous) = %s ; rédigés dans Staffing = %s ; familles = %s ; affaires avec devis = %s',
   (SELECT count(*) FROM d), (SELECT count(*) FROM d WHERE redige_dans_staffing), (SELECT count(*) FROM f), (SELECT count(DISTINCT affaire_id) FROM d WHERE redige_dans_staffing AND NOT est_modele)) ligne
UNION ALL SELECT 2, 'statuts : '||(SELECT string_agg(st||'='||c,' ' ORDER BY st) FROM (SELECT coalesce(statut_redaction::text,'(hors Staffing)') st, count(*) c FROM d GROUP BY 1) x)
UNION ALL SELECT 3, 'types de familles : '||(SELECT string_agg(type||'='||c,' ' ORDER BY type) FROM (SELECT type, count(*) c FROM f GROUP BY 1) x)
UNION ALL SELECT 4, 'total HT figé ou enregistré (somme) = '||(SELECT sum(coalesce((totaux_snapshot->>'net_ht')::numeric, montant_ht)) FROM d)::text
UNION ALL SELECT 5, 'empreinte de toutes les colonnes des devis sauf numero / anciens_numeros = '||(SELECT md5(string_agg(md5((to_jsonb(x) - 'numero' - 'anciens_numeros')::text),'' ORDER BY x.id)) FROM d x)
UNION ALL SELECT 6, 'empreinte des numéros des devis principaux et hors familles = '||(SELECT md5(string_agg(x.id::text||x.numero,'' ORDER BY x.id)) FROM d x LEFT JOIN f ON f.id=x.famille_id WHERE f.id IS NULL OR f.type='principal')
UNION ALL SELECT 7, 'empreinte des familles (affaire, type, intitulé, référence, groupe, auteur, date) = '||(SELECT md5(string_agg(md5((to_jsonb(x) - 'numero_base' - 'rang')::text),'' ORDER BY x.id)) FROM f x)
UNION ALL SELECT 8, 'empreinte des numéros de base des familles principales = '||(SELECT md5(string_agg(x.id::text||x.numero_base,'' ORDER BY x.id)) FROM f x WHERE x.type='principal')
UNION ALL SELECT 9, 'empreinte des affaires = '||(SELECT md5(string_agg(md5(to_jsonb(a)::text),'' ORDER BY a.id)) FROM public.affaires a)
UNION ALL SELECT 10, format('notes de suivi = %s ; empreinte des notes d''avant le 05/12/2026 11:30 UTC = %s', (SELECT count(*) FROM public.opportunite_actions),
   (SELECT md5(string_agg(md5(to_jsonb(o)::text),'' ORDER BY o.id)) FROM public.opportunite_actions o WHERE o.created_at < '2026-12-05 11:30+00'))
UNION ALL SELECT 11, 'prochain numéro d''opportunité = '||(SELECT coalesce(max(c::int),8999)+1 FROM (SELECT numero c FROM public.affaires UNION ALL SELECT code_opportunite FROM public.affaires UNION ALL SELECT numero_base FROM f) z WHERE c ~ '^9[0-9]{3}$')::text
UNION ALL SELECT 12, format('déclencheurs des devis actifs = %s / %s', (SELECT count(*) FROM pg_trigger WHERE tgrelid='public.devis'::regclass AND NOT tgisinternal AND tgenabled='O'), (SELECT count(*) FROM pg_trigger WHERE tgrelid='public.devis'::regclass AND NOT tgisinternal))
UNION ALL SELECT 13, 'devis séparés : '||coalesce((SELECT string_agg(format('%s → %s [%s, %s]', aff, numero, type, st),' ; ' ORDER BY aff, numero) FROM s),'aucun')
UNION ALL SELECT 14, 'dernière modification d''un devis = '||(SELECT max(updated_at) FROM d)::text
ORDER BY 1
