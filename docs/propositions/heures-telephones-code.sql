-- Lot 2.22, douzième partie (30/12/2026). Un numéro déjà connu ne s'ouvre plus sous un autre nom ; un nouveau téléphone, sur une fiche qui a déjà des heures, demande le code affiché sur son écran.
-- Un ajout de colonne et des droits plus stricts. Aucune donnée existante touchée : aucun téléphone n'est encore accepté.

-- Le dernier téléphone accepté : il reste écrit quand un autre se présente sur la même fiche.
ALTER TABLE public.heures_telephones ADD COLUMN jeton_accepte text;
UPDATE public.heures_telephones SET jeton_accepte = jeton_hash WHERE statut = 'confirme';
CREATE FUNCTION public.heures_telephones_retenir() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$
BEGIN
  IF NEW.statut = 'confirme' THEN NEW.jeton_accepte := NEW.jeton_hash; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.heures_telephones_retenir() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER trg_heures_telephones_retenir BEFORE INSERT OR UPDATE ON public.heures_telephones FOR EACH ROW EXECUTE FUNCTION public.heures_telephones_retenir();

-- Quatre chiffres tirés du jeton du téléphone : lui seul et la base les connaissent.
CREATE FUNCTION public.heures_int_code(_jeton_hash text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$
  SELECT lpad((('x' || substr(md5('code:' || _jeton_hash), 1, 7))::bit(28)::integer % 10000)::text, 4, '0') $$;
-- Le code protège des heures déjà notées : une fiche encore vide s'ouvre d'un geste, comme la première fois.
CREATE FUNCTION public.heures_int_code_requis(_intervenant uuid, _employe uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.heures_telephones t JOIN public.dispos_intervenants i ON i.id = t.intervenant_id WHERE t.jeton_accepte IS NOT NULL AND (i.id = _intervenant OR i.employe_id = _employe))
    AND NOT EXISTS (SELECT 1 FROM public.heures_telephones t JOIN public.dispos_intervenants i ON i.id = t.intervenant_id WHERE i.id = _intervenant AND t.jeton_accepte = i.jeton_hash)
    AND EXISTS (SELECT 1 FROM public.heures_int_toutes h WHERE h.employe_id = _employe) $$;
-- Ce qu'un téléphone apprend tant que ses heures ne sont pas ouvertes : où en est sa demande, et son code.
CREATE FUNCTION public.heures_int_porte(_etat text, _intervenant uuid) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('acces', _etat) || coalesce((SELECT jsonb_build_object('code', public.heures_int_code(i.jeton_hash)) FROM public.dispos_intervenants i WHERE i.id = _intervenant AND _etat = 'en_attente'), '{}'::jsonb) $$;
-- Un nom en morceaux comparables : ses mots sans les particules, et d'un seul tenant (« D'Angelo » et « Dangelo », « Le Goff » et « Legoff »).
CREATE FUNCTION public.dispos_int_noms(_nom text) RETURNS text[] LANGUAGE sql STABLE SET search_path TO 'public', 'extensions' AS $$
  WITH m AS (SELECT w, w = ANY (ARRAY['de','du','da','des','di','dos','del','della','le','la','les','el','al','ben','ait','ould','van','von','der','den','st','saint']) AS particule FROM unnest(public.heures_int_mots(_nom)) w WHERE char_length(w) > 1)
  SELECT array_remove(coalesce((SELECT array_agg(m.w) FROM m WHERE NOT m.particule), (SELECT array_agg(m.w) FROM m), '{}') || regexp_replace(lower(extensions.unaccent(coalesce(_nom, ''))), '[^a-z]+', '', 'g'), '') $$;
-- La même personne ? Son nom de famille se retrouve, une faute de frappe comprise. « Momo Keita » et « Mohamed Keita » oui, « Mohamed Diallo » non.
CREATE FUNCTION public.dispos_int_meme_personne(_intervenant uuid, _prenom text, _nom text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.dispos_intervenants i WHERE i.id = _intervenant AND lower(btrim(i.nom)) = lower(btrim(_nom)))
    OR EXISTS (SELECT 1 FROM public.dispos_intervenants i LEFT JOIN public.employes e ON e.id = i.employe_id,
      unnest(public.dispos_int_noms(i.nom) || public.dispos_int_noms(e.nom)) n, unnest(public.dispos_int_noms(_nom) || public.dispos_int_noms(_prenom)) m
    WHERE i.id = _intervenant AND (n = m OR (char_length(n) >= 5 AND char_length(m) >= 5 AND public.similarity(n, m) >= 0.5))) $$;
REVOKE ALL ON FUNCTION public.heures_int_code(text), public.heures_int_code_requis(uuid, uuid), public.heures_int_porte(text, uuid), public.dispos_int_noms(text), public.dispos_int_meme_personne(uuid, text, text) FROM PUBLIC, anon, authenticated;

-- Les fonctions en service qui changent : chaque passage est remplacé dans le texte en service, et doit s'y trouver une fois exactement.
DO $maj$
DECLARE d text; r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    (1, 'public.dispos_public_identifier(text,text,text,text[],text[],text)', $a$      IF NOT r.actif THEN RAISE EXCEPTION 'Contactez l''équipe logistique' USING ERRCODE = 'P0001'; END IF;
$a$, $b$      IF NOT r.actif THEN RAISE EXCEPTION 'Contactez l''équipe logistique' USING ERRCODE = 'P0001'; END IF;
      -- Un numéro déjà connu ne s'ouvre pas sous un autre nom, et le téléphone de son propriétaire n'est pas coupé.
      IF NOT public.dispos_int_meme_personne(r.id, _prenom, _nom) THEN RAISE EXCEPTION 'Ce numéro est déjà enregistré à un autre nom. Vérifiez le numéro et le nom ; sinon, appelez votre chef' USING ERRCODE = 'P0001'; END IF;
$b$),
    (2, 'public.heures_public_contexte(text)', $a$IF a.etat <> 'ouvert' THEN RETURN jsonb_build_object('acces', a.etat); END IF;$a$, $b$IF a.etat <> 'ouvert' THEN RETURN public.heures_int_porte(a.etat, a.intervenant); END IF;$b$),
    (3, 'public.heures_public_moi(text,date)', $a$IF a.etat <> 'ouvert' THEN RETURN jsonb_build_object('acces', a.etat); END IF;$a$, $b$IF a.etat <> 'ouvert' THEN RETURN public.heures_int_porte(a.etat, a.intervenant); END IF;$b$),
    (4, 'public.heures_public_demander(text)', $a$    RETURN jsonb_build_object('acces', 'en_attente'); END IF;
  RETURN jsonb_build_object('acces', a.etat);$a$, $b$    RETURN public.heures_int_porte('en_attente', a.intervenant); END IF;
  RETURN public.heures_int_porte(a.etat, a.intervenant);$b$),
    (5, 'public.heures_telephones_reconnus()', $a$'sur', (r.sur OR a.le IS NOT NULL) AND (v_total OR e.profile_id IS DISTINCT FROM auth.uid()),$a$, $b$'sur', (r.sur OR a.le IS NOT NULL) AND NOT public.heures_int_code_requis(d.id, e.id) AND (v_total OR e.profile_id IS DISTINCT FROM auth.uid()), 'code', public.heures_int_code_requis(d.id, e.id),$b$),
    (6, 'public.heures_telephones_accepter(jsonb)', $a$    IF v_nom IS NULL THEN RAISE EXCEPTION 'Fiche inconnue ou inactive'; END IF;
$a$, $b$    IF v_nom IS NULL THEN RAISE EXCEPTION 'Fiche inconnue ou inactive'; END IF;
    -- Un nouveau téléphone sur une fiche qui en a déjà eu un : ses heures passées s'ouvriraient à qui connaît le numéro. Le chef tape le code affiché sur l'écran de la personne.
    IF public.heures_int_code_requis(d.id, v_emp) AND regexp_replace(coalesce(x->>'code', ''), '\D', '', 'g') <> public.heures_int_code(d.jeton_hash) THEN
      RAISE EXCEPTION '% : nouveau téléphone. Tapez le code à quatre chiffres affiché sur son écran', v_nom; END IF;
$b$),
    (7, 'public.heures_telephones_decider(uuid[],boolean)', $a$  -- On ne confirme pas son propre téléphone.
$a$, $b$  IF _confirmer AND EXISTS (SELECT 1 FROM public.dispos_intervenants i WHERE i.id = ANY (_ids) AND public.heures_int_code_requis(i.id, i.employe_id)) THEN
    RAISE EXCEPTION 'Nouveau téléphone sur un numéro déjà accepté : passer par « Téléphones à accepter », avec le code affiché sur son écran'; END IF;
  -- On ne confirme pas son propre téléphone.
$b$),
    (8, 'public.heures_reglages()', $a$'statut', t.statut, 'demande_le', t.demande_le)$a$, $b$'statut', t.statut, 'demande_le', t.demande_le, 'code', public.heures_int_code_requis(i.id, i.employe_id))$b$)
  ) v(n, f, a, b) ORDER BY n LOOP
    d := pg_get_functiondef(r.f::regprocedure);
    IF (length(d) - length(replace(d, r.a, ''))) / length(r.a) <> 1 THEN RAISE EXCEPTION '% a changé depuis (passage %) : relire avant d''appliquer', r.f, r.n; END IF;
    EXECUTE replace(d, r.a, r.b);
  END LOOP;
END $maj$;
