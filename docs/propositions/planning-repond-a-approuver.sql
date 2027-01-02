-- PROPOSITION (lot 2.33, « Mon planning répond ») : à approuver par Gabin. NON APPLIQUÉE.
-- Trois gestes sur « Mon planning » : « Ton planning a bougé », « Je viens » / « Je ne peux pas » (ou « Signaler un souci »),
-- « Demander un congé ». Rien n'entre dans « Absences » avant l'accord. Aucun taux, aucune heure vendue, aucune santé.
-- Ajoute : six tables fermées, leurs fonctions, deux déclencheurs (étape qui bouge, fusion de fiches), deux droits d'écran.
-- Change une seule chose à l'existant : planning_int_moi est renommée planning_int_moi_page, et une enveloppe du même nom
-- ajoute « repond: true » à sa réponse (c'est ainsi que l'écran sait, sans aucun appel de plus, que tout est en place).
-- Ne dépend d'aucune proposition en attente, et aucune ne dépend d'elle.
-- Essais : src/lib/heures/__tests__/heures-demarrage-sql.test.ts (« Mon planning répond »), retour en arrière à l'identique.
-- Retour en arrière : la section « --RETOUR » à la fin. Les réponses et les demandes sont alors perdues ; les absences restent.

DO $garde$
BEGIN
  IF to_regprocedure('public.planning_int_moi(uuid)') IS NULL OR to_regprocedure('public.planning_int_affectations(date,date,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Il faut d''abord « Mon planning » (lot 2.23) : rien n''est appliqué.';
  END IF;
  IF to_regprocedure('public.planning_int_moi_page(uuid)') IS NOT NULL OR to_regclass('public.repond_conges') IS NOT NULL THEN
    RAISE EXCEPTION 'Cette proposition est déjà appliquée.';
  END IF;
END $garde$;

-- ─── 1. Les tables : aucun accès direct ──────────────────────────────────────

-- Une ligne par personne qui a ouvert son planning : la première fois, rien n'est annoncé.
-- « envois » : les vingt dernières clés de « J'ai vu », pour qu'un envoi répété ne compte qu'une fois. Aucune heure de lecture.
CREATE TABLE public.repond_personnes (
  employe_id uuid PRIMARY KEY REFERENCES public.employes(id) ON DELETE CASCADE,
  envois uuid[] NOT NULL DEFAULT '{}'
);
-- Ce que la personne a vu en dernier : jour, chantier, étape, horaires, lieu. Rien d'autre.
CREATE TABLE public.repond_vu (
  employe_id uuid NOT NULL REFERENCES public.repond_personnes(employe_id) ON DELETE CASCADE,
  jour date NOT NULL,
  cle text NOT NULL CHECK (char_length(cle) BETWEEN 1 AND 80),
  affaire_id uuid NOT NULL,
  etape_id uuid,
  atelier boolean NOT NULL DEFAULT false,
  metier_id integer,
  type text, debut text, fin text, horaires text, lieu text,
  PRIMARY KEY (employe_id, jour, cle)
);
-- La réponse d'une personne sur une étape. « empreinte » : jour, horaires et lieu au moment de répondre.
CREATE TABLE public.repond_reponses (
  employe_id uuid NOT NULL REFERENCES public.employes(id) ON DELETE CASCADE,
  etape_id uuid NOT NULL REFERENCES public.affaire_etapes_logistiques(id) ON DELETE CASCADE,
  reponse text NOT NULL CHECK (reponse IN ('oui','non','souci')),
  mot text CHECK (char_length(mot) <= 200),
  empreinte text NOT NULL,
  PRIMARY KEY (employe_id, etape_id)
);
CREATE INDEX repond_reponses_etape ON public.repond_reponses (etape_id);
-- La date (le jour seulement) où une étape a changé de jour, d'horaire, de lieu ou de nature.
CREATE TABLE public.repond_etapes_bougees (
  etape_id uuid PRIMARY KEY REFERENCES public.affaire_etapes_logistiques(id) ON DELETE CASCADE,
  le date NOT NULL
);
-- La demande de congé vit ici : les heures, les oublis et les plannings ne la lisent pas.
CREATE TABLE public.repond_conges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employe_id uuid NOT NULL REFERENCES public.employes(id) ON DELETE CASCADE,
  du date NOT NULL,
  au date NOT NULL,
  demi text CHECK (demi IN ('AM','PM')),
  type text NOT NULL CHECK (type IN ('conges','rtt')),
  mot text CHECK (char_length(mot) <= 200),
  statut text NOT NULL DEFAULT 'demandee' CHECK (statut IN ('demandee','acceptee','refusee','retiree')),
  reponse_mot text CHECK (char_length(reponse_mot) <= 200),
  demandee_le timestamptz NOT NULL DEFAULT now(),
  repondu_le timestamptz,
  repondu_par uuid,
  absence_id uuid REFERENCES public.absences(id) ON DELETE SET NULL,
  cle uuid UNIQUE,
  CHECK (au >= du AND (demi IS NULL OR du = au))
);
CREATE INDEX repond_conges_personne ON public.repond_conges (employe_id, du);
CREATE INDEX repond_conges_attente ON public.repond_conges (du) WHERE statut = 'demandee';

-- Un secret qui ne sort jamais de la base : il scelle chaque changement annoncé, pour que « J'ai vu » ne puisse
-- renvoyer que ce que la base a elle-même dit (sans quoi un chantier inventé livrerait son nom).
CREATE TABLE public.repond_secret (valeur text NOT NULL);
INSERT INTO public.repond_secret (valeur) VALUES (gen_random_uuid()::text || gen_random_uuid()::text);

ALTER TABLE public.repond_secret ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repond_personnes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repond_vu ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repond_reponses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repond_etapes_bougees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repond_conges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.repond_secret, public.repond_personnes, public.repond_vu, public.repond_reponses, public.repond_etapes_bougees, public.repond_conges FROM PUBLIC, anon, authenticated, service_role;

-- ─── 2. Les petites lectures internes ────────────────────────────────────────

CREATE FUNCTION public.repond_int_titre(_type text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $f$
  SELECT CASE _type WHEN 'montage' THEN 'montage' WHEN 'demontage' THEN 'démontage' WHEN 'rotation' THEN 'rotation' WHEN 'permanence' THEN 'permanence'
    WHEN 'finitions' THEN 'finitions' WHEN 'chargement' THEN 'chargement' WHEN 'dechargement' THEN 'déchargement' WHEN 'tracage' THEN 'traçage'
    WHEN 'livraison' THEN 'livraison' WHEN 'appro' THEN 'appro' WHEN 'emballage' THEN 'emballage' ELSE 'étape' END $f$;
-- « jeudi 7 »
CREATE FUNCTION public.repond_int_jour(_d date) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $f$
  SELECT (ARRAY['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'])[extract(dow FROM _d)::integer + 1] || ' ' || extract(day FROM _d)::integer $f$;
CREATE FUNCTION public.repond_int_salarie(_employe uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce((SELECT e.type_contrat::text IN ('CDI','CDD') FROM public.employes e WHERE e.id = _employe), false) $f$;
-- Qui peut demander un congé : fiche active en CDI ou CDD (un intermittent donne ses dispos).
CREATE FUNCTION public.repond_int_peut_conge(_employe uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT EXISTS (SELECT 1 FROM public.employes e WHERE e.id = _employe AND e.actif AND e.fusionne_dans IS NULL AND e.type_contrat::text IN ('CDI','CDD'))
    AND coalesce(public.heures_int_regime(_employe) <> 'intermittent', true) $f$;

-- Les mêmes affectations que « Mon planning » (planning_int_affectations), réduites à ce qui se voit : jour, chantier, étape, horaires, lieu.
CREATE FUNCTION public.repond_int_lignes(_employe uuid, _du date, _au date)
RETURNS TABLE (jour date, cle text, affaire_id uuid, etape_id uuid, atelier boolean, metier_id integer, type text, debut text, fin text, horaires text, lieu text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT DISTINCT ON (q.jour, k.cle) q.jour, k.cle, q.affaire_id, q.etape_id, q.atelier, CASE WHEN q.atelier THEN q.metier_id END, q.type,
    to_char(q.debut, 'HH24:MI'), to_char(q.fin, 'HH24:MI'), left(nullif(btrim(g.horaire_libre), ''), 500),
    CASE WHEN NOT q.atelier THEN left(nullif(btrim(coalesce(g.lieu_libre, a.lieu)), ''), 500) END
  FROM public.planning_int_affectations(_du, _au, _employe) q
    CROSS JOIN LATERAL (SELECT coalesce(q.etape_id::text, q.affaire_id::text || ':' || coalesce(q.metier_id::text, '')) AS cle) k
    JOIN public.affaires a ON a.id = q.affaire_id LEFT JOIN public.affaire_etapes_logistiques g ON g.id = q.etape_id
  ORDER BY q.jour, k.cle, q.chef DESC, q.id $f$;

-- Le sceau d'une ligne annoncée à une personne : sans heure de lecture, il vaut aussi après un envoi différé.
CREATE FUNCTION public.repond_int_sceau(_employe uuid, _ligne jsonb) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT encode(sha256(convert_to(s.valeur || '|' || _employe::text || '|' || _ligne::text, 'UTF8')), 'hex') FROM public.repond_secret s $f$;

-- Ce qui a bougé entre ce que la personne a vu et son planning d'aujourd'hui, dans les quatorze jours. Lecture seule.
-- Les jours plus lointains sont notés à la première ouverture : ils ne sont pas « nouveaux » quand la fenêtre les atteint.
CREATE FUNCTION public.repond_int_ecarts(_employe uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  WITH x AS (SELECT public.heures_int_aujourdhui() AS j),
  cur AS (SELECT l.* FROM x, public.repond_int_lignes(_employe, x.j, x.j + 365) l WHERE EXISTS (SELECT 1 FROM public.repond_personnes p WHERE p.employe_id = _employe)),
  vieux AS (SELECT v.jour, v.cle, v.affaire_id, v.etape_id, v.atelier, v.metier_id, v.type, v.debut, v.fin, v.horaires, v.lieu FROM public.repond_vu v, x WHERE v.employe_id = _employe AND v.jour >= x.j),
  paire AS (SELECT to_jsonb(o.*) AS avant, to_jsonb(c.*) AS apres, coalesce(c.cle, o.cle) AS cle, o.jour AS oj, c.jour AS cj,
      (c.cle IS NOT NULL AND o.cle IS NOT NULL) AS deux,
      (c.type, c.debut, c.fin, c.horaires, c.lieu, c.affaire_id) IS DISTINCT FROM (o.type, o.debut, o.fin, o.horaires, o.lieu, o.affaire_id) AS differe
    FROM cur c FULL JOIN vieux o ON o.jour = c.jour AND o.cle = c.cle),
  retires AS (SELECT avant, cle, row_number() OVER (PARTITION BY cle ORDER BY oj) AS n FROM paire WHERE NOT deux AND apres IS NULL),
  ajoutes AS (SELECT apres, cle, row_number() OVER (PARTITION BY cle ORDER BY cj) AS n FROM paire WHERE NOT deux AND avant IS NULL),
  -- La même étape un autre jour : déplacée, plutôt que retirée puis ajoutée.
  items AS (SELECT avant, apres FROM paire WHERE deux AND differe
    UNION ALL SELECT r.avant, a.apres FROM retires r FULL JOIN ajoutes a ON a.cle = r.cle AND a.n = r.n),
  vus AS (SELECT i.avant, i.apres, coalesce(i.apres, i.avant) AS ref FROM items i, x
    WHERE least((i.avant->>'jour')::date, (i.apres->>'jour')::date) <= x.j + 13)
  SELECT coalesce(jsonb_agg(jsonb_build_object(
      'genre', CASE WHEN v.avant IS NULL THEN 'nouveau' WHEN v.apres IS NULL THEN 'retire' ELSE 'change' END,
      'avant', v.avant, 'apres', v.apres, 'numero', a.numero, 'nom', a.nom, 'metier', m.libelle,
      'sceau', CASE WHEN v.apres IS NOT NULL THEN public.repond_int_sceau(_employe, v.apres) END)
    ORDER BY v.ref->>'jour', a.numero, v.ref->>'cle'), '[]'::jsonb)
  FROM vus v LEFT JOIN public.affaires a ON a.id = (v.ref->>'affaire_id')::uuid LEFT JOIN public.metiers m ON m.id = (v.ref->>'metier_id')::integer $f$;

-- La première ouverture n'annonce rien : elle note ce qui est vu. Les jours passés s'oublient.
CREATE FUNCTION public.repond_int_ouvrir(_employe uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE j date := public.heures_int_aujourdhui();
BEGIN
  DELETE FROM public.repond_vu WHERE employe_id = _employe AND jour < j;
  INSERT INTO public.repond_personnes (employe_id) VALUES (_employe) ON CONFLICT (employe_id) DO NOTHING;
  IF FOUND THEN
    INSERT INTO public.repond_vu (employe_id, jour, cle, affaire_id, etape_id, atelier, metier_id, type, debut, fin, horaires, lieu)
    SELECT _employe, l.* FROM public.repond_int_lignes(_employe, j, j + 365) l ON CONFLICT DO NOTHING;
  END IF;
END $f$;

-- « J'ai vu » : exactement les changements affichés. Ce qui aurait bougé entre-temps sera annoncé à son tour.
CREATE FUNCTION public.repond_int_vu(_employe uuid, _changements jsonb, _cle uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE k uuid[]; x jsonb;
BEGIN
  IF jsonb_typeof(_changements) IS DISTINCT FROM 'array' OR jsonb_array_length(_changements) > 300 THEN RAISE EXCEPTION 'Envoi illisible'; END IF;
  PERFORM public.repond_int_ouvrir(_employe);
  SELECT p.envois INTO k FROM public.repond_personnes p WHERE p.employe_id = _employe FOR UPDATE;
  IF _cle IS NOT NULL AND _cle = ANY (k) THEN RETURN; END IF;
  FOR x IN SELECT value FROM jsonb_array_elements(_changements) LOOP
    IF jsonb_typeof(x->'avant') = 'object' THEN
      DELETE FROM public.repond_vu WHERE employe_id = _employe AND jour = (x->'avant'->>'jour')::date AND cle = x->'avant'->>'cle';
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(_changements) i WHERE jsonb_typeof(i.value->'apres') = 'object'
      AND i.value->>'sceau' IS DISTINCT FROM public.repond_int_sceau(_employe, i.value->'apres')) THEN RAISE EXCEPTION 'Envoi illisible'; END IF;
  FOR x IN SELECT value->'apres' FROM jsonb_array_elements(_changements) WHERE jsonb_typeof(value->'apres') = 'object' LOOP
    INSERT INTO public.repond_vu (employe_id, jour, cle, affaire_id, etape_id, atelier, metier_id, type, debut, fin, horaires, lieu)
    VALUES (_employe, (x->>'jour')::date, x->>'cle', (x->>'affaire_id')::uuid, (x->>'etape_id')::uuid, coalesce((x->>'atelier')::boolean, false),
      (x->>'metier_id')::integer, left(x->>'type', 40), left(x->>'debut', 5), left(x->>'fin', 5), left(x->>'horaires', 500), left(x->>'lieu', 500))
    ON CONFLICT (employe_id, jour, cle) DO UPDATE SET affaire_id = EXCLUDED.affaire_id, etape_id = EXCLUDED.etape_id, atelier = EXCLUDED.atelier,
      metier_id = EXCLUDED.metier_id, type = EXCLUDED.type, debut = EXCLUDED.debut, fin = EXCLUDED.fin, horaires = EXCLUDED.horaires, lieu = EXCLUDED.lieu;
  END LOOP;
  IF _cle IS NOT NULL THEN
    UPDATE public.repond_personnes SET envois = (array_append(envois, _cle))[greatest(1, cardinality(envois) - 18):] WHERE employe_id = _employe;
  END IF;
END $f$;

-- Les jours d'une personne sur une étape, et l'empreinte de ce qui, en changeant, redemande sa réponse.
CREATE FUNCTION public.repond_int_etape(_employe uuid, _etape uuid, OUT premier date, OUT debut time, OUT empreinte text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT min(q.jour), g.heure_debut,
    md5(jsonb_build_array(g.horaire_libre, coalesce(g.lieu_libre, a.lieu), g.heure_debut, g.heure_fin, jsonb_agg(DISTINCT q.jour))::text)
  FROM public.affaire_etapes_logistiques g JOIN public.affaires a ON a.id = g.affaire_id,
    LATERAL public.planning_int_affectations(g.date_debut - 31, coalesce(g.date_fin, g.date_debut) + 31, _employe) q
  WHERE g.id = _etape AND g.statut::text <> 'annule' AND q.etape_id = g.id
  GROUP BY g.id, a.id $f$;
CREATE FUNCTION public.repond_int_commence(_premier date, _debut time) RETURNS boolean LANGUAGE sql STABLE SET search_path TO 'public' AS $f$
  SELECT _premier < public.heures_int_aujourdhui()
    OR (_premier = public.heures_int_aujourdhui() AND _debut IS NOT NULL AND (now() AT TIME ZONE 'Europe/Paris')::time >= _debut) $f$;
CREATE FUNCTION public.repond_int_etat(_reponse text, _donnee text, _actuelle text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $f$
  SELECT CASE WHEN _reponse = 'oui' AND _donnee IS DISTINCT FROM _actuelle THEN 'a_redemander' ELSE _reponse END $f$;

CREATE FUNCTION public.repond_int_demandes(_employe uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', d.id, 'du', d.du, 'au', d.au, 'demi', d.demi, 'type', d.type, 'mot', d.mot,
      'statut', d.statut, 'reponse_mot', d.reponse_mot)) ORDER BY d.du DESC, d.demandee_le DESC), '[]'::jsonb)
  FROM (SELECT * FROM public.repond_conges c WHERE c.employe_id = _employe AND (c.statut = 'demandee' OR c.au >= public.heures_int_aujourdhui() - 60)
    ORDER BY c.du DESC LIMIT 30) d $f$;

-- Tout ce que « Mon planning » ajoute, pour une personne.
CREATE FUNCTION public.repond_int_page(_employe uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  WITH x AS (SELECT public.heures_int_aujourdhui() AS j),
  s AS (SELECT DISTINCT l.etape_id FROM x, public.repond_int_lignes(_employe, x.j, x.j + 13) l WHERE l.etape_id IS NOT NULL)
  SELECT jsonb_build_object(
    'mode', CASE WHEN public.repond_int_salarie(_employe) THEN 'souci' ELSE 'reponse' END,
    'changements', public.repond_int_ecarts(_employe),
    'etapes', (SELECT coalesce(jsonb_object_agg(s.etape_id, jsonb_strip_nulls(jsonb_build_object(
          'etat', public.repond_int_etat(r.reponse, r.empreinte, e.empreinte), 'mot', r.mot, 'commence', public.repond_int_commence(e.premier, e.debut)))), '{}'::jsonb)
        FROM s CROSS JOIN LATERAL public.repond_int_etape(_employe, s.etape_id) e
          LEFT JOIN public.repond_reponses r ON r.employe_id = _employe AND r.etape_id = s.etape_id
        WHERE e.premier IS NOT NULL),
    'conge', public.repond_int_peut_conge(_employe),
    'aujourdhui', (SELECT j FROM x),
    'demandes', public.repond_int_demandes(_employe)) $f$;

-- Qui prévenir d'un refus ou d'un souci : le chef de projet et le chargé d'affaires du chantier, la logistique, et ceux qui
-- modifient l'étape en étant eux-mêmes placés sur ce chantier. « _sauf » : la personne qui répond. Personne : les administrateurs.
CREATE FUNCTION public.repond_int_responsables(_affaire uuid, _sauf uuid DEFAULT NULL) RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  WITH d AS (
    SELECT q.uid FROM (
      SELECT a.chef_projet_id AS uid FROM public.affaires a WHERE a.id = _affaire
      UNION SELECT a.charge_affaires_id FROM public.affaires a WHERE a.id = _affaire
      UNION SELECT e.profile_id FROM public.affaire_roles r JOIN public.employes e ON e.id = r.employe_id WHERE r.affaire_id = _affaire AND r.role::text IN ('responsable_projet','charge_affaires')
      UNION SELECT ur.user_id FROM public.user_roles ur WHERE ur.role::text = 'logistique' AND ur.status::text <> 'desactive'
      UNION SELECT ur.user_id FROM public.user_roles ur JOIN public.role_capabilities rc ON rc.role = ur.role AND rc.capability = 'logistique.etape.edit' AND rc.granted
        WHERE ur.status::text <> 'desactive' AND EXISTS (SELECT 1 FROM public.assignations s JOIN public.employes e ON e.id = s.employe_id WHERE s.affaire_id = _affaire AND e.profile_id = ur.user_id)
    ) q WHERE q.uid IS NOT NULL AND q.uid IS DISTINCT FROM _sauf AND public.heures_int_compte_actif(q.uid)
  )
  SELECT d.uid FROM d
  UNION ALL
  SELECT DISTINCT ur.user_id FROM public.user_roles ur WHERE NOT EXISTS (SELECT 1 FROM d) AND ur.role::text = 'admin' AND ur.status::text <> 'desactive'
    AND ur.user_id IS DISTINCT FROM _sauf $f$;

-- ─── 3. Les gestes, une seule fois écrits pour le téléphone et le compte ─────

CREATE FUNCTION public.repond_int_repondre(_employe uuid, _etape uuid, _reponse text, _mot text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE e record; v_mot text; avant public.repond_reponses; g record; p record; u uuid;
BEGIN
  IF _reponse IS NULL OR _reponse NOT IN ('oui','non','souci') THEN RAISE EXCEPTION 'Réponse inconnue'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('repond:' || _employe::text, 0));
  SELECT * INTO e FROM public.repond_int_etape(_employe, _etape);
  IF e.premier IS NULL THEN RAISE EXCEPTION 'Tu n''es pas (ou plus) placé sur cette étape.'; END IF;
  IF public.repond_int_commence(e.premier, e.debut) THEN RAISE EXCEPTION 'L''étape a commencé : appelle ton chef.'; END IF;
  IF public.repond_int_salarie(_employe) AND _reponse <> 'souci' THEN RAISE EXCEPTION 'Tu es salarié : signale un souci, ou parles-en à ton chef.'; END IF;
  IF NOT public.repond_int_salarie(_employe) AND _reponse = 'souci' THEN RAISE EXCEPTION 'Réponds « Je viens » ou « Je ne peux pas ».'; END IF;
  v_mot := CASE WHEN _reponse <> 'oui' THEN left(nullif(btrim(_mot), ''), 200) END;
  IF _reponse = 'souci' AND v_mot IS NULL THEN RAISE EXCEPTION 'Écris un mot sur le souci.'; END IF;
  SELECT * INTO avant FROM public.repond_reponses r WHERE r.employe_id = _employe AND r.etape_id = _etape;
  INSERT INTO public.repond_reponses (employe_id, etape_id, reponse, mot, empreinte) VALUES (_employe, _etape, _reponse, v_mot, e.empreinte)
    ON CONFLICT (employe_id, etape_id) DO UPDATE SET reponse = EXCLUDED.reponse, mot = EXCLUDED.mot, empreinte = EXCLUDED.empreinte;
  -- Un refus ou un souci prévient, une fois. Le mot reste sur l'étape : il ne part pas dans les notifications.
  IF _reponse <> 'oui' AND (avant.reponse IS DISTINCT FROM _reponse OR avant.mot IS DISTINCT FROM v_mot OR avant.empreinte IS DISTINCT FROM e.empreinte) THEN
    SELECT x.affaire_id, x.type::text AS type, a.numero INTO g FROM public.affaire_etapes_logistiques x JOIN public.affaires a ON a.id = x.affaire_id WHERE x.id = _etape;
    SELECT x.prenom || ' ' || x.nom AS nom, x.profile_id INTO p FROM public.employes x WHERE x.id = _employe;
    FOR u IN SELECT public.repond_int_responsables(g.affaire_id, p.profile_id) LOOP
        PERFORM public.create_notification(u, 'mission_probleme'::public.notification_type,
          CASE _reponse WHEN 'non' THEN 'Ne peut pas venir' ELSE 'Souci signalé' END,
          format('%s %s : %s %s, %s.', p.nom, CASE _reponse WHEN 'non' THEN 'ne peut pas venir' ELSE 'signale un souci' END,
            public.repond_int_titre(g.type), g.numero, public.repond_int_jour(e.premier)),
          '/logistique', jsonb_build_object('etape_id', _etape, 'employe_id', _employe));
    END LOOP;
  END IF;
END $f$;

CREATE FUNCTION public.repond_int_conge(_employe uuid, _du date, _au date, _demi text, _type text, _mot text, _cle uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE d public.repond_conges; v_id uuid; v_mot text := left(nullif(btrim(_mot), ''), 200); p record; u uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('conge:' || _employe::text, 0));
  IF _cle IS NOT NULL THEN
    SELECT * INTO d FROM public.repond_conges c WHERE c.cle = _cle;
    IF d.id IS NOT NULL THEN
      IF d.employe_id <> _employe THEN RAISE EXCEPTION 'Envoi illisible'; END IF;
      RETURN d.id;
    END IF;
  END IF;
  IF NOT public.repond_int_peut_conge(_employe) THEN RAISE EXCEPTION 'Les demandes de congé sont pour les salariés en CDI ou CDD.'; END IF;
  IF _type IS NULL OR _type NOT IN ('conges','rtt') THEN RAISE EXCEPTION 'Choisis congé ou RTT. Pour un arrêt maladie, préviens ton chef et la RH.'; END IF;
  IF _du IS NULL OR _au IS NULL THEN RAISE EXCEPTION 'Choisis les deux dates.'; END IF;
  IF _au < _du THEN RAISE EXCEPTION 'La date de fin est avant la date de début.'; END IF;
  IF _du < public.heures_int_aujourdhui() THEN RAISE EXCEPTION 'Cette date est passée.'; END IF;
  IF _au - _du >= 60 THEN RAISE EXCEPTION 'Une demande couvre 60 jours au plus.'; END IF;
  IF _du > public.heures_int_aujourdhui() + 730 THEN RAISE EXCEPTION 'Cette date est trop lointaine.'; END IF;
  IF _demi IS NOT NULL AND _demi NOT IN ('AM','PM') THEN RAISE EXCEPTION 'Demi-journée inconnue'; END IF;
  IF _demi IS NOT NULL AND _du <> _au THEN RAISE EXCEPTION 'La demi-journée se demande pour un seul jour.'; END IF;
  -- Le matin et l'après-midi d'un même jour ne se chevauchent pas.
  IF EXISTS (SELECT 1 FROM public.repond_conges c WHERE c.employe_id = _employe AND c.statut = 'demandee' AND c.du <= _au AND c.au >= _du
      AND (c.demi IS NULL OR _demi IS NULL OR c.demi = _demi)) THEN
    RAISE EXCEPTION 'Tu as déjà une demande sur ces jours-là.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.absences a WHERE a.employe_id = _employe AND a.date_debut <= _au AND a.date_fin >= _du
      AND (a.demi_journee IS NULL OR a.demi_journee::text = 'JOURNEE' OR _demi IS NULL OR a.demi_journee::text = _demi)) THEN
    RAISE EXCEPTION 'Une absence est déjà notée sur ces jours-là.';
  END IF;
  INSERT INTO public.repond_conges (employe_id, du, au, demi, type, mot, cle) VALUES (_employe, _du, _au, _demi, _type, v_mot, _cle) RETURNING id INTO v_id;
  SELECT x.prenom || ' ' || x.nom AS nom, x.profile_id INTO p FROM public.employes x WHERE x.id = _employe;
  FOR u IN SELECT DISTINCT ur.user_id FROM public.user_roles ur WHERE ur.role::text IN ('admin','rh') AND ur.status::text <> 'desactive' LOOP
    IF u IS DISTINCT FROM p.profile_id THEN
      PERFORM public.create_notification(u, 'absence_demandee'::public.notification_type, 'Demande de congé',
        format('%s demande un congé %s.', p.nom, CASE WHEN _du = _au THEN 'le ' || to_char(_du, 'DD/MM/YYYY') ELSE 'du ' || to_char(_du, 'DD/MM/YYYY') || ' au ' || to_char(_au, 'DD/MM/YYYY') END),
        '/absences', jsonb_build_object('demande_id', v_id));
    END IF;
  END LOOP;
  RETURN v_id;
END $f$;

CREATE FUNCTION public.repond_int_retirer(_employe uuid, _id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE d public.repond_conges;
BEGIN
  SELECT * INTO d FROM public.repond_conges c WHERE c.id = _id AND c.employe_id = _employe FOR UPDATE;
  IF d.id IS NULL THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
  IF d.statut = 'retiree' THEN RETURN; END IF;
  IF d.statut <> 'demandee' THEN RAISE EXCEPTION 'Trop tard : ta demande a déjà été traitée.'; END IF;
  UPDATE public.repond_conges SET statut = 'retiree' WHERE id = _id;
END $f$;

-- Un geste du téléphone ou du compte : le refus se rend en clair, l'appel reste compté.
CREATE FUNCTION public.repond_int_geste(_employe uuid, _geste text, _p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  BEGIN
    IF _geste = 'vu' THEN PERFORM public.repond_int_vu(_employe, _p->'changements', (_p->>'cle')::uuid);
    ELSIF _geste = 'repondre' THEN PERFORM public.repond_int_repondre(_employe, (_p->>'etape')::uuid, _p->>'reponse', _p->>'mot');
    ELSIF _geste = 'conge' THEN PERFORM public.repond_int_conge(_employe, (_p->>'du')::date, (_p->>'au')::date, _p->>'demi', _p->>'type', _p->>'mot', (_p->>'cle')::uuid);
    ELSIF _geste = 'retirer' THEN PERFORM public.repond_int_retirer(_employe, (_p->>'id')::uuid);
    END IF;
    PERFORM public.repond_int_ouvrir(_employe);
  EXCEPTION WHEN raise_exception OR invalid_parameter_value OR check_violation OR invalid_text_representation OR invalid_datetime_format OR datetime_field_overflow OR not_null_violation THEN
    RETURN jsonb_build_object('acces', 'ouvert', 'erreur', CASE WHEN SQLSTATE = 'P0001' THEN SQLERRM ELSE 'Envoi illisible' END);
  END;
  RETURN jsonb_build_object('acces', 'ouvert') || public.repond_int_page(_employe);
END $f$;

-- La porte du téléphone : la même que les heures (téléphone confirmé, limite d'appels).
CREATE FUNCTION public.repond_int_tel(_jeton text, _geste text, _p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE a record;
BEGIN
  SELECT * INTO a FROM public.heures_int_acces(_jeton);
  IF a.etat <> 'ouvert' THEN RETURN public.heures_int_porte(a.etat, a.intervenant); END IF;
  RETURN public.repond_int_geste(a.employe, _geste, _p);
END $f$;
CREATE FUNCTION public.repond_int_compte(_geste text, _p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE v_moi uuid := public.heures_int_ma_fiche();
BEGIN
  IF auth.uid() IS NULL OR auth.jwt()->>'client_id' IS NOT NULL OR NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF v_moi IS NULL THEN RETURN jsonb_build_object('acces', 'sans_fiche'); END IF;
  RETURN public.repond_int_geste(v_moi, _geste, _p);
END $f$;

CREATE FUNCTION public.repond_tel_lire(_jeton text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.repond_int_tel(_jeton, 'lire', '{}') $f$;
CREATE FUNCTION public.repond_tel_vu(_jeton text, _changements jsonb, _cle uuid DEFAULT NULL) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.repond_int_tel(_jeton, 'vu', jsonb_build_object('changements', _changements, 'cle', _cle)) $f$;
CREATE FUNCTION public.repond_tel_repondre(_jeton text, _etape uuid, _reponse text, _mot text DEFAULT NULL) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.repond_int_tel(_jeton, 'repondre', jsonb_build_object('etape', _etape, 'reponse', _reponse, 'mot', _mot)) $f$;
CREATE FUNCTION public.repond_tel_conge(_jeton text, _du date, _au date, _demi text, _type text, _mot text, _cle uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.repond_int_tel(_jeton, 'conge', jsonb_build_object('du', _du, 'au', _au, 'demi', _demi, 'type', _type, 'mot', _mot, 'cle', _cle)) $f$;
CREATE FUNCTION public.repond_tel_retirer(_jeton text, _id uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.repond_int_tel(_jeton, 'retirer', jsonb_build_object('id', _id)) $f$;

CREATE FUNCTION public.repond_moi_lire() RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.repond_int_compte('lire', '{}') $f$;
CREATE FUNCTION public.repond_moi_vu(_changements jsonb, _cle uuid DEFAULT NULL) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.repond_int_compte('vu', jsonb_build_object('changements', _changements, 'cle', _cle)) $f$;
CREATE FUNCTION public.repond_moi_repondre(_etape uuid, _reponse text, _mot text DEFAULT NULL) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.repond_int_compte('repondre', jsonb_build_object('etape', _etape, 'reponse', _reponse, 'mot', _mot)) $f$;
CREATE FUNCTION public.repond_moi_conge(_du date, _au date, _demi text, _type text, _mot text, _cle uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.repond_int_compte('conge', jsonb_build_object('du', _du, 'au', _au, 'demi', _demi, 'type', _type, 'mot', _mot, 'cle', _cle)) $f$;
CREATE FUNCTION public.repond_moi_retirer(_id uuid) RETURNS jsonb LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.repond_int_compte('retirer', jsonb_build_object('id', _id)) $f$;

-- ─── 4. Au bureau : qui a vu, qui répond ─────────────────────────────────────

-- Seulement les étapes que la personne connectée peut modifier. Aucune heure de lecture, aucun historique, aucun compteur.
CREATE FUNCTION public.repond_etapes(_etapes uuid[]) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE g record; p record; e record; j date := public.heures_int_aujourdhui(); sortie jsonb := '{}'; o jsonb; bougee boolean; etat text; qui jsonb; portee text;
BEGIN
  IF auth.uid() IS NULL OR auth.jwt()->>'client_id' IS NOT NULL OR NOT public.heures_int_compte_actif(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  IF NOT public.user_has_cap('logistique.etape.edit') THEN RETURN sortie; END IF;
  portee := public.user_cap_scope('logistique.etape.edit');
  FOR g IN SELECT x.id, x.affaire_id FROM public.affaire_etapes_logistiques x
      WHERE x.id = ANY (_etapes[1:300]) AND x.statut::text <> 'annule' AND coalesce(x.date_fin, x.date_debut) >= j
        AND (portee = 'all' OR public.user_has_affaire_access(x.affaire_id)) LOOP
    o := jsonb_build_object('pas_vu', '[]'::jsonb, 'oui', '[]'::jsonb, 'non', '[]'::jsonb, 'attente', '[]'::jsonb, 'redemander', '[]'::jsonb, 'souci', '[]'::jsonb);
    bougee := EXISTS (SELECT 1 FROM public.repond_etapes_bougees b WHERE b.etape_id = g.id AND b.le > j - 7)
      OR EXISTS (SELECT 1 FROM public.assignations s WHERE s.etape_logistique_id = g.id AND s.created_at > now() - interval '7 days');
    FOR p IN SELECT coalesce(s.employe_id, i.employe_id) AS employe, coalesce(f.prenom, i.prenom) AS prenom, coalesce(f.nom, i.nom) AS nom, min(s.date) AS premier
        FROM public.assignations s LEFT JOIN public.dispos_intervenants i ON i.id = s.dispos_intervenant_id LEFT JOIN public.employes f ON f.id = coalesce(s.employe_id, i.employe_id)
        WHERE s.etape_logistique_id = g.id AND s.date >= j AND NOT s.historique_terrain AND s.statut_confirmation::text <> 'refusee' AND coalesce(s.employe_id, i.employe_id, i.id) IS NOT NULL
        GROUP BY 1, 2, 3 ORDER BY 2, 3 LOOP
      qui := jsonb_build_object('prenom', p.prenom, 'nom', p.nom);
      IF bougee AND p.premier <= j + 13 AND (p.employe IS NULL OR NOT EXISTS (SELECT 1 FROM public.repond_personnes r WHERE r.employe_id = p.employe)
          OR EXISTS (SELECT 1 FROM (SELECT l.jour, true AS ici, l.type, l.debut, l.fin, l.horaires, l.lieu FROM public.repond_int_lignes(p.employe, j, j + 365) l WHERE l.cle = g.id::text) c
            FULL JOIN (SELECT v.jour, true AS ici, v.type, v.debut, v.fin, v.horaires, v.lieu FROM public.repond_vu v WHERE v.employe_id = p.employe AND v.cle = g.id::text AND v.jour >= j) o2 USING (jour)
            WHERE c.ici IS NULL OR o2.ici IS NULL OR (c.type, c.debut, c.fin, c.horaires, c.lieu) IS DISTINCT FROM (o2.type, o2.debut, o2.fin, o2.horaires, o2.lieu))) THEN
        o := jsonb_set(o, '{pas_vu}', (o->'pas_vu') || qui);
      END IF;
      SELECT r.reponse, r.mot, r.empreinte INTO e FROM public.repond_reponses r WHERE r.employe_id = p.employe AND r.etape_id = g.id;
      IF p.employe IS NOT NULL AND public.repond_int_salarie(p.employe) THEN
        IF e.reponse = 'souci' THEN o := jsonb_set(o, '{souci}', (o->'souci') || (qui || jsonb_build_object('mot', e.mot))); END IF;
      ELSE
        etat := CASE WHEN e.reponse IS NULL OR e.reponse = 'souci' THEN 'attente'
          ELSE public.repond_int_etat(e.reponse, e.empreinte, (SELECT k.empreinte FROM public.repond_int_etape(p.employe, g.id) k)) END;
        etat := CASE etat WHEN 'a_redemander' THEN 'redemander' ELSE etat END;
        o := jsonb_set(o, ARRAY[etat], (o->etat) || (qui || CASE WHEN etat = 'non' AND e.mot IS NOT NULL THEN jsonb_build_object('mot', e.mot) ELSE '{}'::jsonb END));
      END IF;
    END LOOP;
    IF EXISTS (SELECT 1 FROM jsonb_each(o) k WHERE jsonb_array_length(k.value) > 0) THEN sortie := sortie || jsonb_build_object(g.id::text, o); END IF;
  END LOOP;
  RETURN sortie;
END $f$;

-- Les demandes à traiter : la RH et les administrateurs, comme pour une absence.
CREATE FUNCTION public.repond_conges_a_traiter() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.uid() IS NULL OR auth.jwt()->>'client_id' IS NOT NULL OR NOT public.heures_int_compte_actif(auth.uid())
    OR NOT (public.is_admin() OR public.rh_int_compte()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', d.id, 'personne', e.prenom || ' ' || e.nom, 'metier', m.libelle,
        'du', d.du, 'au', d.au, 'demi', d.demi, 'type', d.type, 'mot', d.mot))
      || jsonb_build_object(
        'peut_repondre', public.is_admin() OR public.rh_int_absence_valide(d.employe_id, true),
        'places', (SELECT coalesce(jsonb_agg(DISTINCT jsonb_build_object('jour', q.jour, 'numero', a.numero, 'nom', a.nom,
              'titre', CASE WHEN q.atelier THEN 'atelier' ELSE public.repond_int_titre(q.type) END)), '[]'::jsonb)
            FROM public.planning_int_affectations(d.du, d.au, d.employe_id) q JOIN public.affaires a ON a.id = q.affaire_id),
        'absents', (SELECT coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('nom', o.prenom || ' ' || o.nom, 'du', k.date_debut, 'au', k.date_fin,
              'demi', nullif(k.demi_journee::text, 'JOURNEE'))) ORDER BY k.date_debut, o.nom), '[]'::jsonb)
            FROM public.absences k JOIN public.employes o ON o.id = k.employe_id
            WHERE o.metier_principal_id = e.metier_principal_id AND o.id <> e.id AND o.actif AND k.valide AND k.date_debut <= d.au AND k.date_fin >= d.du),
        'deja', EXISTS (SELECT 1 FROM public.absences k WHERE k.employe_id = d.employe_id AND k.date_debut <= d.au AND k.date_fin >= d.du
            AND (k.demi_journee IS NULL OR k.demi_journee::text = 'JOURNEE' OR d.demi IS NULL OR k.demi_journee::text = d.demi)))
      ORDER BY d.du, e.nom, d.demandee_le), '[]'::jsonb)
    FROM public.repond_conges d JOIN public.employes e ON e.id = d.employe_id LEFT JOIN public.metiers m ON m.id = e.metier_principal_id
    WHERE d.statut = 'demandee');
END $f$;

-- « Accepter » crée l'absence dans « Absences », avec ses règles (raison réservée, notifications) ; « Refuser » demande un mot.
CREATE FUNCTION public.repond_conge_decider(_id uuid, _accepter boolean, _mot text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE d public.repond_conges; v_mot text := left(nullif(btrim(_mot), ''), 200); v_abs uuid; p uuid; periode text;
BEGIN
  IF auth.uid() IS NULL OR auth.jwt()->>'client_id' IS NOT NULL OR NOT public.heures_int_compte_actif(auth.uid())
    OR NOT (public.is_admin() OR public.rh_int_compte()) THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE = '42501'; END IF;
  SELECT * INTO d FROM public.repond_conges c WHERE c.id = _id FOR UPDATE;
  IF d.id IS NULL THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
  IF NOT (public.is_admin() OR public.rh_int_absence_valide(d.employe_id, true)) THEN RAISE EXCEPTION 'La direction répond à cette demande.' USING ERRCODE = '42501'; END IF;
  IF d.statut = 'retiree' THEN RAISE EXCEPTION 'La personne a retiré sa demande.'; END IF;
  IF d.statut <> 'demandee' THEN RAISE EXCEPTION 'Cette demande est déjà %.', CASE d.statut WHEN 'acceptee' THEN 'acceptée' ELSE 'refusée' END; END IF;
  IF _accepter IS NULL THEN RAISE EXCEPTION 'Réponse attendue'; END IF;
  IF _accepter THEN
    IF NOT public.repond_int_peut_conge(d.employe_id) THEN RAISE EXCEPTION 'Cette fiche n''est plus active en CDI ou CDD.'; END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('conge:' || d.employe_id::text, 0));
    IF EXISTS (SELECT 1 FROM public.absences a WHERE a.employe_id = d.employe_id AND a.date_debut <= d.au AND a.date_fin >= d.du
        AND (a.demi_journee IS NULL OR a.demi_journee::text = 'JOURNEE' OR d.demi IS NULL OR a.demi_journee::text = d.demi)) THEN
      RAISE EXCEPTION 'Une absence est déjà notée sur ces jours-là : la retirer d''abord, ou refuser.';
    END IF;
    INSERT INTO public.absences (employe_id, date_debut, date_fin, type, demi_journee, valide, created_by)
      VALUES (d.employe_id, d.du, d.au, d.type::public.absence_type, d.demi::public.demi_journee_type, true, auth.uid()) RETURNING id INTO v_abs;
  ELSIF v_mot IS NULL THEN
    RAISE EXCEPTION 'Un refus demande un mot.';
  END IF;
  UPDATE public.repond_conges SET statut = CASE WHEN _accepter THEN 'acceptee' ELSE 'refusee' END, reponse_mot = v_mot, repondu_le = now(), repondu_par = auth.uid(), absence_id = v_abs WHERE id = _id;
  SELECT e.profile_id INTO p FROM public.employes e WHERE e.id = d.employe_id;
  periode := CASE WHEN d.du = d.au THEN 'le ' || to_char(d.du, 'DD/MM/YYYY') ELSE 'du ' || to_char(d.du, 'DD/MM/YYYY') || ' au ' || to_char(d.au, 'DD/MM/YYYY') END;
  IF p IS NOT NULL THEN
    PERFORM public.create_notification(p, (CASE WHEN _accepter THEN 'absence_validee' ELSE 'system' END)::public.notification_type,
      CASE WHEN _accepter THEN 'Congé accepté' ELSE 'Congé refusé' END,
      format('Ta demande %s est %s.%s', periode, CASE WHEN _accepter THEN 'acceptée' ELSE 'refusée' END, CASE WHEN _accepter THEN '' ELSE ' Ouvre « Mon planning » pour lire le mot.' END),
      '/mon-planning', jsonb_build_object('demande_id', _id));
  END IF;
  RETURN public.repond_conges_a_traiter();
END $f$;

-- ─── 5. Une étape qui bouge ; deux fiches réunies ───────────────────────────

CREATE FUNCTION public.repond_etape_bouge() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  INSERT INTO public.repond_etapes_bougees (etape_id, le) VALUES (NEW.id, public.heures_int_aujourdhui()) ON CONFLICT (etape_id) DO UPDATE SET le = EXCLUDED.le;
  RETURN NEW;
END $f$;
CREATE TRIGGER trg_repond_etape_bouge AFTER UPDATE OF date_debut, date_fin, heure_debut, heure_fin, horaire_libre, lieu_libre, type ON public.affaire_etapes_logistiques
  FOR EACH ROW WHEN (ROW(OLD.date_debut, OLD.date_fin, OLD.heure_debut, OLD.heure_fin, OLD.horaire_libre, OLD.lieu_libre, OLD.type)
    IS DISTINCT FROM ROW(NEW.date_debut, NEW.date_fin, NEW.heure_debut, NEW.heure_fin, NEW.horaire_libre, NEW.lieu_libre, NEW.type))
  EXECUTE FUNCTION public.repond_etape_bouge();

CREATE FUNCTION public.repond_suivre_fusion() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  UPDATE public.repond_conges SET employe_id = NEW.fusionne_dans WHERE employe_id = NEW.id;
  INSERT INTO public.repond_reponses (employe_id, etape_id, reponse, mot, empreinte)
    SELECT NEW.fusionne_dans, r.etape_id, r.reponse, r.mot, r.empreinte FROM public.repond_reponses r WHERE r.employe_id = NEW.id ON CONFLICT DO NOTHING;
  DELETE FROM public.repond_reponses WHERE employe_id = NEW.id;
  DELETE FROM public.repond_personnes WHERE employe_id = NEW.id;
  RETURN NEW;
END $f$;
CREATE TRIGGER trg_repond_suivre_fusion AFTER UPDATE OF fusionne_dans ON public.employes FOR EACH ROW
  WHEN (NEW.fusionne_dans IS NOT NULL AND NEW.fusionne_dans IS DISTINCT FROM OLD.fusionne_dans) EXECUTE FUNCTION public.repond_suivre_fusion();

-- ─── 6. Le connecteur : lire le sien, préparer une demande. Ni accepter ni refuser. ─────

CREATE FUNCTION public.repond_pret() RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $f$ SELECT true $f$;
CREATE FUNCTION public.mcp_repond_assert(_ecrire boolean) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE c text := auth.jwt()->>'client_id';
BEGIN
  IF auth.uid() IS NULL OR c IS NULL OR NOT public.heures_int_compte_actif(auth.uid()) OR NOT public.user_has_cap('api.mcp') OR NOT public.is_feature_flag_enabled('mcp_v1')
    OR (_ecrire AND (NOT public.user_has_cap('api.mcp.write') OR NOT public.is_feature_flag_enabled('mcp_v2_write')))
    OR NOT EXISTS (SELECT 1 FROM public.mcp_connections x WHERE x.user_id = auth.uid() AND x.client_id = c AND x.revoked_at IS NULL)
  THEN RAISE EXCEPTION 'Accès MCP refusé' USING ERRCODE = '42501'; END IF;
END $f$;
-- Lecture seule : ne note rien comme vu.
CREATE FUNCTION public.mcp_repond_lire() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE v uuid;
BEGIN
  PERFORM public.mcp_repond_assert(false);
  v := public.heures_int_ma_fiche();
  IF v IS NULL THEN RETURN jsonb_build_object('acces', 'sans_fiche'); END IF;
  RETURN jsonb_build_object('acces', 'ouvert', 'deja_ouvert', EXISTS (SELECT 1 FROM public.repond_personnes p WHERE p.employe_id = v),
    'changements', public.repond_int_ecarts(v), 'demandes', public.repond_int_demandes(v));
END $f$;
-- _p : {du, au, type, demi?, mot?}
CREATE FUNCTION public.mcp_repond_apercu(_arguments_hash text, _p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE v uuid; cid uuid;
BEGIN
  PERFORM public.mcp_repond_assert(true);
  v := public.heures_int_ma_fiche();
  IF v IS NULL THEN RAISE EXCEPTION 'Aucune fiche salarié n''est reliée à votre compte.'; END IF;
  IF jsonb_typeof(_p) IS DISTINCT FROM 'object' OR _p - ARRAY['du','au','type','demi','mot'] <> '{}'::jsonb THEN RAISE EXCEPTION 'Demande invalide'; END IF;
  -- Écrit pour voir, puis tout est annulé : l'aperçu passe par les mêmes règles que la confirmation.
  BEGIN
    PERFORM public.repond_int_conge(v, (_p->>'du')::date, (_p->>'au')::date, _p->>'demi', _p->>'type', _p->>'mot', NULL);
    RAISE EXCEPTION USING ERRCODE = 'P0C01', MESSAGE = 'aperçu';
  EXCEPTION WHEN SQLSTATE 'P0C01' THEN NULL;
  END;
  INSERT INTO public.mcp_write_confirmations (user_id, client_id, tool, arguments_hash, payload_hash)
    VALUES (auth.uid(), auth.jwt()->>'client_id', 'conge_demander', _arguments_hash, encode(sha256(convert_to(_p::text, 'UTF8')), 'hex')) RETURNING id INTO cid;
  INSERT INTO public.mcp_audit_log (user_id, client_id, tool, statut, confirmation_id) VALUES (auth.uid(), auth.jwt()->>'client_id', 'conge_demander', 'preview', cid);
  RETURN jsonb_build_object('demande', _p, 'confirmation_id', cid, 'expires_at', now() + interval '10 minutes');
END $f$;
CREATE FUNCTION public.mcp_repond_confirmer(_confirmation_id uuid, _arguments_hash text, _p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE c public.mcp_write_confirmations; v uuid; d uuid; sortie jsonb;
BEGIN
  BEGIN
    PERFORM public.mcp_repond_assert(true);
    SELECT * INTO c FROM public.mcp_write_confirmations WHERE id = _confirmation_id AND user_id = auth.uid()
      AND client_id = auth.jwt()->>'client_id' AND tool = 'conge_demander' FOR UPDATE;
    IF c.id IS NULL OR c.arguments_hash <> _arguments_hash OR c.payload_hash <> encode(sha256(convert_to(_p::text, 'UTF8')), 'hex')
    THEN RAISE EXCEPTION 'Confirmation inconnue ou arguments différents de l''aperçu'; END IF;
    IF c.executed_at IS NOT NULL THEN RETURN c.result || jsonb_build_object('idempotent', true); END IF;
    IF c.expires_at < now() THEN RAISE EXCEPTION 'Confirmation expirée : refaire l''aperçu'; END IF;
    v := public.heures_int_ma_fiche();
    IF v IS NULL THEN RAISE EXCEPTION 'Aucune fiche salarié n''est reliée à votre compte.'; END IF;
    d := public.repond_int_conge(v, (_p->>'du')::date, (_p->>'au')::date, _p->>'demi', _p->>'type', _p->>'mot', _confirmation_id);
    sortie := jsonb_build_object('statut', 'executed', 'id', d, 'demandes', public.repond_int_demandes(v));
    UPDATE public.mcp_write_confirmations SET executed_at = now(), result = sortie WHERE id = c.id;
    INSERT INTO public.mcp_audit_log (user_id, client_id, tool, statut, confirmation_id, nb_lignes) VALUES (auth.uid(), auth.jwt()->>'client_id', 'conge_demander', 'executed', c.id, 1);
    RETURN sortie;
  EXCEPTION WHEN OTHERS THEN
    INSERT INTO public.mcp_audit_log (user_id, client_id, tool, statut, confirmation_id)
      VALUES (auth.uid(), coalesce(auth.jwt()->>'client_id', ''), 'conge_demander', 'refused', _confirmation_id);
    RETURN jsonb_build_object('error', SQLERRM, 'statut', 'refused');
  END;
END $f$;

-- ─── 7. « Mon planning » dit que tout est en place, sans appel de plus ───────

ALTER FUNCTION public.planning_int_moi(uuid) RENAME TO planning_int_moi_page;
CREATE FUNCTION public.planning_int_moi(_employe uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.planning_int_moi_page(_employe) || jsonb_build_object('repond', true) $f$;

-- Les écrans du bureau le savent par leurs droits, déjà lus au démarrage.
INSERT INTO public.capabilities (key, label, description, category, sort_order) VALUES
  ('planning.retours.voir', 'Voir qui a vu et répondu au planning', 'Sur les étapes que la personne peut modifier : « Pas encore vu », « Je viens », « Je ne peux pas ».', 'logistique', 910),
  ('conges.repondre', 'Répondre aux demandes de congé', 'RH et administrateurs : accepter ou refuser une demande faite dans « Mon planning ».', 'rh', 80)
  ON CONFLICT (key) DO NOTHING;
INSERT INTO public.role_capabilities (role, capability, granted) VALUES
  ('admin', 'planning.retours.voir', true), ('chef_chantier', 'planning.retours.voir', true), ('commercial', 'planning.retours.voir', true),
  ('bureau_etude', 'planning.retours.voir', true), ('logistique', 'planning.retours.voir', true),
  ('admin', 'conges.repondre', true), ('rh', 'conges.repondre', true)
  ON CONFLICT (role, capability) DO UPDATE SET granted = true;

-- ─── 8. Les droits, fonction par fonction ───────────────────────────────────

DO $droits$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace
    AND (p.proname LIKE 'repond\_%' OR p.proname LIKE 'mcp\_repond\_%' OR p.proname IN ('planning_int_moi','planning_int_moi_page')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
END $droits$;
GRANT EXECUTE ON FUNCTION public.planning_int_moi(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION
  public.repond_tel_lire(text), public.repond_tel_vu(text,jsonb,uuid), public.repond_tel_repondre(text,uuid,text,text),
  public.repond_tel_conge(text,date,date,text,text,text,uuid), public.repond_tel_retirer(text,uuid)
  TO anon, authenticated;
GRANT EXECUTE ON FUNCTION
  public.repond_moi_lire(), public.repond_moi_vu(jsonb,uuid), public.repond_moi_repondre(uuid,text,text),
  public.repond_moi_conge(date,date,text,text,text,uuid), public.repond_moi_retirer(uuid),
  public.repond_etapes(uuid[]), public.repond_conges_a_traiter(), public.repond_conge_decider(uuid,boolean,text),
  public.repond_pret(), public.mcp_repond_lire(), public.mcp_repond_apercu(text,jsonb), public.mcp_repond_confirmer(uuid,text,jsonb)
  TO authenticated;

-- ═══════════ RETOUR EN ARRIÈRE (sur décision seulement) ═══════════
-- Retirer « --RETOUR » au début de chaque ligne et exécuter en une fois. Les réponses, les « J'ai vu » et les demandes sont
-- perdus ; les absences créées par « Accepter » restent dans « Absences ».
--RETOUR DELETE FROM public.role_capabilities WHERE capability IN ('planning.retours.voir', 'conges.repondre');
--RETOUR DELETE FROM public.capabilities WHERE key IN ('planning.retours.voir', 'conges.repondre');
--RETOUR DROP FUNCTION public.planning_int_moi(uuid);
--RETOUR ALTER FUNCTION public.planning_int_moi_page(uuid) RENAME TO planning_int_moi;
--RETOUR DROP TRIGGER trg_repond_etape_bouge ON public.affaire_etapes_logistiques;
--RETOUR DROP TRIGGER trg_repond_suivre_fusion ON public.employes;
--RETOUR DROP FUNCTION public.mcp_repond_confirmer(uuid,text,jsonb), public.mcp_repond_apercu(text,jsonb), public.mcp_repond_lire(), public.mcp_repond_assert(boolean), public.repond_pret();
--RETOUR DROP FUNCTION public.repond_suivre_fusion(), public.repond_etape_bouge(), public.repond_conge_decider(uuid,boolean,text), public.repond_conges_a_traiter(), public.repond_etapes(uuid[]);
--RETOUR DROP FUNCTION public.repond_moi_retirer(uuid), public.repond_moi_conge(date,date,text,text,text,uuid), public.repond_moi_repondre(uuid,text,text), public.repond_moi_vu(jsonb,uuid), public.repond_moi_lire();
--RETOUR DROP FUNCTION public.repond_tel_retirer(text,uuid), public.repond_tel_conge(text,date,date,text,text,text,uuid), public.repond_tel_repondre(text,uuid,text,text), public.repond_tel_vu(text,jsonb,uuid), public.repond_tel_lire(text);
--RETOUR DROP FUNCTION public.repond_int_compte(text,jsonb), public.repond_int_tel(text,text,jsonb), public.repond_int_geste(uuid,text,jsonb), public.repond_int_retirer(uuid,uuid), public.repond_int_conge(uuid,date,date,text,text,text,uuid), public.repond_int_repondre(uuid,uuid,text,text);
--RETOUR DROP FUNCTION public.repond_int_responsables(uuid,uuid), public.repond_int_page(uuid), public.repond_int_demandes(uuid), public.repond_int_etat(text,text,text), public.repond_int_commence(date,time), public.repond_int_etape(uuid,uuid), public.repond_int_vu(uuid,jsonb,uuid), public.repond_int_ouvrir(uuid), public.repond_int_ecarts(uuid), public.repond_int_sceau(uuid,jsonb), public.repond_int_lignes(uuid,date,date), public.repond_int_peut_conge(uuid), public.repond_int_salarie(uuid), public.repond_int_jour(date), public.repond_int_titre(text);
--RETOUR DROP TABLE public.repond_conges, public.repond_etapes_bougees, public.repond_reponses, public.repond_vu, public.repond_personnes, public.repond_secret;
