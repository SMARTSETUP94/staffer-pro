-- ATELIER (lot 2.20), partie 1 : tables et briques. Ajouts seulement : aucune fonction, table ou règle existante n'est modifiée.
-- Tables fermées (RLS sans politique, aucun droit) : tout passe par les fonctions atelier_*. Ni prix, ni taux, ni donnée de santé.
CREATE TABLE public.atelier_options (cle text PRIMARY KEY, valeur jsonb NOT NULL, maj_le timestamptz NOT NULL DEFAULT now(), maj_par uuid);
INSERT INTO public.atelier_options (cle, valeur) VALUES
  ('jours_controle', '1'),
  ('points_depart', '["Toutes les pièces sont là","Dimensions vérifiées","Montage à blanc fait","Peinture sèche, sans coulure ni éclat","Arêtes, chants et vis propres","Repères et étiquettes posés","Visserie, clés et retouches dans la caisse","Protections et emballage"]'),
  ('points_ronde', '["Allées et issues dégagées","Extincteurs accessibles","Protections des machines en place","Aspiration en marche","Lunettes, gants et casques portés","Solvants et chiffons rangés","Chutes évacuées, sol balayé"]'),
  ('points_revue', '["Plan au bon indice","Cotes et quantités lisibles","Matières et épaisseurs écrites","Finitions et teintes écrites","Assemblages faisables à l''atelier","Passe à la porte et dans le camion","Ordre de montage clair"]'),
  ('points_accueil', '["Visite de l''atelier et des issues","Consignes en cas d''accident ou de feu","Protections remises","Machines permises expliquées","Qui est son chef, qui prévenir"]');

-- Un chantier vu de l'atelier. « clos » : plus rien à faire à l'atelier, il quitte la liste ; rien n'est coché à la place des gens.
CREATE TABLE public.atelier_chantiers (affaire_id uuid PRIMARY KEY REFERENCES public.affaires(id) ON DELETE CASCADE, lance_le timestamptz, lance_par uuid, clos_le timestamptz, clos_par uuid,
  zone text CHECK (char_length(zone) <= 60), note text CHECK (char_length(note) <= 500), date_demandee_le timestamptz, date_demandee_par uuid, priorite_le timestamptz, priorite_par uuid, maj_le timestamptz NOT NULL DEFAULT now(), maj_par uuid);

-- Ce qui manque, ce qui est commandé, ce qui est arrivé. Ce n'est pas un stock.
CREATE TABLE public.atelier_matieres (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), affaire_id uuid REFERENCES public.affaires(id) ON DELETE CASCADE, piece_id uuid REFERENCES public.fabrication_pieces(id) ON DELETE SET NULL, metier_id integer REFERENCES public.metiers(id),
  texte text NOT NULL CHECK (char_length(btrim(texte)) BETWEEN 2 AND 300), quantite text CHECK (char_length(quantite) <= 60), pour_le date, bloque boolean NOT NULL DEFAULT false,
  statut text NOT NULL DEFAULT 'demande' CHECK (statut IN ('demande','commande','recu','annule')), fournisseur text CHECK (char_length(fournisseur) <= 120), promis_le date, commande_le timestamptz, commande_par uuid,
  recu_le timestamptz, recu_par uuid, etat text CHECK (etat IN ('complet','partiel','abime')), place text CHECK (char_length(place) <= 60), reponse text CHECK (char_length(reponse) <= 500),
  cree_le timestamptz NOT NULL DEFAULT now(), cree_par uuid NOT NULL, maj_le timestamptz NOT NULL DEFAULT now());
CREATE INDEX atelier_matieres_statut ON public.atelier_matieres (statut, promis_le); CREATE INDEX atelier_matieres_affaire ON public.atelier_matieres (affaire_id);

-- Contrôle avant départ, revue de plan, tour de sécurité : une liste de points, chacun bon, à reprendre ou sans objet.
CREATE TABLE public.atelier_controles (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), genre text NOT NULL CHECK (genre IN ('depart','revue','ronde')), affaire_id uuid REFERENCES public.affaires(id) ON DELETE CASCADE,
  points jsonb NOT NULL, note text CHECK (char_length(note) <= 1000), resultat text NOT NULL CHECK (resultat IN ('bon','a_reprendre')), photos uuid[] NOT NULL DEFAULT '{}', le timestamptz NOT NULL DEFAULT now(), par uuid NOT NULL, CHECK (genre = 'ronde' OR affaire_id IS NOT NULL));
CREATE INDEX atelier_controles_affaire ON public.atelier_controles (affaire_id, genre, le DESC);

CREATE TABLE public.atelier_reprises (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), affaire_id uuid NOT NULL REFERENCES public.affaires(id) ON DELETE CASCADE, piece_id uuid REFERENCES public.fabrication_pieces(id) ON DELETE SET NULL, metier_id integer NOT NULL REFERENCES public.metiers(id),
  decision text NOT NULL CHECK (decision IN ('refaire','reparer')), cause text NOT NULL CHECK (cause IN ('casse','plan','debit','matiere','finition','transport','client','autre')), heures numeric(6,2) CHECK (heures BETWEEN 0 AND 400), note text CHECK (char_length(note) <= 500), le timestamptz NOT NULL DEFAULT now(), par uuid NOT NULL);
CREATE INDEX atelier_reprises_affaire ON public.atelier_reprises (affaire_id);

CREATE TABLE public.atelier_renforts (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), metier_id integer NOT NULL REFERENCES public.metiers(id), nombre integer NOT NULL CHECK (nombre BETWEEN 1 AND 20), du date NOT NULL, au date NOT NULL, affaire_id uuid REFERENCES public.affaires(id) ON DELETE CASCADE,
  note text CHECK (char_length(note) <= 300), statut text NOT NULL DEFAULT 'demande' CHECK (statut IN ('demande','trouve','annule')), reponse text CHECK (char_length(reponse) <= 300), traite_par uuid, traite_le timestamptz, cree_le timestamptz NOT NULL DEFAULT now(), cree_par uuid NOT NULL, CHECK (au >= du AND au - du <= 92));

CREATE TABLE public.atelier_machines (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), nom text NOT NULL CHECK (char_length(btrim(nom)) BETWEEN 2 AND 80), metier_id integer REFERENCES public.metiers(id), emplacement text CHECK (char_length(emplacement) <= 60), contact text CHECK (char_length(contact) <= 160),
  etat text NOT NULL DEFAULT 'marche' CHECK (etat IN ('marche','surveiller','arret')), etat_note text CHECK (char_length(etat_note) <= 300), etat_le timestamptz, etat_par uuid, retour_le date,
  entretien_jours integer CHECK (entretien_jours BETWEEN 1 AND 1100), entretien_quoi text CHECK (char_length(entretien_quoi) <= 200), entretien_le date, sur_autorisation boolean NOT NULL DEFAULT true, ordre integer NOT NULL DEFAULT 0, retire_le timestamptz, cree_le timestamptz NOT NULL DEFAULT now());
INSERT INTO public.atelier_machines (nom, metier_id, ordre) VALUES ('Découpe CNC', 4, 1), ('Découpe laser fibre', 4, 2), ('Graveur laser CO2', 4, 3), ('Découpe cutter', 4, 4), ('Zünd', 4, 5), ('Plotter adhésif', 9, 6), ('Impression UV', 9, 7);
CREATE TABLE public.atelier_machine_suivi (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, machine_id uuid NOT NULL REFERENCES public.atelier_machines(id) ON DELETE CASCADE, genre text NOT NULL CHECK (genre IN ('panne','surveiller','repare','entretien')), note text CHECK (char_length(note) <= 300), le timestamptz NOT NULL DEFAULT now(), par uuid);
CREATE INDEX atelier_machine_suivi_machine ON public.atelier_machine_suivi (machine_id, le DESC);

-- L'accueil d'une personne à l'atelier : ce qui a été expliqué, les machines permises, sa signature. Rien sur la santé.
CREATE TABLE public.atelier_accueils (employe_id uuid PRIMARY KEY REFERENCES public.employes(id) ON DELETE CASCADE, fait_le date NOT NULL, par uuid NOT NULL, points jsonb NOT NULL, machines uuid[] NOT NULL DEFAULT '{}', signature text CHECK (char_length(signature) <= 200000), signe_le timestamptz, maj_le timestamptz NOT NULL DEFAULT now());

CREATE TABLE public.atelier_avis (affaire_id uuid NOT NULL REFERENCES public.affaires(id) ON DELETE CASCADE, metier_id integer NOT NULL REFERENCES public.metiers(id), avis text NOT NULL CHECK (avis IN ('juste','court','long')), note text CHECK (char_length(note) <= 300), le timestamptz NOT NULL DEFAULT now(), par uuid NOT NULL, PRIMARY KEY (affaire_id, metier_id));
CREATE TABLE public.atelier_journal (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, le timestamptz NOT NULL DEFAULT now(), par uuid, geste text NOT NULL, affaire_id uuid, detail jsonb NOT NULL DEFAULT '{}');
CREATE INDEX atelier_journal_affaire ON public.atelier_journal (affaire_id, le DESC);

-- Briques.
CREATE FUNCTION public.atelier_module_version() RETURNS integer LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$ SELECT 1 $$;
-- Les métiers dont le compte est chef (ou remplaçant), d'après « Heures de l'équipe, Réglages ».
CREATE FUNCTION public.atelier_int_mes_metiers() RETURNS integer[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(DISTINCT c.metier_id) FILTER (WHERE c.metier_id IS NOT NULL), '{}') FROM public.heures_chefs c JOIN public.employes e ON e.id IN (c.employe_id, c.remplacant_id) WHERE auth.uid() IS NOT NULL AND e.profile_id = auth.uid() AND c.perimetre = 'atelier' $$;
CREATE FUNCTION public.atelier_int_role(VARIADIC _roles text[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = auth.uid() AND r.status::text <> 'desactive' AND r.role::text = ANY (_roles)) $$;
CREATE FUNCTION public.atelier_int_acces() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.atelier_int_role('admin','rh','chef_chantier','atelier_chef','bureau_etude','commercial','logistique') AND NOT public.atelier_int_role('ecran_atelier') $$;
CREATE FUNCTION public.atelier_int_garde() RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN IF NOT public.atelier_int_acces() THEN RAISE EXCEPTION 'L''atelier est réservé aux chefs, au bureau d''études, aux chargés d''affaires, à la logistique et à la RH' USING ERRCODE = '42501'; END IF; END $$;
-- Qui peut cocher ce métier sur ce chantier : son chef ; un chef d'atelier si le métier n'a pas de chef ; et ceux qui le pouvaient déjà (administrateur, bureau d'études, chef de projet).
CREATE FUNCTION public.atelier_int_peut_finir(_affaire uuid, _metier integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.atelier_int_acces() AND (_metier = ANY (public.atelier_int_mes_metiers())
    OR cardinality(public.atelier_int_mes_metiers()) > 0 AND NOT EXISTS (SELECT 1 FROM public.heures_chefs c WHERE c.perimetre = 'atelier' AND c.metier_id = _metier AND c.employe_id IS NOT NULL)
    OR public.fabrication_droit_interne(_affaire, 'modifier')) $$;
CREATE FUNCTION public.atelier_int_noter(_geste text, _affaire uuid, _detail jsonb DEFAULT '{}') RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public' AS $$
  INSERT INTO public.atelier_journal (par, geste, affaire_id, detail) VALUES (auth.uid(), _geste, _affaire, coalesce(_detail, '{}')) $$;
CREATE FUNCTION public.atelier_int_chantier(_affaire uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE WHEN a.nom LIKE a.numero || '%' THEN a.nom ELSE a.numero || ' ' || a.nom END FROM public.affaires a WHERE a.id = _affaire $$;
CREATE FUNCTION public.atelier_int_metier(_metier integer) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$ SELECT lower(m.libelle) FROM public.metiers m WHERE m.id = _metier $$;
CREATE FUNCTION public.atelier_int_vers(_metier integer) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT CASE _metier WHEN 4 THEN 'au numérique' WHEN 9 THEN 'à l''impression UV' ELSE 'à la ' || public.atelier_int_metier(_metier) END $$;
CREATE FUNCTION public.atelier_int_jours(_du date, _au date) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE WHEN _au IS NULL OR _au = _du THEN 'le ' || to_char(_du, 'DD/MM') ELSE 'du ' || to_char(_du, 'DD/MM') || ' au ' || to_char(_au, 'DD/MM') END $$;
-- Une notification par personne, jamais à l'auteur ni à un compte coupé.
CREATE FUNCTION public.atelier_int_prevenir(_qui uuid[], _titre text, _message text) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE n integer; BEGIN
  INSERT INTO public.notifications (user_id, type, titre, message, lien) SELECT DISTINCT q, 'system'::public.notification_type, left(_titre, 120), left(_message, 500), '/mon-atelier' FROM unnest(_qui) q WHERE q IS NOT NULL AND q IS DISTINCT FROM auth.uid() AND public.heures_int_compte_actif(q);
  GET DIAGNOSTICS n = ROW_COUNT; RETURN n; END $$;
CREATE FUNCTION public.atelier_int_chefs(_metier integer) RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(DISTINCT e.profile_id) FILTER (WHERE e.profile_id IS NOT NULL), '{}') FROM public.heures_chefs c JOIN public.employes e ON e.id IN (c.employe_id, c.remplacant_id) WHERE c.perimetre = 'atelier' AND c.metier_id = _metier $$;
CREATE FUNCTION public.atelier_int_projet(_affaire uuid) RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT array_remove(ARRAY[a.chef_projet_id, a.charge_affaires_id], NULL) FROM public.affaires a WHERE a.id = _affaire $$;
CREATE FUNCTION public.atelier_int_comptes(VARIADIC _roles text[]) RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(DISTINCT r.user_id), '{}') FROM public.user_roles r WHERE r.status::text = 'actif' AND r.role::text = ANY (_roles) $$;

-- L'ordre réel des métiers. Staffing range aujourd'hui par numéro de métier (la peinture avant la CNC) : tant que personne n'a choisi un autre ordre, on suit le vrai.
CREATE FUNCTION public.atelier_int_rang(_metier integer, _ordre integer) RETURNS integer LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$
  SELECT CASE WHEN _ordre IS DISTINCT FROM _metier THEN 100 + _ordre WHEN _metier = 4 THEN 1 WHEN _metier IN (1, 2) THEN 2 WHEN _metier = 3 THEN 3 ELSE 4 END $$;
-- Une ligne par pièce et par métier, avec « prête » : les métiers d'avant ont fini.
CREATE FUNCTION public.atelier_int_etapes(_affaires uuid[]) RETURNS TABLE(affaire_id uuid, piece_id uuid, metier_id integer, quantite numeric, rang integer, statut text, termine_le timestamptz, par text, prete boolean, arrivee timestamptz, heures numeric) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH m AS MATERIALIZED (SELECT p.affaire_id, p.id, p.quantite, x.metier_id, public.atelier_int_rang(x.metier_id, x.ordre) AS rang, x.statut, x.termine_le, x.termine_par_libelle, h.heures_unite * p.quantite AS heures
    FROM public.fabrication_pieces p JOIN public.fabrication_piece_metiers x ON x.piece_id = p.id AND x.actif LEFT JOIN public.fabrication_piece_heures h ON h.piece_id = p.id AND h.metier_id = x.metier_id
    WHERE p.affaire_id = ANY (_affaires) AND p.supprime_le IS NULL AND NOT p.est_groupe)
  SELECT m.affaire_id, m.id, m.metier_id, m.quantite, m.rang, m.statut, m.termine_le, m.termine_par_libelle, NOT EXISTS (SELECT 1 FROM m v WHERE v.id = m.id AND v.rang < m.rang AND v.statut <> 'termine'), (SELECT max(v.termine_le) FROM m v WHERE v.id = m.id AND v.rang < m.rang), m.heures FROM m $$;
-- Les heures par métier d'un chantier sans pièces : celles de ses devis signés, une version par devis.
CREATE FUNCTION public.atelier_int_heures_devis(_affaire uuid) RETURNS TABLE(metier_id integer, heures numeric) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT h.key::integer, sum(h.value::numeric) FROM (SELECT DISTINCT ON (coalesce(d.famille_id, d.id)) d.totaux_snapshot AS t FROM public.devis d WHERE d.affaire_id = _affaire AND d.statut_redaction::text = 'signe' AND d.supprime_le IS NULL AND NOT coalesce(d.est_modele, false)
      ORDER BY coalesce(d.famille_id, d.id), d.version DESC, d.created_at DESC) q, jsonb_each_text(coalesce(q.t->'heures_metier', '{}'::jsonb)) h
  WHERE h.key ~ '^[1-9]$' AND h.value ~ '^\d+(\.\d+)?$' GROUP BY 1 HAVING sum(h.value::numeric) > 0 $$;
-- Quand ça part : la première étape de chargement, livraison ou montage à venir, sinon la date de montage de la fiche.
CREATE FUNCTION public.atelier_int_depart(_affaire uuid, _jour date) RETURNS TABLE(le date, quoi text, heure time) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT q.le, q.quoi, q.heure FROM (SELECT 1 AS o, e.date_debut AS le, e.type::text AS quoi, e.heure_debut AS heure FROM public.affaire_etapes_logistiques e WHERE e.affaire_id = _affaire AND e.statut::text <> 'annule' AND e.type::text IN ('chargement','livraison','montage') AND e.date_debut >= _jour
    UNION ALL SELECT 2, a.date_montage, 'montage', NULL FROM public.affaires a WHERE a.id = _affaire AND a.date_montage IS NOT NULL) q ORDER BY q.o, q.le, q.heure NULLS LAST LIMIT 1 $$;
-- Les chantiers de l'atelier : signés, pas clos, avec des pièces à faire, des heures d'atelier au devis ou quelqu'un posé dessus.
CREATE FUNCTION public.atelier_int_chantiers(_jour date) RETURNS TABLE(affaire_id uuid, numero text, nom text, depart date, quoi text, heure time, ouvres integer, signe_le timestamptz, cp uuid, ca uuid, be uuid, lance_le timestamptz, zone text, note text, date_demandee_le timestamptz, priorite boolean, source text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH a AS MATERIALIZED (SELECT a.id, a.numero, a.nom, a.signed_at, a.chef_projet_id, a.charge_affaires_id, a.dessinateur_id, c.lance_le, c.zone, c.note, c.date_demandee_le, c.priorite_le,
      EXISTS (SELECT 1 FROM public.fabrication_pieces p JOIN public.fabrication_piece_metiers m ON m.piece_id = p.id AND m.actif WHERE p.affaire_id = a.id AND p.supprime_le IS NULL AND NOT p.est_groupe) AS pieces,
      EXISTS (SELECT 1 FROM public.atelier_int_heures_devis(a.id) h WHERE h.metier_id IN (1,2,3,4,5,9)) AS devis,
      EXISTS (SELECT 1 FROM public.assignations s WHERE s.affaire_id = a.id AND s.pole_planning = 'atelier' AND s.date BETWEEN _jour - 7 AND _jour + 60) AS poses
    FROM public.affaires a LEFT JOIN public.atelier_chantiers c ON c.affaire_id = a.id WHERE a.phase::text = 'signe' AND a.archived_at IS NULL AND a.statut::text NOT IN ('termine','annule') AND c.clos_le IS NULL)
  SELECT a.id, a.numero, a.nom, d.le, d.quoi, d.heure, CASE WHEN d.le >= _jour THEN public.rh_int_ecart(_jour, d.le) WHEN d.le < _jour THEN -public.rh_int_ecart(d.le, _jour) END, a.signed_at, a.chef_projet_id, a.charge_affaires_id, a.dessinateur_id, a.lance_le, a.zone, a.note, a.date_demandee_le, a.priorite_le IS NOT NULL,
    CASE WHEN a.pieces THEN 'pieces' WHEN a.devis THEN 'devis' ELSE 'travail' END
  FROM a LEFT JOIN LATERAL public.atelier_int_depart(a.id, _jour) d ON true WHERE a.pieces OR a.devis OR a.poses OR a.lance_le IS NOT NULL $$;
-- L'état de chaque métier d'un chantier.
CREATE FUNCTION public.atelier_int_travaux(_affaires uuid[]) RETURNS TABLE(affaire_id uuid, metier_id integer, pieces numeric, finies numeric, pretes numeric, arrivee timestamptz, heures numeric, reste numeric, source text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH e AS MATERIALIZED (SELECT * FROM public.atelier_int_etapes(_affaires))
  SELECT e.affaire_id, e.metier_id, sum(e.quantite), coalesce(sum(e.quantite) FILTER (WHERE e.statut = 'termine'), 0), coalesce(sum(e.quantite) FILTER (WHERE e.statut <> 'termine' AND e.prete), 0), max(e.arrivee) FILTER (WHERE e.statut <> 'termine' AND e.prete), coalesce(sum(e.heures), 0), coalesce(sum(e.heures) FILTER (WHERE e.statut <> 'termine'), 0), 'pieces' FROM e GROUP BY 1, 2
  UNION ALL SELECT x, h.metier_id, NULL, NULL, NULL, NULL, h.heures, h.heures, 'devis' FROM unnest(_affaires) x, LATERAL public.atelier_int_heures_devis(x) h WHERE h.metier_id IN (1,2,3,4,5,9) AND NOT EXISTS (SELECT 1 FROM e WHERE e.affaire_id = x) $$;
-- Les gens de l'atelier sur une période : les permanents des métiers d'atelier, ceux qui y sont posés ou l'ont été dans les dix jours, ceux qui se disent libres.
CREATE FUNCTION public.atelier_int_equipe(_du date, _au date) RETURNS TABLE(id uuid, origine text, prenom text, nom text, metier_id integer, permanent boolean, apprenti boolean, employe_id uuid) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT e.id, 'employe', e.prenom, e.nom, e.metier_principal_id, public.heures_int_regime(e.id) IN ('annualise','permanent'), e.is_apprenti, e.id FROM public.employes e
  WHERE e.actif AND e.fusionne_dans IS NULL AND NOT e.non_staffing AND (EXISTS (SELECT 1 FROM public.assignations s WHERE s.employe_id = e.id AND s.pole_planning = 'atelier' AND s.date BETWEEN _du - 10 AND _au)
    OR e.metier_principal_id IN (1,2,3,4,5,9) AND (public.heures_int_regime(e.id) IN ('annualise','permanent') OR EXISTS (SELECT 1 FROM public.dispos_intervenants i JOIN public.dispos_jours d ON d.intervenant_id = i.id WHERE i.employe_id = e.id AND i.actif AND d.jour BETWEEN _du AND _au AND d.journee AND NOT d.pas_dispo)))
  UNION ALL SELECT i.id, 'dispos', i.prenom, i.nom, NULL, false, false, NULL FROM public.dispos_intervenants i WHERE i.actif AND i.employe_id IS NULL AND EXISTS (SELECT 1 FROM public.assignations s WHERE s.dispos_intervenant_id = i.id AND s.pole_planning = 'atelier' AND s.date BETWEEN _du - 10 AND _au) $$;
CREATE FUNCTION public.atelier_int_absent(_employe uuid, _jour date) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT EXISTS (SELECT 1 FROM public.absences b WHERE b.employe_id = _employe AND b.valide AND _jour BETWEEN b.date_debut AND b.date_fin AND (b.demi_journee IS NULL OR b.demi_journee::text = 'JOURNEE')) $$;
