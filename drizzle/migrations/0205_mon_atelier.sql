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

-- ATELIER, partie 2 : lire. Une fonction par écran, tout en une fois.
CREATE FUNCTION public.atelier_int_moi() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('prenom', (SELECT split_part(public.heures_int_nom(auth.uid()), ' ', 1)), 'employe_id', public.heures_int_ma_fiche(), 'metiers', to_jsonb(public.atelier_int_mes_metiers()), 'admin', public.is_admin(), 'commander', public.atelier_int_role('admin','bureau_etude','commercial'),
    'staffer', public.atelier_int_role('admin','logistique','atelier_chef','chef_chantier'), 'renforts', public.atelier_int_role('admin','logistique','rh'), 'regler', public.is_admin() OR cardinality(public.atelier_int_mes_metiers()) > 0) $$;
CREATE FUNCTION public.atelier_int_liste_metiers() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_agg(jsonb_build_object('id', m.id, 'nom', m.libelle, 'chef', (SELECT e.prenom FROM public.heures_chefs c JOIN public.employes e ON e.id = c.employe_id WHERE c.perimetre = 'atelier' AND c.metier_id = m.id LIMIT 1)) ORDER BY public.atelier_int_rang(m.id, m.id), m.id) FROM public.metiers m WHERE m.id IN (1,2,3,4,5,9) $$;
CREATE FUNCTION public.atelier_int_matiere(_m public.atelier_matieres) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('id', _m.id, 'affaire', CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom) END, 'piece', p.nom, 'metier_id', _m.metier_id, 'texte', _m.texte, 'quantite', _m.quantite, 'pour_le', _m.pour_le, 'bloque', _m.bloque, 'statut', _m.statut, 'fournisseur', _m.fournisseur, 'promis_le', _m.promis_le,
    'recu_le', _m.recu_le, 'etat', _m.etat, 'place', _m.place, 'reponse', _m.reponse, 'le', _m.cree_le, 'par', public.heures_int_nom(_m.cree_par), 'mien', _m.cree_par = auth.uid(), 'commande_par', public.heures_int_nom(_m.commande_par))
  FROM (SELECT 1) z LEFT JOIN public.affaires a ON a.id = _m.affaire_id LEFT JOIN public.fabrication_pieces p ON p.id = _m.piece_id $$;
CREATE FUNCTION public.atelier_int_machine(_m public.atelier_machines) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT jsonb_build_object('id', _m.id, 'nom', _m.nom, 'metier_id', _m.metier_id, 'emplacement', _m.emplacement, 'contact', _m.contact, 'etat', _m.etat, 'etat_note', _m.etat_note, 'etat_le', _m.etat_le, 'etat_par', public.heures_int_nom(_m.etat_par), 'retour_le', _m.retour_le,
    'entretien_jours', _m.entretien_jours, 'entretien_quoi', _m.entretien_quoi, 'entretien_le', _m.entretien_le, 'prochain', CASE WHEN _m.entretien_jours IS NOT NULL THEN coalesce(_m.entretien_le, _m.cree_le::date) + _m.entretien_jours END, 'sur_autorisation', _m.sur_autorisation) $$;
-- Les chantiers avec l'état de leurs métiers : la base de la journée, des pièces, de la semaine.
CREATE FUNCTION public.atelier_int_vue_chantiers(_jour date) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH c AS MATERIALIZED (SELECT * FROM public.atelier_int_chantiers(_jour)), t AS MATERIALIZED (SELECT * FROM public.atelier_int_travaux(ARRAY(SELECT c.affaire_id FROM c)))
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.affaire_id, 'numero', c.numero, 'nom', c.nom, 'depart', c.depart, 'quoi', c.quoi, 'heure', to_char(c.heure, 'HH24:MI'), 'ouvres', c.ouvres, 'signe_le', c.signe_le::date, 'chef_projet', public.heures_int_nom(c.cp), 'charge_affaires', public.heures_int_nom(c.ca), 'dessinateur', public.heures_int_nom(c.be), 'lance_le', c.lance_le::date, 'zone', c.zone, 'note', c.note, 'date_demandee_le', c.date_demandee_le::date, 'priorite', c.priorite, 'source', c.source,
      'metiers', (SELECT coalesce(jsonb_agg(jsonb_build_object('metier_id', t.metier_id, 'pieces', t.pieces, 'finies', t.finies, 'pretes', t.pretes, 'arrivee', t.arrivee, 'heures', trim_scale(round(t.heures, 1)), 'reste', trim_scale(round(t.reste, 1)), 'source', t.source, 'debut', p.date_debut, 'fin', p.date_fin) ORDER BY public.atelier_int_rang(t.metier_id, t.metier_id), t.metier_id), '[]'::jsonb)
        FROM t LEFT JOIN public.affaire_planning_metier p ON p.affaire_id = t.affaire_id AND p.metier_id = t.metier_id WHERE t.affaire_id = c.affaire_id),
      'bloquees', (SELECT count(*) FROM public.fabrication_signalements s JOIN public.fabrication_pieces p ON p.id = s.piece_id AND p.supprime_le IS NULL WHERE s.affaire_id = c.affaire_id AND s.traite_le IS NULL),
      'manques', (SELECT count(*) FROM public.atelier_matieres m WHERE m.affaire_id = c.affaire_id AND m.statut IN ('demande','commande')),
      'equipe', (SELECT count(DISTINCT coalesce(s.employe_id, s.dispos_intervenant_id)) FROM public.assignations s WHERE s.affaire_id = c.affaire_id AND s.pole_planning = 'atelier' AND s.date = _jour),
      'controle', (SELECT jsonb_build_object('resultat', k.resultat, 'le', k.le, 'par', public.heures_int_nom(k.par), 'note', k.note, 'points', k.points) FROM public.atelier_controles k WHERE k.affaire_id = c.affaire_id AND k.genre = 'depart' ORDER BY k.le DESC LIMIT 1),
      'revue', (SELECT jsonb_build_object('resultat', k.resultat, 'le', k.le, 'par', public.heures_int_nom(k.par), 'note', k.note, 'points', k.points) FROM public.atelier_controles k WHERE k.affaire_id = c.affaire_id AND k.genre = 'revue' ORDER BY k.le DESC LIMIT 1))
    ORDER BY c.depart NULLS LAST, c.numero), '[]'::jsonb) FROM c $$;

-- L'écran « Aujourd'hui ».
CREATE FUNCTION public.atelier_jour(_jour date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE v_auj date := public.heures_int_aujourdhui(); j date := coalesce(_jour, v_auj);
BEGIN
  PERFORM public.atelier_int_garde(); IF j NOT BETWEEN v_auj - 60 AND v_auj + 92 THEN RAISE EXCEPTION 'Jour hors période'; END IF;
  RETURN jsonb_build_object('jour', j, 'aujourdhui', v_auj, 'moi', public.atelier_int_moi(), 'metiers', public.atelier_int_liste_metiers(), 'chantiers', public.atelier_int_vue_chantiers(j),
    'equipe', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'origine', e.origine, 'prenom', e.prenom, 'nom', e.nom, 'metier_id', e.metier_id, 'permanent', e.permanent, 'apprenti', e.apprenti, 'absent', e.employe_id IS NOT NULL AND public.atelier_int_absent(e.employe_id, j),
          'dispo', CASE WHEN e.employe_id IS NOT NULL THEN public.heures_int_dispo(e.employe_id, j) END, 'accueilli', EXISTS (SELECT 1 FROM public.atelier_accueils q WHERE q.employe_id = e.employe_id),
          'travail', (SELECT coalesce(jsonb_agg(jsonb_build_object('affaire_id', s.affaire_id, 'metier_id', s.metier_id, 'numero', a.numero, 'nom', a.nom) ORDER BY a.numero), '[]'::jsonb) FROM public.assignations s JOIN public.affaires a ON a.id = s.affaire_id WHERE s.pole_planning = 'atelier' AND s.date = j AND coalesce(s.employe_id, s.dispos_intervenant_id) = e.id AND s.statut_confirmation::text IS DISTINCT FROM 'refusee'),
          'terrain', (SELECT jsonb_build_object('numero', a.numero, 'nom', a.nom, 'etape', t.type::text) FROM public.assignations s JOIN public.affaires a ON a.id = s.affaire_id LEFT JOIN public.affaire_etapes_logistiques t ON t.id = s.etape_logistique_id WHERE s.pole_planning IS DISTINCT FROM 'atelier' AND NOT s.historique_terrain AND s.date = j AND coalesce(s.employe_id, s.dispos_intervenant_id) = e.id AND s.statut_confirmation::text IS DISTINCT FROM 'refusee' LIMIT 1),
          'avant', (SELECT coalesce(jsonb_agg(jsonb_build_object('affaire_id', s.affaire_id, 'metier_id', s.metier_id, 'numero', a.numero, 'jour', s.date) ORDER BY a.numero), '[]'::jsonb) FROM public.assignations s JOIN public.affaires a ON a.id = s.affaire_id WHERE s.pole_planning = 'atelier' AND coalesce(s.employe_id, s.dispos_intervenant_id) = e.id
              AND s.date = (SELECT max(z.date) FROM public.assignations z WHERE z.pole_planning = 'atelier' AND z.date BETWEEN j - 7 AND j - 1 AND coalesce(z.employe_id, z.dispos_intervenant_id) = e.id))) ORDER BY e.metier_id NULLS LAST, e.prenom, e.nom), '[]'::jsonb) FROM public.atelier_int_equipe(j, j) e),
    'bloquees', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'affaire_id', s.affaire_id, 'numero', a.numero, 'chantier', a.nom, 'piece_id', p.id, 'piece', p.nom, 'code', p.code, 'motif', s.motif, 'note', s.note, 'le', s.cree_le, 'par', public.heures_int_nom(s.cree_par), 'mien', s.cree_par = auth.uid(), 'reponse', s.reponse, 'traite_le', s.traite_le, 'traite_par', public.heures_int_nom(s.traite_par),
          'metiers', (SELECT coalesce(jsonb_agg(m.metier_id ORDER BY m.metier_id), '[]'::jsonb) FROM public.fabrication_piece_metiers m WHERE m.piece_id = p.id AND m.actif AND m.statut <> 'termine')) ORDER BY s.traite_le NULLS FIRST, s.cree_le), '[]'::jsonb)
        FROM public.fabrication_signalements s JOIN public.fabrication_pieces p ON p.id = s.piece_id AND p.supprime_le IS NULL JOIN public.affaires a ON a.id = s.affaire_id AND a.archived_at IS NULL WHERE s.traite_le IS NULL OR s.cree_par = auth.uid() AND s.traite_le > now() - interval '3 days'),
    'matieres', (SELECT coalesce(jsonb_agg(public.atelier_int_matiere(m) ORDER BY m.bloque DESC, coalesce(m.promis_le, m.pour_le) NULLS LAST, m.cree_le), '[]'::jsonb) FROM public.atelier_matieres m WHERE m.statut IN ('demande','commande') AND (m.bloque OR m.pour_le <= j + 2 OR m.promis_le <= j + 1)),
    'arrivages', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'affaire_id', a.id, 'numero', a.numero, 'nom', a.nom, 'le', e.date_debut, 'heure', to_char(e.heure_debut, 'HH24:MI'), 'contenu', e.contenu) ORDER BY e.date_debut, e.heure_debut), '[]'::jsonb) FROM public.affaire_etapes_logistiques e JOIN public.affaires a ON a.id = e.affaire_id WHERE e.type::text = 'appro' AND e.statut::text IN ('propose','valide') AND e.date_debut BETWEEN j AND j + 7),
    'machines', (SELECT coalesce(jsonb_agg(public.atelier_int_machine(m) ORDER BY m.etat, m.ordre), '[]'::jsonb) FROM public.atelier_machines m WHERE m.retire_le IS NULL AND (m.etat <> 'marche' OR m.entretien_jours IS NOT NULL AND coalesce(m.entretien_le, m.cree_le::date) + m.entretien_jours <= j + 7)),
    'renforts', public.atelier_int_renforts(j, j + 14), 'heures_a_valider', CASE WHEN public.user_has_cap('action.validate_hours') THEN (public.heures_equipe_compte()->>'a_valider')::integer END);
END $$;
CREATE FUNCTION public.atelier_int_renforts(_du date, _au date) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'metier_id', r.metier_id, 'nombre', r.nombre, 'du', r.du, 'au', r.au, 'affaire', CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id', a.id, 'numero', a.numero, 'nom', a.nom) END, 'note', r.note, 'statut', r.statut, 'reponse', r.reponse, 'par', public.heures_int_nom(r.cree_par), 'mien', r.cree_par = auth.uid(), 'le', r.cree_le) ORDER BY r.du, r.cree_le), '[]'::jsonb)
  FROM public.atelier_renforts r LEFT JOIN public.affaires a ON a.id = r.affaire_id WHERE r.statut <> 'annule' AND r.au >= _du AND r.du <= _au $$;

-- Les pièces d'un chantier, métier par métier, avec leurs plans.
CREATE FUNCTION public.atelier_pieces(_affaire uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
BEGIN
  PERFORM public.atelier_int_garde(); IF NOT EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire AND a.phase::text = 'signe') THEN RAISE EXCEPTION 'Chantier signé introuvable'; END IF;
  RETURN (WITH e AS MATERIALIZED (SELECT * FROM public.atelier_int_etapes(ARRAY[_affaire]))
    SELECT jsonb_build_object('affaire_id', _affaire, 'finir', (SELECT coalesce(jsonb_agg(m.id), '[]'::jsonb) FROM public.metiers m WHERE m.id IN (1,2,3,4,5,9) AND public.atelier_int_peut_finir(_affaire, m.id)),
      'pieces', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'code', p.code, 'nom', p.nom, 'quantite', trim_scale(p.quantite), 'groupe', g.nom, 'emplacement', p.emplacement, 'dimensions', p.dimensions, 'finition', p.finition, 'note', coalesce(p.note_atelier, p.description_atelier),
          'metiers', (SELECT coalesce(jsonb_agg(jsonb_build_object('metier_id', e.metier_id, 'fini', e.statut = 'termine', 'le', e.termine_le, 'par', e.par, 'prete', e.prete, 'rang', e.rang) ORDER BY e.rang, e.metier_id), '[]'::jsonb) FROM e WHERE e.piece_id = p.id),
          'documents', (SELECT coalesce(jsonb_agg(jsonb_build_object('nom', coalesce(d.nom_lisible, d.filename), 'usage', f.usage, 'chemin', d.storage_path, 'mime', d.mime_type) ORDER BY f.usage DESC, f.cree_le DESC), '[]'::jsonb) FROM public.fabrication_documents f JOIN public.affaire_documents d ON d.id = f.document_id AND d.deleted_at IS NULL WHERE f.piece_id = p.id AND f.retire_le IS NULL),
          'bloquee', (SELECT jsonb_build_object('id', s.id, 'motif', s.motif, 'note', s.note, 'le', s.cree_le, 'par', public.heures_int_nom(s.cree_par), 'mien', s.cree_par = auth.uid()) FROM public.fabrication_signalements s WHERE s.piece_id = p.id AND s.traite_le IS NULL ORDER BY s.cree_le DESC LIMIT 1),
          'manques', (SELECT count(*) FROM public.atelier_matieres m WHERE m.piece_id = p.id AND m.statut IN ('demande','commande')), 'reprises', (SELECT count(*) FROM public.atelier_reprises r WHERE r.piece_id = p.id)) ORDER BY p.ordre, p.id), '[]'::jsonb)
        FROM public.fabrication_pieces p LEFT JOIN public.fabrication_pieces g ON g.id = p.groupe_id WHERE p.affaire_id = _affaire AND p.supprime_le IS NULL AND NOT p.est_groupe),
      'documents', (SELECT coalesce(jsonb_agg(jsonb_build_object('nom', coalesce(d.nom_lisible, d.filename), 'usage', f.usage, 'chemin', d.storage_path, 'mime', d.mime_type) ORDER BY f.cree_le DESC), '[]'::jsonb) FROM public.fabrication_documents f JOIN public.affaire_documents d ON d.id = f.document_id AND d.deleted_at IS NULL WHERE f.affaire_id = _affaire AND f.piece_id IS NULL AND f.retire_le IS NULL)));
END $$;

CREATE FUNCTION public.atelier_matieres_lire() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_auj date := public.heures_int_aujourdhui();
BEGIN
  PERFORM public.atelier_int_garde();
  RETURN jsonb_build_object('aujourdhui', v_auj, 'moi', public.atelier_int_moi(), 'metiers', public.atelier_int_liste_metiers(), 'chantiers', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.affaire_id, 'numero', c.numero, 'nom', c.nom, 'depart', c.depart) ORDER BY c.depart NULLS LAST, c.numero), '[]'::jsonb) FROM public.atelier_int_chantiers(v_auj) c),
    'lignes', (SELECT coalesce(jsonb_agg(public.atelier_int_matiere(m) ORDER BY m.cree_le DESC), '[]'::jsonb) FROM public.atelier_matieres m WHERE m.statut IN ('demande','commande') OR m.statut = 'recu' AND m.recu_le > now() - interval '21 days'),
    'arrivages', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'affaire_id', a.id, 'numero', a.numero, 'nom', a.nom, 'le', e.date_debut, 'heure', to_char(e.heure_debut, 'HH24:MI'), 'contenu', e.contenu) ORDER BY e.date_debut, e.heure_debut), '[]'::jsonb) FROM public.affaire_etapes_logistiques e JOIN public.affaires a ON a.id = e.affaire_id WHERE e.type::text = 'appro' AND e.statut::text IN ('propose','valide') AND e.date_debut BETWEEN v_auj - 2 AND v_auj + 21));
END $$;

-- La semaine : qui est posé où, ce qui reste à faire par chantier et par métier, et combien de monde on a. Le partage par semaine se calcule à l'écran.
CREATE FUNCTION public.atelier_semaine(_lundi date DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE v_auj date := public.heures_int_aujourdhui(); l date := date_trunc('week', coalesce(_lundi, v_auj))::date;
BEGIN
  PERFORM public.atelier_int_garde(); IF l NOT BETWEEN v_auj - 60 AND v_auj + 120 THEN RAISE EXCEPTION 'Semaine hors période'; END IF;
  RETURN jsonb_build_object('lundi', l, 'aujourdhui', v_auj, 'moi', public.atelier_int_moi(), 'metiers', public.atelier_int_liste_metiers(), 'chantiers', public.atelier_int_vue_chantiers(greatest(v_auj, l)), 'feries', (SELECT coalesce(jsonb_agg(d::date), '[]'::jsonb) FROM generate_series(l, l + 41, interval '1 day') d WHERE public.rh_int_ferie(d::date)),
    'equipe', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'origine', e.origine, 'prenom', e.prenom, 'nom', e.nom, 'metier_id', e.metier_id, 'permanent', e.permanent, 'apprenti', e.apprenti,
          'jours', (SELECT coalesce(jsonb_object_agg(d::date, z.v) FILTER (WHERE z.v <> '{}'::jsonb), '{}'::jsonb) FROM generate_series(l, l + 6, interval '1 day') d, LATERAL (SELECT jsonb_strip_nulls(jsonb_build_object('absent', CASE WHEN e.employe_id IS NOT NULL AND public.atelier_int_absent(e.employe_id, d::date) THEN true END, 'dispo', CASE WHEN e.employe_id IS NOT NULL THEN public.heures_int_dispo(e.employe_id, d::date) END,
              'travail', (SELECT jsonb_agg(jsonb_build_object('affaire_id', s.affaire_id, 'metier_id', s.metier_id, 'numero', a.numero) ORDER BY a.numero) FROM public.assignations s JOIN public.affaires a ON a.id = s.affaire_id WHERE s.pole_planning = 'atelier' AND s.date = d::date AND coalesce(s.employe_id, s.dispos_intervenant_id) = e.id AND s.statut_confirmation::text IS DISTINCT FROM 'refusee'),
              'terrain', (SELECT a.numero FROM public.assignations s JOIN public.affaires a ON a.id = s.affaire_id WHERE s.pole_planning IS DISTINCT FROM 'atelier' AND NOT s.historique_terrain AND s.date = d::date AND coalesce(s.employe_id, s.dispos_intervenant_id) = e.id AND s.statut_confirmation::text IS DISTINCT FROM 'refusee' LIMIT 1))) AS v) z)) ORDER BY e.metier_id NULLS LAST, e.prenom, e.nom), '[]'::jsonb) FROM public.atelier_int_equipe(l, l + 6) e),
    'poses', (SELECT coalesce(jsonb_agg(jsonb_build_object('metier_id', q.m, 'lundi', q.s, 'jours', q.n)), '[]'::jsonb) FROM (SELECT coalesce(s.metier_id, e.metier_principal_id) AS m, date_trunc('week', s.date)::date AS s, count(*) AS n FROM public.assignations s LEFT JOIN public.employes e ON e.id = s.employe_id WHERE s.pole_planning = 'atelier' AND s.date BETWEEN l AND l + 41 AND s.statut_confirmation::text IS DISTINCT FROM 'refusee' GROUP BY 1, 2) q),
    'permanents', (SELECT coalesce(jsonb_object_agg(q.metier_principal_id, q.n), '{}'::jsonb) FROM (SELECT e.metier_principal_id, count(*) AS n FROM public.employes e WHERE e.actif AND e.fusionne_dans IS NULL AND NOT e.non_staffing AND e.metier_principal_id IN (1,2,3,4,5,9) AND public.heures_int_regime(e.id) IN ('annualise','permanent') GROUP BY 1) q),
    'renforts', public.atelier_int_renforts(l, l + 41));
END $$;
-- Qui peut venir en renfort sur un métier : libre d'après ses disponibilités d'abord, puis ceux qui ont déjà travaillé ici.
CREATE FUNCTION public.atelier_libres(_metier integer, _du date, _au date) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
BEGIN
  PERFORM public.atelier_int_garde(); IF _du IS NULL OR _au IS NULL OR _au < _du OR _au - _du > 31 THEN RAISE EXCEPTION 'Période de 31 jours au plus'; END IF;
  RETURN (WITH j AS (SELECT d::date AS d FROM generate_series(_du, _au, interval '1 day') d WHERE extract(isodow FROM d) < 6 AND NOT public.rh_int_ferie(d::date)),
      e AS MATERIALIZED (SELECT x.id, x.prenom, x.nom, public.heures_int_regime(x.id) IN ('annualise','permanent') AS permanent, (SELECT count(*) FROM j) AS total,
          (SELECT count(*) FROM j WHERE public.heures_int_dispo(x.id, j.d) IN ('journee','tout')) AS libre, (SELECT count(*) FROM j WHERE public.heures_int_dispo(x.id, j.d) = 'pas_dispo' OR public.atelier_int_absent(x.id, j.d)) AS non,
          (SELECT count(DISTINCT s.date) FROM public.assignations s JOIN j ON j.d = s.date WHERE s.employe_id = x.id AND s.statut_confirmation::text IS DISTINCT FROM 'refusee') AS pris, (SELECT max(s.date) FROM public.assignations s WHERE s.employe_id = x.id AND s.date < _du) AS dernier
        FROM public.employes x WHERE x.actif AND x.fusionne_dans IS NULL AND NOT x.non_staffing AND (x.metier_principal_id = _metier OR _metier = ANY (x.metiers_secondaires)))
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'prenom', q.prenom, 'nom', q.nom, 'permanent', q.permanent, 'total', q.total, 'libre', q.libre, 'pris', q.pris, 'dernier', q.dernier) ORDER BY q.libre DESC, q.pris, q.dernier DESC NULLS LAST, q.prenom), '[]'::jsonb) FROM (SELECT * FROM e WHERE e.non < e.total AND e.pris < e.total ORDER BY e.libre DESC, e.pris, e.dernier DESC NULLS LAST LIMIT 40) q);
END $$;

CREATE FUNCTION public.atelier_machines_lire() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE v_auj date := public.heures_int_aujourdhui();
BEGIN
  PERFORM public.atelier_int_garde();
  RETURN jsonb_build_object('aujourdhui', v_auj, 'moi', public.atelier_int_moi() || jsonb_build_object('accueillir', public.atelier_int_role('admin','rh') OR EXISTS (SELECT 1 FROM public.heures_chefs c JOIN public.employes e ON e.id IN (c.employe_id, c.remplacant_id) WHERE e.profile_id = auth.uid())), 'metiers', public.atelier_int_liste_metiers(),
    'machines', (SELECT coalesce(jsonb_agg(public.atelier_int_machine(m) || jsonb_build_object('suivi', (SELECT coalesce(jsonb_agg(jsonb_build_object('genre', s.genre, 'note', s.note, 'le', s.le, 'par', public.heures_int_nom(s.par)) ORDER BY s.id DESC), '[]'::jsonb) FROM (SELECT * FROM public.atelier_machine_suivi z WHERE z.machine_id = m.id ORDER BY z.id DESC LIMIT 8) s)) ORDER BY m.ordre, m.nom), '[]'::jsonb) FROM public.atelier_machines m WHERE m.retire_le IS NULL),
    'personnes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'prenom', e.prenom, 'nom', e.nom, 'metier_id', e.metier_id, 'permanent', e.permanent, 'prochain', (SELECT min(s.date) FROM public.assignations s WHERE s.employe_id = e.id AND s.pole_planning = 'atelier' AND s.date >= v_auj), 'accueil', CASE WHEN q.employe_id IS NOT NULL THEN jsonb_build_object('le', q.fait_le, 'par', public.heures_int_nom(q.par), 'points', q.points, 'machines', to_jsonb(q.machines), 'signe_le', q.signe_le) END) ORDER BY (q.employe_id IS NOT NULL), e.permanent, e.prenom, e.nom), '[]'::jsonb)
      FROM public.atelier_int_equipe(v_auj, v_auj + 14) e LEFT JOIN public.atelier_accueils q ON q.employe_id = e.employe_id WHERE e.employe_id IS NOT NULL),
    'rondes', (SELECT coalesce(jsonb_agg(jsonb_build_object('le', k.le, 'par', public.heures_int_nom(k.par), 'resultat', k.resultat, 'note', k.note, 'points', k.points) ORDER BY k.le DESC), '[]'::jsonb) FROM (SELECT * FROM public.atelier_controles z WHERE z.genre = 'ronde' ORDER BY z.le DESC LIMIT 6) k),
    'points', (SELECT jsonb_object_agg(replace(o.cle, 'points_', ''), o.valeur) FROM public.atelier_options o WHERE o.cle LIKE 'points\_%'));
END $$;

-- Le bilan : heures du devis et heures validées par métier, sans aucun nom ; ce qu'il a fallu refaire ; l'avis du chef.
CREATE FUNCTION public.atelier_bilan_lire() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE v_auj date := public.heures_int_aujourdhui();
BEGIN
  PERFORM public.atelier_int_garde();
  RETURN (WITH c AS MATERIALIZED (SELECT a.id, a.numero, a.nom, a.date_montage, k.clos_le::date AS clos FROM public.affaires a LEFT JOIN public.atelier_chantiers k ON k.affaire_id = a.id WHERE a.phase::text = 'signe' AND (a.archived_at IS NULL OR a.archived_at > now() - interval '120 days') AND (a.date_montage BETWEEN v_auj - 120 AND v_auj OR k.clos_le > now() - interval '120 days')
        AND EXISTS (SELECT 1 FROM public.atelier_int_heures_devis(a.id) h WHERE h.metier_id IN (1,2,3,4,5,9))),
      f AS MATERIALIZED (SELECT l.affaire_id, e.metier_principal_id AS metier_id, sum(l.heures) AS h FROM public.heures_int_toutes l JOIN public.employes e ON e.id = l.employe_id WHERE l.affaire_id IN (SELECT c.id FROM c) AND l.statut = 'valide' GROUP BY 1, 2)
    SELECT jsonb_build_object('aujourdhui', v_auj, 'moi', public.atelier_int_moi(), 'metiers', public.atelier_int_liste_metiers(),
      'chantiers', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'numero', c.numero, 'nom', c.nom, 'le', coalesce(c.date_montage, c.clos), 'metiers', (SELECT jsonb_agg(jsonb_build_object('metier_id', d.metier_id, 'devis', trim_scale(round(d.heures, 1)), 'faites', (SELECT trim_scale(round(f.h, 1)) FROM f WHERE f.affaire_id = c.id AND f.metier_id = d.metier_id), 'avis', v.avis, 'note', v.note, 'par', public.heures_int_nom(v.par)) ORDER BY public.atelier_int_rang(d.metier_id, d.metier_id), d.metier_id)
            FROM public.atelier_int_heures_devis(c.id) d LEFT JOIN public.atelier_avis v ON v.affaire_id = c.id AND v.metier_id = d.metier_id WHERE d.metier_id IN (1,2,3,4,5,9))) ORDER BY coalesce(c.date_montage, c.clos) DESC, c.numero), '[]'::jsonb) FROM c),
      'reprises', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'numero', a.numero, 'chantier', a.nom, 'piece', p.nom, 'metier_id', r.metier_id, 'decision', r.decision, 'cause', r.cause, 'heures', r.heures, 'note', r.note, 'le', r.le) ORDER BY r.le DESC), '[]'::jsonb) FROM public.atelier_reprises r JOIN public.affaires a ON a.id = r.affaire_id LEFT JOIN public.fabrication_pieces p ON p.id = r.piece_id WHERE r.le > now() - interval '180 days')));
END $$;
CREATE FUNCTION public.atelier_reglages() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN PERFORM public.atelier_int_garde(); RETURN jsonb_build_object('moi', public.atelier_int_moi(), 'metiers', public.atelier_int_liste_metiers(), 'options', (SELECT jsonb_object_agg(o.cle, o.valeur) FROM public.atelier_options o), 'machines', (SELECT coalesce(jsonb_agg(public.atelier_int_machine(m) ORDER BY m.ordre, m.nom), '[]'::jsonb) FROM public.atelier_machines m WHERE m.retire_le IS NULL)); END $$;
-- La pastille du menu : ce qui presse pour les métiers du compte (tous les métiers pour un administrateur).
CREATE FUNCTION public.atelier_compte() RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' SET jit TO 'off' AS $$
DECLARE v_auj date := public.heures_int_aujourdhui(); m integer[] := public.atelier_int_mes_metiers();
BEGIN
  IF NOT public.atelier_int_acces() THEN RETURN 0; END IF; IF cardinality(m) = 0 THEN IF NOT public.is_admin() THEN RETURN 0; END IF; m := ARRAY[1,2,3,4,5,9]; END IF;
  RETURN (SELECT count(*) FROM public.atelier_matieres x WHERE x.statut IN ('demande','commande') AND x.bloque AND (x.metier_id IS NULL OR x.metier_id = ANY (m)))
    + (SELECT count(*) FROM public.atelier_machines x WHERE x.retire_le IS NULL AND x.etat = 'arret' AND (x.metier_id IS NULL OR x.metier_id = ANY (m)))
    + (SELECT count(DISTINCT s.id) FROM public.fabrication_signalements s JOIN public.fabrication_pieces p ON p.id = s.piece_id AND p.supprime_le IS NULL JOIN public.affaires a ON a.id = s.affaire_id AND a.archived_at IS NULL JOIN public.fabrication_piece_metiers q ON q.piece_id = p.id AND q.actif AND q.statut <> 'termine' AND q.metier_id = ANY (m) WHERE s.traite_le IS NULL)
    + (WITH c AS MATERIALIZED (SELECT * FROM public.atelier_int_chantiers(v_auj) z WHERE z.ouvres BETWEEN 0 AND 2 AND z.source = 'pieces') SELECT count(DISTINCT t.affaire_id) FROM public.atelier_int_travaux(ARRAY(SELECT c.affaire_id FROM c)) t WHERE t.finies < t.pieces AND t.metier_id = ANY (m));
END $$;

-- ATELIER, partie 3 : écrire. Un seul point d'entrée, tout ou rien. « essai » joue tout puis annule, et rend les phrases à relire.
CREATE FUNCTION public.atelier_int_ecriture(_essai boolean) RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  PERFORM public.atelier_int_garde();
  IF auth.jwt()->>'client_id' IS NOT NULL AND NOT coalesce(_essai, false) AND NOT public.mcp_outil_en_cours('atelier_enregistrer') THEN RAISE EXCEPTION 'Écriture par le connecteur : aperçu puis confirmation obligatoires' USING ERRCODE = '42501'; END IF;
END $$;
CREATE FUNCTION public.atelier_int_chef() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$ SELECT public.atelier_int_role('admin','logistique','atelier_chef','chef_chantier') $$;
CREATE FUNCTION public.atelier_int_libelle(_code text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$
  SELECT CASE _code WHEN 'plan_manquant_illisible' THEN 'plan manquant ou illisible' WHEN 'cote_a_verifier' THEN 'cote à vérifier' WHEN 'matiere_manquante' THEN 'matière manquante' WHEN 'piece_a_refaire' THEN 'pièce à refaire' WHEN 'complet' THEN 'complet' WHEN 'partiel' THEN 'incomplet' WHEN 'abime' THEN 'abîmé'
    WHEN 'refaire' THEN 'à refaire' WHEN 'reparer' THEN 'à réparer' WHEN 'casse' THEN 'casse' WHEN 'plan' THEN 'erreur de plan' WHEN 'debit' THEN 'erreur de débit' WHEN 'matiere' THEN 'défaut de matière' WHEN 'finition' THEN 'finition à reprendre' WHEN 'transport' THEN 'abîmé au transport' WHEN 'client' THEN 'changement du client'
    WHEN 'marche' THEN 'en marche' WHEN 'surveiller' THEN 'à surveiller' WHEN 'arret' THEN 'à l''arrêt' WHEN 'depart' THEN 'contrôle avant départ' WHEN 'revue' THEN 'revue de plan' WHEN 'ronde' THEN 'tour de sécurité' WHEN 'juste' THEN 'temps juste' WHEN 'court' THEN 'temps trop court' WHEN 'long' THEN 'temps trop long' ELSE 'autre' END $$;
CREATE FUNCTION public.atelier_int_chantier_ouvert(_affaire uuid) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.affaires a WHERE a.id = _affaire AND a.phase::text = 'signe' AND a.archived_at IS NULL AND a.statut::text NOT IN ('termine','annule')) THEN RAISE EXCEPTION 'Chantier introuvable, terminé ou pas encore signé'; END IF;
  RETURN public.atelier_int_chantier(_affaire);
END $$;
-- Les destinataires : ceux du chantier, sinon un repli.
CREATE FUNCTION public.atelier_int_sinon(_a uuid[], _b uuid[]) RETURNS uuid[] LANGUAGE sql IMMUTABLE SET search_path TO '' AS $$ SELECT CASE WHEN cardinality(array_remove(_a, NULL)) > 0 THEN array_remove(_a, NULL) ELSE _b END $$;
CREATE FUNCTION public.atelier_int_acheteurs(_affaire uuid) RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.atelier_int_sinon((SELECT ARRAY[a.dessinateur_id, a.charge_affaires_id] FROM public.affaires a WHERE a.id = _affaire), public.atelier_int_comptes('bureau_etude')) $$;

-- Cocher : la même écriture que l'écran Fabrication, avec le droit du chef de ce métier. Rend false si c'était déjà fait.
CREATE FUNCTION public.atelier_int_finir(_piece uuid, _metier integer) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p public.fabrication_pieces; m public.fabrication_piece_metiers; v uuid := gen_random_uuid();
BEGIN
  SELECT * INTO p FROM public.fabrication_pieces WHERE id = _piece; IF p.id IS NULL THEN RAISE EXCEPTION 'Pièce introuvable'; END IF;
  PERFORM public.atelier_int_chantier_ouvert(p.affaire_id);
  IF NOT public.atelier_int_peut_finir(p.affaire_id, _metier) THEN RAISE EXCEPTION 'Seul le chef de ce métier peut cocher ou décocher : %', coalesce(public.atelier_int_metier(_metier), '?') USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:' || p.affaire_id::text, 0));
  SELECT * INTO p FROM public.fabrication_pieces WHERE id = _piece AND supprime_le IS NULL FOR UPDATE; IF p.id IS NULL OR p.est_groupe THEN RAISE EXCEPTION 'Pièce retirée de la liste, ou groupe de pièces'; END IF;
  SELECT * INTO m FROM public.fabrication_piece_metiers WHERE piece_id = p.id AND metier_id = _metier AND actif FOR UPDATE; IF m.piece_id IS NULL THEN RAISE EXCEPTION 'Ce métier n''intervient pas sur « % »', p.nom; END IF;
  IF m.statut = 'termine' THEN RETURN false; END IF;
  UPDATE public.fabrication_piece_metiers SET statut = 'termine', validation_id = v, termine_le = clock_timestamp(), termine_par = auth.uid(), termine_par_libelle = public.fabrication_acteur_interne() WHERE piece_id = p.id AND metier_id = _metier;
  PERFORM public.fabrication_journaliser_interne(p.affaire_id, p.id, _metier, 'termine', NULL, v);
  RETURN true;
END $$;
-- Décocher : avec un motif ; ou sans, dans les dix minutes et par la même personne (erreur de doigt).
CREATE FUNCTION public.atelier_int_rouvrir(_piece uuid, _metier integer, _motif text, _annuler boolean) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE p public.fabrication_pieces; m public.fabrication_piece_metiers; c uuid;
BEGIN
  SELECT * INTO p FROM public.fabrication_pieces WHERE id = _piece; IF p.id IS NULL THEN RAISE EXCEPTION 'Pièce introuvable'; END IF;
  PERFORM public.atelier_int_chantier_ouvert(p.affaire_id);
  IF NOT public.atelier_int_peut_finir(p.affaire_id, _metier) THEN RAISE EXCEPTION 'Seul le chef de ce métier peut cocher ou décocher : %', coalesce(public.atelier_int_metier(_metier), '?') USING ERRCODE = '42501'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('fabrication:' || p.affaire_id::text, 0));
  SELECT * INTO m FROM public.fabrication_piece_metiers WHERE piece_id = p.id AND metier_id = _metier FOR UPDATE; IF m.piece_id IS NULL OR m.statut <> 'termine' THEN RETURN false; END IF;
  IF _annuler THEN IF m.termine_par IS DISTINCT FROM auth.uid() OR clock_timestamp() > m.termine_le + interval '10 minutes' THEN RAISE EXCEPTION 'Trop tard pour annuler : décochez avec un motif'; END IF;
  ELSIF char_length(btrim(coalesce(_motif, ''))) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Pourquoi décocher ? Écrivez un motif'; END IF;
  SELECT j.id INTO c FROM public.fabrication_journal j WHERE j.reference_operation = m.validation_id AND j.evenement = 'termine' ORDER BY j.survenu_le DESC LIMIT 1;
  PERFORM public.fabrication_journaliser_interne(p.affaire_id, p.id, _metier, CASE WHEN _annuler THEN 'annule' ELSE 'rouvert' END, nullif(btrim(_motif), ''), m.validation_id, c);
  UPDATE public.fabrication_piece_metiers SET statut = 'a_faire', validation_id = NULL, termine_le = NULL, termine_par = NULL, termine_par_libelle = NULL WHERE piece_id = p.id AND metier_id = _metier;
  RETURN true;
END $$;
-- Après des coches : prévenir le métier d'après (une fois toutes les trois heures par chantier, et quand tout est arrivé), puis le chef de projet quand tout est fini.
CREATE FUNCTION public.atelier_int_arrivees(_affaire uuid, _avant text[]) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r record; v jsonb := '[]'; n text := public.atelier_int_chantier(_affaire); q text;
BEGIN
  FOR r IN SELECT e.metier_id, sum(e.quantite) FILTER (WHERE e.prete AND e.statut <> 'termine' AND NOT (e.piece_id || ':' || e.metier_id) = ANY (_avant)) AS neuves, bool_and(e.prete OR e.statut = 'termine') AS tout FROM public.atelier_int_etapes(ARRAY[_affaire]) e GROUP BY 1 LOOP
    CONTINUE WHEN coalesce(r.neuves, 0) = 0; q := trim_scale(r.neuves)::text || CASE WHEN r.neuves > 1 THEN ' pièces arrivent' ELSE ' pièce arrive' END;
    v := v || to_jsonb(format('%s %s%s', q, public.atelier_int_vers(r.metier_id), CASE WHEN r.tout THEN ', tout y est' ELSE '' END));
    IF r.tout OR NOT EXISTS (SELECT 1 FROM public.atelier_journal j WHERE j.geste = 'arrivee' AND j.affaire_id = _affaire AND j.detail->>'metier_id' = r.metier_id::text AND j.le > now() - interval '3 hours') THEN
      PERFORM public.atelier_int_prevenir(public.atelier_int_chefs(r.metier_id), 'Du travail arrive : ' || n, format('%s %s%s.', q, public.atelier_int_vers(r.metier_id), CASE WHEN r.tout THEN '. Tout est là' ELSE '' END));
      PERFORM public.atelier_int_noter('arrivee', _affaire, jsonb_build_object('metier_id', r.metier_id, 'pieces', r.neuves)); END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM public.atelier_int_etapes(ARRAY[_affaire]) e WHERE e.statut <> 'termine') THEN
    PERFORM public.atelier_int_prevenir(public.atelier_int_projet(_affaire), 'Fabrication finie : ' || n, 'Toutes les pièces sont cochées. Reste le contrôle avant départ.'); v := v || to_jsonb('tout est fini, reste le contrôle avant départ'::text); END IF;
  RETURN v;
END $$;

CREATE FUNCTION public.atelier_int_appliquer(_actions jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE x jsonb; t text; ph jsonb := '[]'; al jsonb := '[]'; ids jsonb := '[]'; aff uuid; met integer; ch text; h text; v uuid; q jsonb; js date[]; j2 date[]; auj date := public.heures_int_aujourdhui(); n integer; k integer; du date; au date; txt text; b boolean;
  pc public.fabrication_pieces; mt public.atelier_matieres; rf public.atelier_renforts; mc public.atelier_machines; sg public.fabrication_signalements; av text[]; noms text[];
BEGIN
  IF jsonb_typeof(_actions) IS DISTINCT FROM 'array' OR jsonb_array_length(_actions) NOT BETWEEN 1 AND 80 THEN RAISE EXCEPTION 'De 1 à 80 gestes à la fois'; END IF;
  FOR x IN SELECT e.value FROM jsonb_array_elements(_actions) WITH ORDINALITY e(value, o) ORDER BY e.o LOOP
    t := x->>'geste'; aff := nullif(x->>'affaire_id', '')::uuid; met := nullif(x->>'metier_id', '')::integer; txt := nullif(btrim(x->>'texte'), ''); ch := NULL; h := NULL; v := NULL;
    IF met IS NOT NULL AND met NOT IN (1,2,3,4,5,9) THEN RAISE EXCEPTION 'Métier d''atelier attendu'; END IF;
    IF char_length(txt) > 1000 THEN RAISE EXCEPTION 'Texte trop long (1 000 caractères au plus)'; END IF;
    IF x ? 'piece_id' AND nullif(x->>'piece_id', '') IS NOT NULL THEN SELECT * INTO pc FROM public.fabrication_pieces p WHERE p.id = (x->>'piece_id')::uuid AND p.supprime_le IS NULL AND NOT p.est_groupe; IF pc.id IS NULL THEN RAISE EXCEPTION 'Pièce introuvable'; END IF; aff := coalesce(aff, pc.affaire_id); IF pc.affaire_id <> aff THEN RAISE EXCEPTION 'Cette pièce est d''un autre chantier'; END IF; ELSE pc := NULL; END IF;
    IF aff IS NOT NULL THEN ch := public.atelier_int_chantier_ouvert(aff); END IF;

    IF t IN ('travail','retirer') THEN
      IF NOT public.atelier_int_chef() THEN RAISE EXCEPTION 'Donner le travail : réservé aux chefs et à la logistique' USING ERRCODE = '42501'; END IF;
      IF t = 'travail' AND (aff IS NULL OR met IS NULL) THEN RAISE EXCEPTION 'Chantier et métier obligatoires'; END IF;
      js := ARRAY(SELECT DISTINCT d::date FROM jsonb_array_elements_text(coalesce(x->'jours', '[]'::jsonb)) d ORDER BY 1); IF cardinality(js) NOT BETWEEN 1 AND 70 OR js[1] < auj - 7 OR js[cardinality(js)] > auj + 130 THEN RAISE EXCEPTION 'Entre 1 et 70 jours, dans les quatre mois à venir'; END IF;
      IF EXISTS (SELECT 1 FROM unnest(js) d WHERE extract(isodow FROM d) > 5) THEN js := ARRAY(SELECT d FROM unnest(js) d WHERE extract(isodow FROM d) < 6 ORDER BY 1); al := al || to_jsonb('Samedi et dimanche ne se posent pas ici'::text); CONTINUE WHEN cardinality(js) = 0; END IF;
      IF jsonb_typeof(x->'personnes') IS DISTINCT FROM 'array' OR jsonb_array_length(x->'personnes') NOT BETWEEN 1 AND 40 THEN RAISE EXCEPTION 'Au moins une personne'; END IF; noms := '{}'; n := 0;
      FOR q IN SELECT e.value FROM jsonb_array_elements(x->'personnes') e LOOP
        v := (q->>'id')::uuid; b := coalesce(q->>'origine', 'employe') = 'employe'; h := NULL;
        IF b THEN SELECT e.prenom INTO h FROM public.employes e WHERE e.id = v AND e.actif; ELSE SELECT i.prenom INTO h FROM public.dispos_intervenants i WHERE i.id = v AND i.actif AND i.employe_id IS NULL; END IF; IF h IS NULL THEN RAISE EXCEPTION 'Personne inconnue ou inactive'; END IF;
        IF t = 'travail' THEN
          j2 := ARRAY(SELECT d FROM unnest(js) d WHERE NOT (b AND public.atelier_int_absent(v, d)) ORDER BY 1);
          IF cardinality(j2) < cardinality(js) THEN al := al || to_jsonb(format('%s est absent %s', h, public.atelier_int_jours((SELECT min(d) FROM unnest(js) d WHERE NOT d = ANY (j2)), (SELECT max(d) FROM unnest(js) d WHERE NOT d = ANY (j2))))); CONTINUE WHEN cardinality(j2) = 0; END IF;
          IF coalesce((x->>'remplacer')::boolean, false) THEN DELETE FROM public.assignations s WHERE s.pole_planning = 'atelier' AND s.date = ANY (j2) AND coalesce(s.employe_id, s.dispos_intervenant_id) = v AND NOT (s.affaire_id = aff AND s.metier_id IS NOT DISTINCT FROM met); END IF;
          INSERT INTO public.assignations (affaire_id, metier_id, employe_id, dispos_intervenant_id, date, demi_journee, heures, terrain, source_terrain, role_terrain, pole_planning, phase, created_by) SELECT aff, met, CASE WHEN b THEN v END, CASE WHEN NOT b THEN v END, d, 'JOURNEE', 0, true, 'manuelle', 'equipier', 'atelier', 'fabrication', auth.uid() FROM unnest(j2) d ON CONFLICT DO NOTHING;
          GET DIAGNOSTICS k = ROW_COUNT; n := n + k; noms := noms || h;
          SELECT string_agg(format('%s le %s', z.numero, to_char(z.date, 'DD/MM')), ', ' ORDER BY z.date) INTO txt FROM (SELECT DISTINCT a.numero, s.date FROM public.assignations s JOIN public.affaires a ON a.id = s.affaire_id WHERE s.pole_planning IS DISTINCT FROM 'atelier' AND NOT s.historique_terrain AND s.date = ANY (j2) AND coalesce(s.employe_id, s.dispos_intervenant_id) = v AND s.statut_confirmation::text IS DISTINCT FROM 'refusee' LIMIT 5) z;
          IF txt IS NOT NULL THEN al := al || to_jsonb(format('%s est aussi prévu au montage : %s', h, txt)); END IF;
          IF b AND EXISTS (SELECT 1 FROM unnest(j2) d WHERE public.heures_int_dispo(v, d) = 'pas_dispo') THEN al := al || to_jsonb(format('%s a dit ne pas être libre un de ces jours', h)); END IF;
        ELSE DELETE FROM public.assignations s WHERE s.pole_planning = 'atelier' AND s.date = ANY (js) AND coalesce(s.employe_id, s.dispos_intervenant_id) = v AND (aff IS NULL OR s.affaire_id = aff) AND (met IS NULL OR s.metier_id = met); GET DIAGNOSTICS k = ROW_COUNT; n := n + k; noms := noms || h; END IF;
      END LOOP;
      CONTINUE WHEN cardinality(noms) = 0; h := public.atelier_int_jours(js[1], js[cardinality(js)]) || CASE WHEN cardinality(js) > 1 THEN format(' (%s jours)', cardinality(js)) ELSE '' END;
      ph := ph || to_jsonb(CASE WHEN t = 'travail' THEN format('%s : %s, %s, %s', array_to_string(noms, ', '), ch, public.atelier_int_metier(met), h) ELSE format('%s : retiré de %s, %s', array_to_string(noms, ', '), coalesce(ch, 'l''atelier'), h) END);
      PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('metier_id', met, 'jours', to_jsonb(js), 'personnes', x->'personnes', 'lignes', n));

    ELSIF t = 'fini' THEN
      IF met IS NULL THEN RAISE EXCEPTION 'Quel métier a fini ?'; END IF;
      noms := CASE WHEN pc.id IS NOT NULL THEN ARRAY[pc.id::text] WHEN jsonb_typeof(x->'pieces') = 'array' THEN ARRAY(SELECT DISTINCT e FROM jsonb_array_elements_text(x->'pieces') e)
        ELSE ARRAY(SELECT p.id::text FROM public.fabrication_pieces p JOIN public.fabrication_piece_metiers m ON m.piece_id = p.id AND m.metier_id = met AND m.actif WHERE p.affaire_id = aff AND p.supprime_le IS NULL AND NOT p.est_groupe AND m.statut <> 'termine' ORDER BY p.ordre, p.id) END;
      IF aff IS NULL AND cardinality(noms) > 0 THEN SELECT p.affaire_id INTO aff FROM public.fabrication_pieces p WHERE p.id = noms[1]::uuid; ch := public.atelier_int_chantier_ouvert(aff); END IF;
      IF cardinality(noms) = 0 THEN IF aff IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.fabrication_pieces p WHERE p.affaire_id = aff AND p.supprime_le IS NULL AND NOT p.est_groupe) THEN RAISE EXCEPTION 'Ce chantier n''a pas de pièces : créez-les d''abord depuis le devis'; END IF; al := al || to_jsonb(format('%s, %s : rien à cocher, tout est déjà fait', ch, public.atelier_int_metier(met))); CONTINUE; END IF;
      IF cardinality(noms) > 400 OR EXISTS (SELECT 1 FROM unnest(noms) u LEFT JOIN public.fabrication_pieces p ON p.id = u::uuid WHERE p.affaire_id IS DISTINCT FROM aff) THEN RAISE EXCEPTION 'Des pièces d''un seul chantier à la fois'; END IF;
      av := ARRAY(SELECT e.piece_id || ':' || e.metier_id FROM public.atelier_int_etapes(ARRAY[aff]) e WHERE e.prete AND e.statut <> 'termine'); n := 0;
      SELECT count(*) INTO k FROM unnest(noms) u WHERE NOT (u || ':' || met) = ANY (av) AND EXISTS (SELECT 1 FROM public.fabrication_piece_metiers m WHERE m.piece_id = u::uuid AND m.metier_id = met AND m.statut <> 'termine');
      IF k > 0 THEN al := al || to_jsonb(format('%s : %s cochée%s avant que le métier d''avant ait fini', ch, CASE WHEN k > 1 THEN k || ' pièces' ELSE 'une pièce' END, CASE WHEN k > 1 THEN 's' ELSE '' END)); END IF;
      FOREACH h IN ARRAY noms LOOP IF public.atelier_int_finir(h::uuid, met) THEN n := n + 1; END IF; END LOOP;
      ph := ph || to_jsonb(format('%s, %s : %s', ch, public.atelier_int_metier(met), CASE WHEN n = 0 THEN 'déjà fait' WHEN pc.id IS NOT NULL OR cardinality(noms) = 1 THEN '« ' || (SELECT p.nom FROM public.fabrication_pieces p WHERE p.id = noms[1]::uuid) || ' » fini' ELSE n || CASE WHEN n > 1 THEN ' pièces finies' ELSE ' pièce finie' END END));
      IF n > 0 THEN ph := ph || public.atelier_int_arrivees(aff, av); PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('metier_id', met, 'pieces', n)); END IF;

    ELSIF t = 'rouvrir' THEN
      IF pc.id IS NULL OR met IS NULL THEN RAISE EXCEPTION 'Quelle pièce, quel métier ?'; END IF; b := coalesce((x->>'annuler')::boolean, false);
      IF public.atelier_int_rouvrir(pc.id, met, coalesce(x->>'motif', txt), b) THEN ph := ph || to_jsonb(format('%s, %s : « %s » de nouveau à faire', ch, public.atelier_int_metier(met), pc.nom)); PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('metier_id', met, 'piece_id', pc.id, 'annule', b)); ELSE al := al || to_jsonb(format('« %s » n''était pas cochée', pc.nom)); END IF;

    ELSIF t = 'bloque' THEN
      IF pc.id IS NULL OR coalesce(x->>'motif', '') NOT IN ('plan_manquant_illisible','cote_a_verifier','matiere_manquante','piece_a_refaire') THEN RAISE EXCEPTION 'Quelle pièce, et pourquoi elle bloque ?'; END IF;
      INSERT INTO public.fabrication_signalements (affaire_id, piece_id, motif, note, cree_par) VALUES (aff, pc.id, x->>'motif', txt, auth.uid()) RETURNING id INTO v;
      PERFORM public.fabrication_journaliser_interne(aff, pc.id, NULL, 'signalement', (x->>'motif') || coalesce(' : ' || txt, ''), v); ids := ids || to_jsonb(v); h := public.atelier_int_libelle(x->>'motif');
      PERFORM public.atelier_int_prevenir((SELECT CASE WHEN x->>'motif' = 'piece_a_refaire' THEN public.atelier_int_sinon(public.atelier_int_projet(aff), public.atelier_int_comptes('admin')) WHEN x->>'motif' = 'matiere_manquante' THEN public.atelier_int_acheteurs(aff)
          ELSE public.atelier_int_sinon(ARRAY[a.dessinateur_id], public.atelier_int_comptes('bureau_etude')) || a.chef_projet_id END FROM public.affaires a WHERE a.id = aff), 'Bloqué à l''atelier : ' || ch, format('« %s » : %s.%s', pc.nom, h, coalesce(' ' || txt, '')));
      ph := ph || to_jsonb(format('%s, « %s » bloquée : %s', ch, pc.nom, h)); PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('piece_id', pc.id, 'motif', x->>'motif'));

    ELSIF t = 'repondre' THEN
      SELECT * INTO sg FROM public.fabrication_signalements s WHERE s.id = (x->>'id')::uuid FOR UPDATE; IF sg.id IS NULL THEN RAISE EXCEPTION 'Signalement introuvable'; END IF; ch := public.atelier_int_chantier_ouvert(sg.affaire_id);
      IF NOT (sg.cree_par = auth.uid() OR public.atelier_int_chef() OR public.fabrication_droit_interne(sg.affaire_id, 'modifier') OR auth.uid() = ANY (public.atelier_int_projet(sg.affaire_id)) OR public.atelier_int_role('bureau_etude')) THEN RAISE EXCEPTION 'Réponse réservée au bureau d''études, au projet et aux chefs' USING ERRCODE = '42501'; END IF;
      IF sg.traite_le IS NOT NULL THEN al := al || to_jsonb(format('%s : déjà répondu', ch)); CONTINUE; END IF;
      UPDATE public.fabrication_signalements SET traite_le = clock_timestamp(), traite_par = auth.uid(), reponse = txt WHERE id = sg.id; PERFORM public.fabrication_journaliser_interne(sg.affaire_id, sg.piece_id, NULL, 'traite', txt, sg.id); SELECT p.nom INTO h FROM public.fabrication_pieces p WHERE p.id = sg.piece_id;
      PERFORM public.atelier_int_prevenir(ARRAY[sg.cree_par], 'Débloqué : ' || ch, format('« %s »%s', h, coalesce(' : ' || txt, ' : c''est réglé.'))); ph := ph || to_jsonb(format('%s, « %s » débloquée%s', ch, h, coalesce(' : ' || txt, ''))); PERFORM public.atelier_int_noter(t, sg.affaire_id, jsonb_build_object('piece_id', sg.piece_id));

    ELSIF t = 'manque' THEN
      IF char_length(coalesce(txt, '')) NOT BETWEEN 2 AND 300 THEN RAISE EXCEPTION 'Qu''est-ce qui manque ? (300 caractères au plus)'; END IF; b := coalesce((x->>'bloque')::boolean, false);
      INSERT INTO public.atelier_matieres (affaire_id, piece_id, metier_id, texte, quantite, pour_le, bloque, cree_par) VALUES (aff, pc.id, met, txt, nullif(btrim(x->>'quantite'), ''), nullif(x->>'pour_le', '')::date, b, auth.uid()) RETURNING * INTO mt; ids := ids || to_jsonb(mt.id);
      h := format('%s%s%s%s', mt.texte, coalesce(' (' || mt.quantite || ')', ''), CASE WHEN mt.pour_le IS NOT NULL THEN ', pour le ' || to_char(mt.pour_le, 'DD/MM') ELSE '' END, CASE WHEN b THEN ', ça bloque le travail' ELSE '' END);
      PERFORM public.atelier_int_prevenir(public.atelier_int_acheteurs(aff), 'À commander : ' || coalesce(ch, 'atelier'), h || '.'); ph := ph || to_jsonb(format('%s, il manque : %s', coalesce(ch, 'Atelier'), h)); PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('matiere_id', mt.id));

    ELSIF t IN ('commande','recu','matiere_annuler') THEN
      IF nullif(x->>'id', '') IS NULL AND t = 'recu' THEN
        IF char_length(coalesce(txt, '')) NOT BETWEEN 2 AND 300 THEN RAISE EXCEPTION 'Qu''est-ce qui est arrivé ?'; END IF; INSERT INTO public.atelier_matieres (affaire_id, metier_id, texte, quantite, statut, commande_le, cree_par) VALUES (aff, met, txt, nullif(btrim(x->>'quantite'), ''), 'commande', now(), auth.uid()) RETURNING * INTO mt; txt := NULL; ids := ids || to_jsonb(mt.id);
      ELSE SELECT * INTO mt FROM public.atelier_matieres m WHERE m.id = (x->>'id')::uuid FOR UPDATE; IF mt.id IS NULL THEN RAISE EXCEPTION 'Ligne introuvable'; END IF; ch := public.atelier_int_chantier(mt.affaire_id); END IF;
      IF mt.statut NOT IN ('demande','commande') THEN al := al || to_jsonb(format('« %s » : déjà %s', mt.texte, CASE mt.statut WHEN 'recu' THEN 'reçu' ELSE 'annulé' END)); CONTINUE; END IF;
      IF t = 'commande' THEN
        IF NOT public.atelier_int_role('admin','bureau_etude','commercial') THEN RAISE EXCEPTION 'Commander : réservé au bureau d''études et au chargé d''affaires' USING ERRCODE = '42501'; END IF;
        UPDATE public.atelier_matieres SET statut = 'commande', etat = NULL, fournisseur = coalesce(nullif(btrim(x->>'fournisseur'), ''), fournisseur), promis_le = coalesce(nullif(x->>'promis_le', '')::date, promis_le), reponse = coalesce(txt, reponse), commande_le = now(), commande_par = auth.uid(), maj_le = now() WHERE id = mt.id RETURNING * INTO mt;
        h := format('commandé%s%s', coalesce(' chez ' || mt.fournisseur, ''), CASE WHEN mt.promis_le IS NOT NULL THEN ', promis le ' || to_char(mt.promis_le, 'DD/MM') ELSE '' END);
        IF mt.pour_le IS NOT NULL AND mt.promis_le > mt.pour_le THEN al := al || to_jsonb(format('« %s » arrivera après la date voulue (%s)', mt.texte, to_char(mt.pour_le, 'DD/MM'))); END IF; PERFORM public.atelier_int_prevenir(ARRAY[mt.cree_par], 'Commandé : ' || coalesce(ch, 'atelier'), mt.texte || ' : ' || h || '.');
      ELSIF t = 'recu' THEN
        h := coalesce(x->>'etat', 'complet'); IF h NOT IN ('complet','partiel','abime') THEN RAISE EXCEPTION 'Complet, incomplet ou abîmé ?'; END IF;
        UPDATE public.atelier_matieres SET statut = CASE h WHEN 'complet' THEN 'recu' WHEN 'abime' THEN 'demande' ELSE 'commande' END, etat = h, recu_le = now(), recu_par = auth.uid(), place = coalesce(nullif(btrim(x->>'place'), ''), place), reponse = coalesce(txt, reponse), maj_le = now() WHERE id = mt.id RETURNING * INTO mt;
        IF h <> 'complet' THEN PERFORM public.atelier_int_prevenir(public.atelier_int_sinon(ARRAY[mt.commande_par], public.atelier_int_acheteurs(mt.affaire_id)), CASE h WHEN 'abime' THEN 'Reçu abîmé : ' ELSE 'Reçu incomplet : ' END || coalesce(ch, 'atelier'), mt.texte || coalesce('. ' || txt, '.')); END IF;
        IF mt.cree_par IS DISTINCT FROM auth.uid() THEN PERFORM public.atelier_int_prevenir(ARRAY[mt.cree_par], 'Arrivé : ' || coalesce(ch, 'atelier'), format('%s (%s)%s.', mt.texte, public.atelier_int_libelle(h), coalesce(', rangé : ' || mt.place, ''))); END IF; h := format('reçu, %s%s', public.atelier_int_libelle(h), coalesce(', rangé : ' || mt.place, ''));
      ELSE
        IF NOT (mt.cree_par = auth.uid() OR public.atelier_int_role('admin','bureau_etude','commercial')) THEN RAISE EXCEPTION 'Seule la personne qui a demandé peut annuler, ou celle qui commande' USING ERRCODE = '42501'; END IF;
        UPDATE public.atelier_matieres SET statut = 'annule', reponse = coalesce(txt, reponse), maj_le = now() WHERE id = mt.id; PERFORM public.atelier_int_prevenir(ARRAY[mt.cree_par], 'Pas commandé : ' || coalesce(ch, 'atelier'), mt.texte || coalesce(' : ' || txt, '') || '.'); h := 'annulé'; END IF;
      ph := ph || to_jsonb(format('%s, %s : %s', coalesce(ch, 'Atelier'), mt.texte, h)); PERFORM public.atelier_int_noter(t, mt.affaire_id, jsonb_build_object('matiere_id', mt.id));

    ELSIF t = 'renfort' THEN
      IF met IS NULL THEN RAISE EXCEPTION 'Quel métier ?'; END IF; IF NOT public.atelier_int_chef() THEN RAISE EXCEPTION 'Demander un renfort : réservé aux chefs' USING ERRCODE = '42501'; END IF;
      n := coalesce((x->>'nombre')::integer, 1); du := (x->>'du')::date; au := coalesce(nullif(x->>'au', '')::date, du); IF du IS NULL OR du < auj OR au < du OR au - du > 92 OR n NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Combien de personnes, et de quand à quand ?'; END IF;
      INSERT INTO public.atelier_renforts (metier_id, nombre, du, au, affaire_id, note, cree_par) VALUES (met, n, du, au, aff, left(txt, 300), auth.uid()) RETURNING id INTO v; ids := ids || to_jsonb(v);
      h := format('%s personne%s en %s, %s%s', n, CASE WHEN n > 1 THEN 's' ELSE '' END, public.atelier_int_metier(met), public.atelier_int_jours(du, au), coalesce(', pour ' || ch, '')); PERFORM public.atelier_int_prevenir(public.atelier_int_comptes('logistique', 'rh'), 'Renfort demandé à l''atelier', h || coalesce('. ' || txt, '.')); ph := ph || to_jsonb('Renfort demandé : ' || h); PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('renfort_id', v));
    ELSIF t = 'renfort_regler' THEN
      SELECT * INTO rf FROM public.atelier_renforts r WHERE r.id = (x->>'id')::uuid FOR UPDATE; IF rf.id IS NULL OR rf.statut = 'annule' THEN RAISE EXCEPTION 'Demande introuvable'; END IF; b := coalesce(x->>'statut', 'trouve') = 'trouve';
      IF NOT (public.atelier_int_role('admin','logistique','rh') OR NOT b AND rf.cree_par = auth.uid()) THEN RAISE EXCEPTION 'Réservé à la logistique et à la RH' USING ERRCODE = '42501'; END IF;
      UPDATE public.atelier_renforts SET statut = CASE WHEN b THEN 'trouve' ELSE 'annule' END, reponse = left(txt, 300), traite_par = auth.uid(), traite_le = now() WHERE id = rf.id; h := format('Renfort %s, %s : %s%s', public.atelier_int_metier(rf.metier_id), public.atelier_int_jours(rf.du, rf.au), CASE WHEN b THEN 'trouvé' ELSE 'annulé' END, coalesce(', ' || txt, ''));
      PERFORM public.atelier_int_prevenir(ARRAY[rf.cree_par], CASE WHEN b THEN 'Renfort trouvé' ELSE 'Renfort annulé' END, h || '.'); ph := ph || to_jsonb(h); PERFORM public.atelier_int_noter(t, rf.affaire_id, jsonb_build_object('renfort_id', rf.id));

    ELSIF t IN ('lancer','clore','reprendre','ranger','note','priorite','periode','pieces_du_devis') THEN
      IF aff IS NULL THEN RAISE EXCEPTION 'Quel chantier ?'; END IF; IF NOT (public.atelier_int_chef() OR public.fabrication_droit_interne(aff, 'modifier')) THEN RAISE EXCEPTION 'Réservé aux chefs, au bureau d''études et au chef de projet' USING ERRCODE = '42501'; END IF;
      INSERT INTO public.atelier_chantiers (affaire_id) VALUES (aff) ON CONFLICT DO NOTHING;
      IF t = 'lancer' THEN
        UPDATE public.atelier_chantiers SET lance_le = coalesce(lance_le, now()), lance_par = coalesce(lance_par, auth.uid()), clos_le = NULL, clos_par = NULL, zone = coalesce(nullif(btrim(x->>'zone'), ''), zone), note = coalesce(left(txt, 500), note), maj_le = now(), maj_par = auth.uid() WHERE affaire_id = aff; h := 'lancé à l''atelier';
        IF NOT EXISTS (SELECT 1 FROM public.atelier_int_depart(aff, auj)) THEN al := al || to_jsonb(ch || ' : pas de date de montage, demandez-la'); END IF; IF NOT EXISTS (SELECT 1 FROM public.fabrication_pieces p WHERE p.affaire_id = aff AND p.supprime_le IS NULL) THEN al := al || to_jsonb(ch || ' : aucune pièce, créez-les depuis le devis'); END IF;
        IF NOT EXISTS (SELECT 1 FROM public.fabrication_documents d WHERE d.affaire_id = aff AND d.retire_le IS NULL AND d.usage = 'plan') THEN al := al || to_jsonb(ch || ' : aucun plan accroché'); END IF; SELECT count(*) INTO n FROM public.atelier_matieres m WHERE m.affaire_id = aff AND m.statut IN ('demande','commande'); IF n > 0 THEN al := al || to_jsonb(format('%s : %s matière%s à recevoir', ch, n, CASE WHEN n > 1 THEN 's' ELSE '' END)); END IF;
        PERFORM public.atelier_int_prevenir(public.atelier_int_projet(aff), 'Lancé à l''atelier : ' || ch, coalesce(txt, 'La fabrication commence.'));
      ELSIF t = 'clore' THEN
        SELECT count(*) INTO n FROM public.atelier_int_etapes(ARRAY[aff]) e WHERE e.statut <> 'termine'; IF n > 0 THEN al := al || to_jsonb(format('%s : %s case%s pas cochée%s', ch, n, CASE WHEN n > 1 THEN 's' ELSE '' END, CASE WHEN n > 1 THEN 's' ELSE '' END)); END IF;
        UPDATE public.atelier_chantiers SET clos_le = now(), clos_par = auth.uid(), zone = NULL, priorite_le = NULL, priorite_par = NULL, maj_le = now(), maj_par = auth.uid() WHERE affaire_id = aff; h := 'fini pour l''atelier, il quitte la liste';
      ELSIF t = 'reprendre' THEN UPDATE public.atelier_chantiers SET clos_le = NULL, clos_par = NULL, maj_le = now(), maj_par = auth.uid() WHERE affaire_id = aff; h := 'de retour dans la liste de l''atelier';
      ELSIF t = 'ranger' THEN h := nullif(btrim(x->>'zone'), ''); IF char_length(h) > 60 THEN RAISE EXCEPTION 'Zone : 60 caractères au plus'; END IF; UPDATE public.atelier_chantiers SET zone = h, maj_le = now(), maj_par = auth.uid() WHERE affaire_id = aff; h := CASE WHEN h IS NULL THEN 'place libérée' ELSE 'rangé : ' || h END;
      ELSIF t = 'note' THEN UPDATE public.atelier_chantiers SET note = left(txt, 500), maj_le = now(), maj_par = auth.uid() WHERE affaire_id = aff; h := coalesce('note : ' || left(txt, 500), 'note effacée');
      ELSIF t = 'priorite' THEN b := coalesce((x->>'valeur')::boolean, true); UPDATE public.atelier_chantiers SET priorite_le = CASE WHEN b THEN now() END, priorite_par = CASE WHEN b THEN auth.uid() END, maj_le = now(), maj_par = auth.uid() WHERE affaire_id = aff; h := CASE WHEN b THEN 'passe devant les autres' ELSE 'reprend sa place' END;
        IF b THEN PERFORM public.atelier_int_prevenir((SELECT coalesce(array_agg(z.c), '{}') FROM public.atelier_int_travaux(ARRAY[aff]) w, unnest(public.atelier_int_chefs(w.metier_id)) z(c) WHERE w.reste > 0 OR w.finies < w.pieces), 'Passe devant : ' || ch, coalesce(txt, 'Ce chantier passe avant les autres.')); END IF;
      ELSIF t = 'periode' THEN
        IF NOT public.atelier_int_chef() THEN RAISE EXCEPTION 'Poser une période : réservé aux chefs et à la logistique' USING ERRCODE = '42501'; END IF; du := (x->>'du')::date; au := coalesce(nullif(x->>'au', '')::date, du); IF met IS NULL OR du IS NULL OR au < du OR au - du > 190 OR au < auj THEN RAISE EXCEPTION 'Quel métier, et de quand à quand ?'; END IF;
        INSERT INTO public.affaire_planning_metier (affaire_id, metier_id, date_debut, date_fin) VALUES (aff, met, du, au) ON CONFLICT (affaire_id, metier_id) DO UPDATE SET date_debut = excluded.date_debut, date_fin = excluded.date_fin, updated_at = now(); h := public.atelier_int_metier(met) || ' ' || public.atelier_int_jours(du, au);
        IF EXISTS (SELECT 1 FROM public.atelier_int_depart(aff, auj) d WHERE d.le <= au) THEN al := al || to_jsonb(ch || ' : cette période finit après le départ'); END IF;
      ELSE n := public.fabrication_reprendre_interne(aff); IF n = 0 THEN al := al || to_jsonb(ch || ' : rien de nouveau à reprendre du devis signé'); CONTINUE; END IF; h := n || CASE WHEN n > 1 THEN ' pièces créées depuis le devis' ELSE ' pièce créée depuis le devis' END; END IF;
      ph := ph || to_jsonb(ch || ' : ' || h); PERFORM public.atelier_int_noter(t, aff, jsonb_strip_nulls(jsonb_build_object('zone', x->>'zone')));

    ELSIF t = 'controle' THEN
      h := x->>'genre'; IF coalesce(h, '') NOT IN ('depart','revue','ronde') OR h <> 'ronde' AND aff IS NULL THEN RAISE EXCEPTION 'Quel contrôle, et de quel chantier ?'; END IF;
      IF jsonb_typeof(x->'points') IS DISTINCT FROM 'array' OR jsonb_array_length(x->'points') NOT BETWEEN 1 AND 40 OR EXISTS (SELECT 1 FROM jsonb_array_elements(x->'points') p WHERE coalesce(p->>'etat', '') NOT IN ('bon','a_reprendre','sans_objet') OR char_length(coalesce(p->>'texte', '')) NOT BETWEEN 1 AND 160 OR char_length(p->>'note') > 300) THEN RAISE EXCEPTION 'Répondez à chaque point : bon, à reprendre ou sans objet'; END IF;
      q := (SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('texte', p->>'texte', 'etat', p->>'etat', 'note', nullif(btrim(p->>'note'), '')))) FROM jsonb_array_elements(x->'points') p); b := NOT EXISTS (SELECT 1 FROM jsonb_array_elements(q) p WHERE p->>'etat' = 'a_reprendre');
      INSERT INTO public.atelier_controles (genre, affaire_id, points, note, resultat, photos, par) VALUES (h, aff, q, txt, CASE WHEN b THEN 'bon' ELSE 'a_reprendre' END, coalesce(ARRAY(SELECT d.id FROM public.affaire_documents d WHERE aff IS NOT NULL AND d.affaire_id = aff AND d.deleted_at IS NULL AND d.id::text IN (SELECT jsonb_array_elements_text(coalesce(x->'photos', '[]'::jsonb)))), '{}'), auth.uid()) RETURNING id INTO v; ids := ids || to_jsonb(v);
      SELECT string_agg(lower(p->>'texte') || coalesce(' (' || (p->>'note') || ')', ''), ', ') INTO txt FROM jsonb_array_elements(q) p WHERE p->>'etat' = 'a_reprendre'; txt := CASE WHEN b THEN CASE h WHEN 'depart' THEN 'bon pour le départ' ELSE 'tout est bon' END ELSE 'à reprendre : ' || txt END;
      IF aff IS NOT NULL AND (h = 'depart' OR NOT b) THEN PERFORM public.atelier_int_prevenir((SELECT public.atelier_int_projet(aff) || CASE WHEN h = 'revue' THEN public.atelier_int_sinon(ARRAY[a.dessinateur_id], public.atelier_int_comptes('bureau_etude')) ELSE '{}'::uuid[] END FROM public.affaires a WHERE a.id = aff), CASE h WHEN 'depart' THEN 'Contrôle avant départ : ' ELSE 'Revue de plan : ' END || ch, upper(left(txt, 1)) || substr(txt, 2) || '.'); END IF;
      ph := ph || to_jsonb(coalesce(ch || ', ', '') || public.atelier_int_libelle(h) || ' : ' || txt); PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('controle_id', v, 'genre', h, 'bon', b));

    ELSIF t = 'reprise' THEN
      IF aff IS NULL OR met IS NULL OR coalesce(x->>'decision', '') NOT IN ('refaire','reparer') OR coalesce(x->>'cause', '') NOT IN ('casse','plan','debit','matiere','finition','transport','client','autre') THEN RAISE EXCEPTION 'Quelle pièce, quel métier, refaire ou réparer, et pourquoi ?'; END IF;
      IF NOT public.atelier_int_chef() AND NOT public.fabrication_droit_interne(aff, 'modifier') THEN RAISE EXCEPTION 'Réservé aux chefs, au bureau d''études et au chef de projet' USING ERRCODE = '42501'; END IF;
      INSERT INTO public.atelier_reprises (affaire_id, piece_id, metier_id, decision, cause, heures, note, par) VALUES (aff, pc.id, met, x->>'decision', x->>'cause', nullif(x->>'heures', '')::numeric, left(txt, 500), auth.uid()) RETURNING id INTO v; ids := ids || to_jsonb(v);
      h := format('%s %s en %s (%s)', coalesce('« ' || pc.nom || ' »', 'une pièce'), public.atelier_int_libelle(x->>'decision'), public.atelier_int_metier(met), public.atelier_int_libelle(x->>'cause'));
      IF pc.id IS NOT NULL AND public.atelier_int_peut_finir(aff, met) AND public.atelier_int_rouvrir(pc.id, met, 'Reprise : ' || public.atelier_int_libelle(x->>'cause') || coalesce('. ' || txt, ''), false) THEN h := h || ', décochée'; END IF;
      PERFORM public.atelier_int_prevenir(public.atelier_int_projet(aff), 'Reprise à l''atelier : ' || ch, h || coalesce('. ' || txt, '.')); ph := ph || to_jsonb(ch || ' : ' || h); PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('reprise_id', v));

    ELSIF t IN ('machine','entretien') THEN
      SELECT * INTO mc FROM public.atelier_machines m WHERE m.id = (x->>'id')::uuid AND m.retire_le IS NULL FOR UPDATE; IF mc.id IS NULL THEN RAISE EXCEPTION 'Machine introuvable'; END IF; IF NOT (public.atelier_int_chef() OR public.atelier_int_role('bureau_etude')) THEN RAISE EXCEPTION 'Réservé aux chefs' USING ERRCODE = '42501'; END IF;
      IF t = 'entretien' THEN
        du := coalesce(nullif(x->>'le', '')::date, auj); IF du > auj OR du < auj - 400 THEN RAISE EXCEPTION 'Entretien : une date passée'; END IF; UPDATE public.atelier_machines SET entretien_le = greatest(du, coalesce(entretien_le, du)) WHERE id = mc.id; INSERT INTO public.atelier_machine_suivi (machine_id, genre, note, par) VALUES (mc.id, 'entretien', left(txt, 300), auth.uid()); h := 'entretien fait le ' || to_char(du, 'DD/MM');
      ELSE
        h := x->>'etat'; IF coalesce(h, '') NOT IN ('marche','surveiller','arret') THEN RAISE EXCEPTION 'En marche, à surveiller ou à l''arrêt ?'; END IF; du := nullif(x->>'retour_le', '')::date;
        UPDATE public.atelier_machines SET etat = h, etat_note = CASE WHEN h <> 'marche' THEN left(txt, 300) END, etat_le = now(), etat_par = auth.uid(), retour_le = CASE WHEN h <> 'marche' THEN du END WHERE id = mc.id; INSERT INTO public.atelier_machine_suivi (machine_id, genre, note, par) VALUES (mc.id, CASE h WHEN 'arret' THEN 'panne' WHEN 'surveiller' THEN 'surveiller' ELSE 'repare' END, left(txt, 300), auth.uid());
        IF h = 'arret' OR h = 'marche' AND mc.etat = 'arret' THEN PERFORM public.atelier_int_prevenir((SELECT coalesce(array_agg(DISTINCT e.profile_id), '{}') FROM public.heures_chefs c JOIN public.employes e ON e.id IN (c.employe_id, c.remplacant_id) WHERE c.perimetre = 'atelier') || public.atelier_int_comptes('atelier_chef'), CASE h WHEN 'arret' THEN 'Machine à l''arrêt : ' ELSE 'Machine de nouveau en marche : ' END || mc.nom, coalesce(txt || '. ', '') || CASE WHEN h = 'arret' AND du IS NOT NULL THEN 'Retour prévu le ' || to_char(du, 'DD/MM') || '.' WHEN h = 'arret' THEN 'Pas de date de retour.' ELSE 'Le travail peut reprendre.' END); END IF;
        IF h = 'arret' AND mc.metier_id IS NOT NULL THEN SELECT count(DISTINCT w.affaire_id) INTO n FROM public.atelier_int_travaux(ARRAY(SELECT c.affaire_id FROM public.atelier_int_chantiers(auj) c WHERE c.ouvres BETWEEN 0 AND 10)) w WHERE w.metier_id = mc.metier_id AND w.reste > 0; IF n > 0 THEN al := al || to_jsonb(format('%s chantier%s des deux semaines à venir passe%s en %s', n, CASE WHEN n > 1 THEN 's' ELSE '' END, CASE WHEN n > 1 THEN 'nt' ELSE '' END, public.atelier_int_metier(mc.metier_id))); END IF; END IF;
        h := public.atelier_int_libelle(h) || CASE WHEN h <> 'marche' AND du IS NOT NULL THEN ', retour prévu le ' || to_char(du, 'DD/MM') ELSE '' END; END IF;
      ph := ph || to_jsonb(mc.nom || ' : ' || h || coalesce(' (' || txt || ')', '')); PERFORM public.atelier_int_noter(t, NULL, jsonb_build_object('machine_id', mc.id, 'etat', x->>'etat'));
    ELSIF t IN ('machine_fiche','option') THEN
      IF NOT (public.is_admin() OR cardinality(public.atelier_int_mes_metiers()) > 0) THEN RAISE EXCEPTION 'Réservé aux chefs d''atelier et aux administrateurs' USING ERRCODE = '42501'; END IF;
      IF t = 'option' THEN
        IF coalesce(x->>'cle', '') NOT IN ('points_depart','points_ronde','points_revue','points_accueil') OR jsonb_typeof(x->'valeur') IS DISTINCT FROM 'array' OR jsonb_array_length(x->'valeur') NOT BETWEEN 1 AND 30 OR EXISTS (SELECT 1 FROM jsonb_array_elements(x->'valeur') p WHERE jsonb_typeof(p) <> 'string' OR char_length(btrim(p #>> '{}')) NOT BETWEEN 2 AND 160) THEN RAISE EXCEPTION 'De 1 à 30 points, 160 caractères au plus chacun'; END IF;
        UPDATE public.atelier_options SET valeur = x->'valeur', maj_le = now(), maj_par = auth.uid() WHERE cle = x->>'cle'; ph := ph || to_jsonb('Liste mise à jour : ' || public.atelier_int_libelle(replace(x->>'cle', 'points_', ''))); PERFORM public.atelier_int_noter(t, NULL, jsonb_build_object('cle', x->>'cle'));
      ELSE
        v := nullif(x->>'id', '')::uuid;
        IF v IS NULL THEN INSERT INTO public.atelier_machines (nom, metier_id, ordre) VALUES (btrim(coalesce(x->>'nom', '')), met, (SELECT coalesce(max(m.ordre), 0) + 1 FROM public.atelier_machines m)) RETURNING id INTO v; ids := ids || to_jsonb(v); END IF;
        UPDATE public.atelier_machines SET nom = coalesce(nullif(btrim(x->>'nom'), ''), nom), metier_id = CASE WHEN x ? 'metier_id' THEN met ELSE metier_id END, emplacement = CASE WHEN x ? 'emplacement' THEN nullif(btrim(x->>'emplacement'), '') ELSE emplacement END, contact = CASE WHEN x ? 'contact' THEN nullif(btrim(x->>'contact'), '') ELSE contact END, entretien_jours = CASE WHEN x ? 'entretien_jours' THEN nullif(x->>'entretien_jours', '')::integer ELSE entretien_jours END,
          entretien_quoi = CASE WHEN x ? 'entretien_quoi' THEN nullif(btrim(x->>'entretien_quoi'), '') ELSE entretien_quoi END, sur_autorisation = coalesce((x->>'sur_autorisation')::boolean, sur_autorisation), retire_le = CASE WHEN coalesce((x->>'retirer')::boolean, false) THEN now() ELSE retire_le END WHERE id = v AND retire_le IS NULL RETURNING * INTO mc;
        IF mc.id IS NULL THEN RAISE EXCEPTION 'Machine introuvable'; END IF; ph := ph || to_jsonb(mc.nom || CASE WHEN mc.retire_le IS NOT NULL THEN ' : retirée de la liste' ELSE ' : fiche à jour' END); PERFORM public.atelier_int_noter(t, NULL, jsonb_build_object('machine_id', mc.id)); END IF;

    ELSIF t = 'accueil' THEN
      v := (x->>'employe_id')::uuid; SELECT e.prenom || ' ' || e.nom INTO h FROM public.employes e WHERE e.id = v AND e.actif; IF h IS NULL THEN RAISE EXCEPTION 'Personne inconnue ou inactive'; END IF;
      IF NOT (public.atelier_int_role('admin','rh') OR EXISTS (SELECT 1 FROM public.heures_chefs c JOIN public.employes e ON e.id IN (c.employe_id, c.remplacant_id) WHERE e.profile_id = auth.uid())) THEN RAISE EXCEPTION 'Accueil : réservé aux chefs et à la RH' USING ERRCODE = '42501'; END IF;
      IF jsonb_typeof(x->'points') IS DISTINCT FROM 'array' OR jsonb_array_length(x->'points') NOT BETWEEN 1 AND 30 OR EXISTS (SELECT 1 FROM jsonb_array_elements(x->'points') p WHERE jsonb_typeof(p) <> 'string' OR char_length(p #>> '{}') > 160) THEN RAISE EXCEPTION 'Cochez ce qui a été expliqué'; END IF; txt := nullif(x->>'signature', ''); IF txt IS NOT NULL AND (txt !~ ('^data:image/png;base' || '64,[A-Za-z0-9+/=]+$') OR char_length(txt) > 200000) THEN RAISE EXCEPTION 'Signature illisible, recommencez'; END IF;
      INSERT INTO public.atelier_accueils AS q (employe_id, fait_le, par, points, machines, signature, signe_le) VALUES (v, auj, auth.uid(), x->'points', ARRAY(SELECT m.id FROM public.atelier_machines m WHERE m.retire_le IS NULL AND m.id::text IN (SELECT jsonb_array_elements_text(coalesce(x->'machines', '[]'::jsonb)))), txt, CASE WHEN txt IS NOT NULL THEN now() END)
        ON CONFLICT (employe_id) DO UPDATE SET fait_le = excluded.fait_le, par = excluded.par, points = excluded.points, machines = excluded.machines, signature = coalesce(excluded.signature, q.signature), signe_le = coalesce(excluded.signe_le, q.signe_le), maj_le = now();
      SELECT string_agg(m.nom, ', ' ORDER BY m.ordre) INTO txt FROM public.atelier_accueils q JOIN public.atelier_machines m ON m.id = ANY (q.machines) WHERE q.employe_id = v; ph := ph || to_jsonb(format('%s accueilli à l''atelier. Machines permises : %s', h, coalesce(txt, 'aucune'))); PERFORM public.atelier_int_noter(t, NULL, jsonb_build_object('employe_id', v));

    ELSIF t = 'prevenir' THEN
      h := x->>'quoi'; IF aff IS NULL OR coalesce(h, '') NOT IN ('retard','question','date') OR h = 'question' AND txt IS NULL THEN RAISE EXCEPTION 'Quel chantier, et que faut-il dire ?'; END IF; n := nullif(x->>'jours', '')::integer; IF n NOT BETWEEN 1 AND 60 THEN RAISE EXCEPTION 'Retard : de 1 à 60 jours'; END IF;
      txt := CASE h WHEN 'retard' THEN format('Retard à l''atelier%s%s.', coalesce(' (' || public.atelier_int_metier(met) || ')', ''), CASE WHEN n IS NOT NULL THEN format(' : %s jour%s', n, CASE WHEN n > 1 THEN 's' ELSE '' END) ELSE '' END) || coalesce(' ' || txt, '') WHEN 'date' THEN 'L''atelier a besoin de la date de montage pour s''organiser.' || coalesce(' ' || txt, '') ELSE txt END;
      av := NULL; noms := ARRAY(SELECT DISTINCT public.heures_int_nom(p) FROM unnest(public.atelier_int_projet(aff)) p WHERE p <> auth.uid()); INSERT INTO public.affaire_commentaires (affaire_id, author_id, body, mentions) VALUES (aff, auth.uid(), txt, ARRAY(SELECT DISTINCT p FROM unnest(public.atelier_int_projet(aff)) p WHERE p <> auth.uid()));
      IF cardinality(noms) = 0 THEN PERFORM public.atelier_int_prevenir(public.atelier_int_comptes('admin'), 'Message de l''atelier : ' || ch, txt); END IF; IF h = 'date' THEN INSERT INTO public.atelier_chantiers (affaire_id, date_demandee_le, date_demandee_par) VALUES (aff, now(), auth.uid()) ON CONFLICT (affaire_id) DO UPDATE SET date_demandee_le = now(), date_demandee_par = auth.uid(); END IF;
      ph := ph || to_jsonb(format('%s, message à %s : %s', ch, CASE WHEN cardinality(noms) > 0 THEN array_to_string(noms, ' et ') ELSE 'la direction' END, txt)); PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('quoi', h, 'jours', n));

    ELSIF t = 'temps' THEN
      IF aff IS NULL OR met IS NULL OR coalesce(x->>'avis', '') NOT IN ('juste','court','long') THEN RAISE EXCEPTION 'Quel métier, et le temps du devis était-il juste, trop court ou trop long ?'; END IF; IF NOT public.atelier_int_peut_finir(aff, met) THEN RAISE EXCEPTION 'Avis réservé au chef de ce métier' USING ERRCODE = '42501'; END IF;
      INSERT INTO public.atelier_avis (affaire_id, metier_id, avis, note, par) VALUES (aff, met, x->>'avis', left(txt, 300), auth.uid()) ON CONFLICT (affaire_id, metier_id) DO UPDATE SET avis = excluded.avis, note = excluded.note, le = now(), par = excluded.par; ph := ph || to_jsonb(format('%s, %s : %s%s', ch, public.atelier_int_metier(met), public.atelier_int_libelle(x->>'avis'), coalesce(' (' || txt || ')', ''))); PERFORM public.atelier_int_noter(t, aff, jsonb_build_object('metier_id', met, 'avis', x->>'avis'));
    ELSE RAISE EXCEPTION 'Geste inconnu : %', left(coalesce(t, '?'), 40); END IF;
  END LOOP;
  RETURN jsonb_build_object('phrases', ph, 'alertes', al, 'ids', ids);
END $f$;

CREATE FUNCTION public.atelier_enregistrer(_actions jsonb, _essai boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r jsonb;
BEGIN
  PERFORM public.atelier_int_ecriture(_essai);
  IF NOT coalesce(_essai, false) THEN RETURN public.atelier_int_appliquer(_actions); END IF;
  BEGIN r := public.atelier_int_appliquer(_actions); RAISE EXCEPTION USING ERRCODE = 'HX001', MESSAGE = 'essai'; EXCEPTION WHEN SQLSTATE 'HX001' THEN RETURN r || jsonb_build_object('essai', true, 'ids', '[]'::jsonb); END;
END $$;

-- Droits : tables et briques fermées ; seules les fonctions d'écran sont ouvertes aux comptes, et chacune vérifie le rôle.
DO $$ DECLARE r record; BEGIN
  FOR r IN SELECT c.oid::regclass AS t FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname IN ('atelier_options','atelier_chantiers','atelier_matieres','atelier_controles','atelier_reprises','atelier_renforts','atelier_machines','atelier_machine_suivi','atelier_accueils','atelier_avis','atelier_journal') LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', r.t); EXECUTE format('REVOKE ALL ON TABLE %s FROM PUBLIC, anon, authenticated', r.t); EXECUTE format('GRANT ALL ON TABLE %s TO service_role', r.t); END LOOP;
  FOR r IN SELECT p.oid::regprocedure AS f, p.proname LIKE 'atelier\_int\_%' AS interne FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND (p.proname LIKE 'atelier\_int\_%' OR p.proname IN ('atelier_module_version','atelier_jour','atelier_pieces','atelier_matieres_lire','atelier_semaine','atelier_libres','atelier_machines_lire','atelier_bilan_lire','atelier_reglages','atelier_compte','atelier_enregistrer')) LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.f); IF r.interne THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.f); ELSE EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated, service_role', r.f); END IF; END LOOP;
END $$;
