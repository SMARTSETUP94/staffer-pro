-- MON ATELIER, retouche de phrase : « 28 pièces finies » compte les pièces, comme les barres d'avancement, et non les lignes.
-- Une seule fonction du lot 2.20, encore jamais utilisée, est récrite : ni droit, ni règle, ni donnée ne change.
DO $retouche$
DECLARE d text := pg_get_functiondef('public.atelier_int_appliquer(jsonb)'::regprocedure); n text := d;
BEGIN
  IF (SELECT md5(p.prosrc) FROM pg_proc p WHERE p.oid = 'public.atelier_int_appliquer(jsonb)'::regprocedure) <> 'c32f71374b72e54efea0259c2ef5d506' THEN RAISE EXCEPTION 'La fonction a changé depuis la lecture : migration arrêtée'; END IF;
  n := replace(n, 'FOREACH h IN ARRAY noms LOOP IF public.atelier_int_finir(h::uuid, met) THEN n := n + 1; END IF; END LOOP;',
    'k := 0; FOREACH h IN ARRAY noms LOOP IF public.atelier_int_finir(h::uuid, met) THEN n := n + 1; k := k + greatest(1, coalesce((SELECT round(p.quantite) FROM public.fabrication_pieces p WHERE p.id = h::uuid), 1)); END IF; END LOOP;');
  n := replace(n, 'ELSE n || CASE WHEN n > 1 THEN '' pièces finies'' ELSE '' pièce finie'' END END));',
    'ELSE k || CASE WHEN k > 1 THEN '' pièces finies'' ELSE '' pièce finie'' END END));');
  IF length(n) - length(d) <> 125 THEN RAISE EXCEPTION 'Remplacement incomplet : migration arrêtée'; END IF;
  EXECUTE n;
END $retouche$;
