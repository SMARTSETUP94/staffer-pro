-- Lot 2.22, suite : la reconnaissance d'un téléphone est plus stricte, et un changement de numéro garde tout.
-- Deux fonctions créées par la migration 0214 sont remplacées ; rien d'autre n'est modifié. Mêmes droits qu'avant.

-- « sur » : même portable, ET un mot du prénom, ET un mot du nom, ET une seule fiche dans ce cas, ET aucune autre fiche Dispos reliée (même fermée).
CREATE OR REPLACE FUNCTION public.heures_int_reconnaitre(_intervenant uuid) RETURNS TABLE(employe_id uuid, sur boolean, pourquoi text, deja boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH i AS (SELECT d.id, d.telephone, public.heures_int_mots(d.prenom || ' ' || d.nom) AS m FROM public.dispos_intervenants d WHERE d.id = _intervenant),
  c AS (SELECT e.id, public.heures_int_mots(e.prenom || ' ' || e.nom) AS m, coalesce(public.heures_int_portable(e.mobile), public.heures_int_portable(e.telephone)) AS tel, public.heures_int_mots(e.prenom) AS mp, public.heures_int_mots(e.nom) AS mn,
      EXISTS (SELECT 1 FROM public.dispos_intervenants x WHERE x.employe_id = e.id AND x.id <> _intervenant) AS deja
    FROM public.employes e WHERE e.actif AND e.fusionne_dans IS NULL),
  n AS (SELECT c.*, i.telephone AS t0, coalesce(c.tel = i.telephone, false) AS meme_tel, c.m = i.m OR array_to_string(c.m, '') = array_to_string(i.m, '') AS meme_nom,
      cardinality(ARRAY(SELECT unnest(c.m) INTERSECT SELECT unnest(i.m))) AS communs, c.mp && i.m AND c.mn && i.m AS deux FROM c, i),
  k AS (SELECT n.*, count(*) FILTER (WHERE n.meme_nom) OVER () AS homonymes, count(*) FILTER (WHERE n.meme_tel AND (n.meme_nom OR n.deux)) OVER () AS memes FROM n WHERE n.meme_nom OR n.communs >= 2 OR (n.meme_tel AND n.communs >= 1))
  SELECT k.id, NOT k.deja AND k.meme_tel AND (k.meme_nom OR k.deux) AND k.memes = 1,
    CASE WHEN k.meme_tel AND k.meme_nom THEN 'même nom et même portable' WHEN k.meme_tel AND k.deux THEN 'même portable, nom écrit autrement' WHEN k.meme_tel THEN 'même portable, mais pas le même prénom ou pas le même nom' WHEN k.meme_nom AND k.homonymes > 1 THEN 'plusieurs personnes portent ce nom'
      WHEN k.meme_nom AND k.tel IS NULL THEN 'même nom, aucun portable sur la fiche' WHEN k.meme_nom THEN 'même nom, autre portable sur la fiche' ELSE 'nom proche' END, k.deja
  FROM k ORDER BY k.meme_tel DESC, k.meme_nom DESC, k.communs DESC, k.id LIMIT 4 $$;

-- Une fiche Dispos fermée mais encore reliée ne bloque plus le lot : la RH la rouvre en acceptant (un chef ne le peut pas).
CREATE OR REPLACE FUNCTION public.heures_telephones_accepter(_liste jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE x jsonb; d public.dispos_intervenants; o public.dispos_intervenants; v_emp uuid; v_total boolean := public.heures_int_total(); v_nom text; v_libre text; n integer := 0;
BEGIN
  PERFORM public.heures_int_ecriture('heures_telephones_accepter', false); PERFORM public.heures_reglages();
  IF jsonb_typeof(_liste) IS DISTINCT FROM 'array' OR jsonb_array_length(_liste) NOT BETWEEN 1 AND 200 THEN RAISE EXCEPTION 'De 1 à 200 téléphones'; END IF;
  FOR x IN SELECT q.value FROM jsonb_array_elements(_liste) q LOOP
    SELECT * INTO d FROM public.dispos_intervenants i WHERE i.id = (x->>'intervenant_id')::uuid AND i.actif AND i.jeton_hash IS NOT NULL FOR UPDATE;
    IF d.id IS NULL THEN RAISE EXCEPTION 'Téléphone introuvable : relire la page'; END IF;
    v_emp := (x->>'employe_id')::uuid;
    SELECT e.prenom || ' ' || e.nom INTO v_nom FROM public.employes e WHERE e.id = v_emp AND e.actif AND e.fusionne_dans IS NULL FOR UPDATE;
    IF v_nom IS NULL THEN RAISE EXCEPTION 'Fiche inconnue ou inactive'; END IF;
    IF d.employe_id IS NOT NULL AND d.employe_id <> v_emp AND EXISTS (SELECT 1 FROM public.employes e WHERE e.id = d.employe_id AND e.actif) THEN RAISE EXCEPTION 'Ce téléphone est déjà relié à une autre fiche'; END IF;
    IF NOT v_total AND d.employe_id IS DISTINCT FROM v_emp AND NOT EXISTS (SELECT 1 FROM public.heures_int_reconnaitre(d.id) r WHERE r.employe_id = v_emp AND r.sur) THEN RAISE EXCEPTION '% : à relier par la RH ou un administrateur', v_nom USING ERRCODE = '42501'; END IF;
    IF NOT v_total AND EXISTS (SELECT 1 FROM public.employes e WHERE e.id = v_emp AND e.profile_id = auth.uid()) THEN RAISE EXCEPTION 'Votre propre téléphone est à confirmer par un autre' USING ERRCODE = '42501'; END IF;
    SELECT * INTO o FROM public.dispos_intervenants i WHERE i.employe_id = v_emp AND i.id <> d.id ORDER BY i.actif DESC, i.jeton_hash IS NOT NULL DESC, i.cree_le DESC LIMIT 1 FOR UPDATE;
    IF o.id IS NOT NULL THEN
      -- La personne a changé de numéro, ou sa fiche Dispos avait été fermée : cette fiche garde ses réponses et prend le nouveau numéro ; la nouvelle est mise de côté, rien n'est supprimé.
      v_libre := o.telephone;
      UPDATE public.dispos_intervenants SET jeton_hash = NULL, actif = false, telephone = (SELECT z.t FROM (SELECT '07' || lpad((99999999 - s)::text, 8, '0') AS t FROM generate_series(0, 999) s) z WHERE NOT EXISTS (SELECT 1 FROM public.dispos_intervenants y WHERE y.telephone = z.t) LIMIT 1) WHERE id = d.id;
      UPDATE public.dispos_intervenants SET telephone = d.telephone, jeton_hash = d.jeton_hash, actif = true, a_valider = false WHERE id = o.id;
      -- Les dispos données depuis le nouveau numéro la suivent ; un jour déjà répondu sur l'ancienne fiche n'est pas touché.
      UPDATE public.dispos_jours j SET intervenant_id = o.id WHERE j.intervenant_id = d.id AND NOT EXISTS (SELECT 1 FROM public.dispos_jours k WHERE k.intervenant_id = o.id AND k.jour = j.jour);
      UPDATE public.dispos_notes j SET intervenant_id = o.id WHERE j.intervenant_id = d.id AND NOT EXISTS (SELECT 1 FROM public.dispos_notes k WHERE k.intervenant_id = o.id AND k.semaine = j.semaine);
      UPDATE public.dispos_intervenants SET telephone = v_libre WHERE id = d.id;
      INSERT INTO public.heures_telephones (intervenant_id, jeton_hash, statut, decide_par, decide_le) VALUES (o.id, d.jeton_hash, 'confirme', auth.uid(), now())
        ON CONFLICT (intervenant_id) DO UPDATE SET jeton_hash = EXCLUDED.jeton_hash, statut = 'confirme', decide_par = EXCLUDED.decide_par, decide_le = EXCLUDED.decide_le;
    ELSE
      UPDATE public.dispos_intervenants SET employe_id = v_emp, a_valider = false WHERE id = d.id;
      INSERT INTO public.heures_telephones (intervenant_id, jeton_hash, statut, decide_par, decide_le) VALUES (d.id, d.jeton_hash, 'confirme', auth.uid(), now())
        ON CONFLICT (intervenant_id) DO UPDATE SET jeton_hash = EXCLUDED.jeton_hash, statut = 'confirme', decide_par = EXCLUDED.decide_par, decide_le = EXCLUDED.decide_le;
    END IF;
    INSERT INTO public.heures_journal (par, action, employe_id, detail) VALUES (auth.uid(), 'telephone_relie', v_emp, jsonb_build_object('intervenant', d.id, 'numero_change', o.id IS NOT NULL)); n := n + 1;
  END LOOP;
  RETURN jsonb_build_object('acceptes', n);
END $$;
