-- Essais des droits du journal sur BASE JETABLE locale uniquement, après docs/propositions/devis-journal-droits-a-approuver.sql.
\set ON_ERROR_STOP 1
SET client_min_messages = warning;
CREATE OR REPLACE FUNCTION pg_temp.egal(_nom text, _a anyelement, _b anyelement) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF _a IS DISTINCT FROM _b THEN RAISE EXCEPTION 'ÉCHEC % : % au lieu de %', _nom, _a, _b; END IF; RAISE WARNING 'ok  %', _nom; END $$;
SELECT pg_temp.egal('droits '||r||' '||p, has_table_privilege(r,'public.devis_statuts_journal',p), false)
  FROM unnest(ARRAY['anon','authenticated']) r, unnest(ARRAY['INSERT','UPDATE','DELETE']) p;
SELECT pg_temp.egal('lecture conservée pour les comptes connectés', has_table_privilege('authenticated','public.devis_statuts_journal','SELECT'), true);
SELECT pg_temp.egal('service inchangé '||p, has_table_privilege('service_role','public.devis_statuts_journal',p), true) FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) p;
SELECT pg_temp.egal('règle de lecture inchangée', (SELECT string_agg(policyname||':'||cmd,',') FROM pg_policies WHERE tablename='devis_statuts_journal'), 'devis_statuts_journal_lecture:SELECT');
SELECT pg_temp.egal('fonction toujours appelable', has_function_privilege('authenticated','public.devis_signe_refuser(uuid,text,text,boolean)','EXECUTE'), true);
-- Écritures directes : refusées par les droits de table (42501), avant même les règles de ligne.
DO $$
DECLARE r text; q text; n int := 0;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated'] LOOP
    FOREACH q IN ARRAY ARRAY[
      $q$INSERT INTO public.devis_statuts_journal(devis_id,de,vers,motif_code,auteur) VALUES (gen_random_uuid(),'signe','refuse','erreur_saisie',gen_random_uuid())$q$,
      $q$UPDATE public.devis_statuts_journal SET motif_texte='x'$q$,
      $q$DELETE FROM public.devis_statuts_journal$q$] LOOP
      EXECUTE format('SET LOCAL ROLE %I', r);
      BEGIN EXECUTE q; RESET ROLE; RAISE EXCEPTION 'ÉCHEC : écriture directe acceptée pour % : %', r, q USING ERRCODE='P0001';
      EXCEPTION WHEN insufficient_privilege THEN RESET ROLE; n := n + 1; END;
    END LOOP;
  END LOOP;
  RAISE WARNING 'ok  % écritures directes refusées (permission denied)', n;
END $$;
\echo DROITS DU JOURNAL : TOUS LES ESSAIS SONT PASSÉS
