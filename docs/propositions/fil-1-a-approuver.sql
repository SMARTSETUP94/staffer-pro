-- Lot 2.38 « Le fil » — proposition autonome, NON APPLIQUÉE. Gabin publie et approuve.
-- Aucun texte d'accord inventé. Aucun lien public, aucune écriture du connecteur.
-- Huit tables fermées ; fichiers privés affaires-photos/fil/, pas de photos de travail reprises.
-- Retour en arrière en fin de fichier : données du fil perdues, fichiers conservés pour retrait manuel.
DO $g$ BEGIN
 IF to_regclass('public.fil_options') IS NOT NULL THEN RAISE EXCEPTION 'Le fil existe déjà : rien appliqué.'; END IF;
 IF to_regclass('public.user_roles') IS NULL OR to_regclass('public.affaires') IS NULL OR to_regclass('public.clients') IS NULL THEN RAISE EXCEPTION 'Le socle comptes, clients et chantiers manque : rien appliqué.'; END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.buckets WHERE id='affaires-photos' AND NOT public) THEN RAISE EXCEPTION 'Le stockage affaires-photos doit être privé : rien appliqué.'; END IF;
END $g$;
CREATE TABLE public.fil_options(id boolean PRIMARY KEY DEFAULT true CHECK(id), etat text NOT NULL DEFAULT 'ferme' CHECK(etat IN ('ferme','essai','ouvert')), comptes uuid[] NOT NULL DEFAULT '{}', accord_texte text NOT NULL DEFAULT '');
INSERT INTO public.fil_options DEFAULT VALUES;
CREATE TABLE public.fil_accords(personne_id uuid PRIMARY KEY, donne_le date NOT NULL, note_par uuid NOT NULL);
CREATE TABLE public.fil_publications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), auteur_id uuid NOT NULL, affaire_id uuid REFERENCES public.affaires(id), texte text NOT NULL DEFAULT '', cree_le timestamptz NOT NULL DEFAULT now(), retire_le timestamptz, cle uuid NOT NULL, empreinte text NOT NULL, UNIQUE(auteur_id,cle));
CREATE INDEX fil_publications_date ON public.fil_publications(cree_le DESC,id DESC);
CREATE INDEX fil_publications_affaire ON public.fil_publications(affaire_id,cree_le DESC,id DESC);
CREATE INDEX fil_publications_auteur ON public.fil_publications(auteur_id);
CREATE TABLE public.fil_photos(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), publication_id uuid NOT NULL REFERENCES public.fil_publications(id), ordre integer NOT NULL, chemin text NOT NULL UNIQUE, etat text NOT NULL DEFAULT 'visible' CHECK(etat IN ('visible','retrait','corbeille')), videe_le timestamptz, effacement_demande boolean NOT NULL DEFAULT false, UNIQUE(publication_id,ordre));
CREATE TABLE public.fil_reponses(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), publication_id uuid NOT NULL REFERENCES public.fil_publications(id), auteur_id uuid NOT NULL, texte text NOT NULL, cree_le timestamptz NOT NULL DEFAULT now(), cle uuid NOT NULL, UNIQUE(auteur_id,cle));
CREATE INDEX fil_reponses_publication ON public.fil_reponses(publication_id,cree_le,id);
CREATE INDEX fil_reponses_auteur ON public.fil_reponses(auteur_id);
CREATE TABLE public.fil_clous(publication_id uuid NOT NULL REFERENCES public.fil_publications(id), personne_id uuid NOT NULL, PRIMARY KEY(publication_id,personne_id));
CREATE INDEX fil_clous_personne ON public.fil_clous(personne_id);
CREATE TABLE public.fil_gestes(personne_id uuid NOT NULL, cle uuid NOT NULL, geste jsonb NOT NULL, PRIMARY KEY(personne_id,cle));
CREATE TABLE public.fil_retraits(photo_id uuid NOT NULL REFERENCES public.fil_photos(id), personne_id uuid NOT NULL, demande_le timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(photo_id,personne_id));
CREATE INDEX fil_retraits_personne ON public.fil_retraits(personne_id);
ALTER TABLE public.affaires ADD COLUMN fil_sans_photo boolean NOT NULL DEFAULT false;
ALTER TABLE public.clients ADD COLUMN fil_sans_photo boolean NOT NULL DEFAULT false;
DO $r$ DECLARE n text; BEGIN FOREACH n IN ARRAY ARRAY['fil_options','fil_accords','fil_publications','fil_photos','fil_reponses','fil_clous','fil_gestes','fil_retraits'] LOOP
 EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',n); EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role',n); END LOOP; END $r$;
-- Même si une autre règle du bucket autorise un utilisateur, aucun accès direct au préfixe fil.
CREATE POLICY fil_stockage_prive ON storage.objects AS RESTRICTIVE FOR ALL TO anon,authenticated USING (bucket_id<>'affaires-photos' OR name NOT LIKE 'fil/%') WITH CHECK(bucket_id<>'affaires-photos' OR name NOT LIKE 'fil/%');
INSERT INTO public.capabilities(key,label,description,category,sort_order) VALUES ('fil.voir','Voir le fil','Avec accord écrit et ouverture du module','fil',1),('fil.poster','Poster dans le fil','Avec accord écrit et ouverture du module','fil',2),('fil.gerer','Gérer le fil','Modération des photos privées','fil',3);
INSERT INTO public.role_capabilities(role,capability,granted,scope) SELECT r,c,true,'all' FROM unnest(enum_range(NULL::public.app_role)) r CROSS JOIN unnest(ARRAY['fil.voir','fil.poster']) c;
INSERT INTO public.role_capabilities(role,capability,granted,scope) VALUES ('admin','fil.gerer',true,'all');
CREATE FUNCTION public.fil_int_compte(_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $f$
 SELECT _id IS NOT NULL AND EXISTS(SELECT 1 FROM user_roles WHERE user_id=_id AND status::text='actif') $f$;
CREATE FUNCTION public.fil_int_role(_id uuid,_roles text[]) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $f$
 SELECT EXISTS(SELECT 1 FROM user_roles WHERE user_id=_id AND status::text='actif' AND role::text=ANY(_roles)) $f$;
CREATE FUNCTION public.fil_int_cap(_id uuid,_cap text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $f$
 SELECT EXISTS(SELECT 1 FROM user_roles r JOIN role_capabilities c ON c.role=r.role WHERE r.user_id=_id AND r.status::text='actif' AND c.capability=_cap AND c.granted AND c.scope::text='all') $f$;
CREATE FUNCTION public.fil_int_admis(_id uuid,_cap text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $f$
 SELECT fil_int_compte(_id) AND fil_int_cap(_id,_cap) AND EXISTS(SELECT 1 FROM fil_accords WHERE personne_id=_id) AND EXISTS(SELECT 1 FROM fil_options WHERE etat='ouvert' OR (etat='essai' AND _id=ANY(comptes))) $f$;
CREATE FUNCTION public.fil_int_session() RETURNS uuid LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $f$ BEGIN
 IF auth.uid() IS NULL OR auth.jwt()->>'client_id' IS NOT NULL OR NOT fil_int_compte(auth.uid()) THEN RAISE EXCEPTION 'Accès au fil refusé' USING ERRCODE='42501'; END IF; RETURN auth.uid(); END $f$;
CREATE FUNCTION public.fil_int_texte(_texte text) RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $f$
DECLARE t text:=btrim(coalesce(_texte,'')); BEGIN
 IF char_length(t)>300 THEN RAISE EXCEPTION '300 signes au maximum' USING ERRCODE='22023'; END IF;
 -- Un montant : une monnaie, un mot de prix, ou « 350,00 » sans unité ni mot de cote. Une cote, une couture, une marge d'impression passent.
 IF t ~* '€|\m(eur|euros?|k€|prix|tarifs?|taux|devis|factur[a-z]*|TTC)\M|[0-9]\s*HT\M|\mco[uû]t(s|e|é|er|ent|ait|eux|euse)?\M'
  OR t ~* '\mmarges?\M(?!\s+(de\s+)?[0-9]+([.,][0-9]+)?\s*(mm|cm))'
  OR t ~* '\mmontants?\M\s*(:|=|de|est de|total)?\s*[0-9]+([ .][0-9]{3})*([.,][0-9]+)?(?![0-9.,])(?!\s*(mm|cm|m|x|×|\*)(?![a-z]))'
  OR t ~* '(?<![0-9x×.,])(?<!\m(h|ht|haut|hauteur|l|larg|largeur|long|longueur|p|prof|profondeur|ep|ép|epaisseur|épaisseur|diam|diamètre|cotes?)[\s.:=]{1,3})[0-9]+([ .][0-9]{3})*[.,][0-9]{2}(?![0-9.,])(?!\s*((mm|cm|m|m2|m²|m3|m³|ml|l|litres?|kg|g|t|%|°|x|×|\*|sur|par)(?![a-z])|de\s+(large|long|haut|prof|diam|[eé]pais)))(?<!(x|×|\*)\s?[0-9]{1,4}[.,][0-9]{2})'
  THEN RAISE EXCEPTION 'Aucun montant dans le fil' USING ERRCODE='22023'; END IF;
 -- Un IBAN : deux lettres et deux chiffres collés, puis au moins trois groupes de quatre.
 IF t ~* '\m[A-Z]{2}[0-9]{2}(\s?[0-9A-Z]{4}){3,7}(\s?[0-9A-Z]{1,3})?\M' AND t !~* '\mBA1[03]\M' THEN RAISE EXCEPTION 'Aucun IBAN dans le fil' USING ERRCODE='22023'; END IF;
 -- Un téléphone : français (0 ou +33, puis neuf chiffres) ou étranger (+ et huit chiffres au moins). Des cotes à la suite passent.
 IF t ~ '(?<![0-9])((\+|00)\s?33\s?\(?0?\)?|0)\s?[1-9]([\s.\-/]?[0-9]{2}){4}(?![0-9])' OR t ~ '\+[1-9]([\s.\-()]*[0-9]){8,14}' THEN RAISE EXCEPTION 'Aucun numéro de téléphone dans le fil' USING ERRCODE='22023'; END IF;
 IF t ~* '[0-9]+\s*(bis|ter)?,?\s+(rue|avenue|av\.|boulevard|bd|allée|allee|chemin|impasse|quai|place)\M|@|https?://|\mwww\.'
  OR t ~* '(?<![0-9:])(0[0-9]|1[0-9]|2[0-3]|[2-9]):[0-5][0-9](?![0-9])|(?<![0-9x×])[0-9]{1,2}\s*(h|heures?|minutes?)(?![a-z])'
  OR t ~* '\m(absen[a-z]*|malad[a-z]*|bless[a-z]*|arr[eê]t maladie|en arr[eê]t|consignes?|congés?|conges?|digicode|mot de passe)\M|\mcode\M(?!\s*(couleur|ral|ncs|pantone|barres?|teinte)\M)|(?<!\m(vis|verre|vitrage|goupille|élingue|chaîne|porte|filet) de )\ms[eé]curit[eé]\M'
  THEN RAISE EXCEPTION 'Ni coordonnée, ni heure, ni absence, ni consigne dans le fil' USING ERRCODE='22023'; END IF;
 RETURN t; END $f$;
CREATE FUNCTION public.fil_int_autorise_affaire(_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $f$
 SELECT _id IS NULL OR EXISTS(SELECT 1 FROM affaires a LEFT JOIN clients c ON c.id=a.client_id WHERE a.id=_id AND a.phase::text='signe' AND NOT a.fil_sans_photo AND NOT coalesce(c.fil_sans_photo,false)) $f$;
CREATE FUNCTION public.fil_int_prenom(_id uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $f$
 SELECT coalesce((SELECT nullif(btrim(e.prenom),'') FROM employes e WHERE e.profile_id=_id AND e.actif AND e.fusionne_dans IS NULL ORDER BY e.id LIMIT 1),(SELECT nullif(split_part(btrim(p.full_name),' ',1),'') FROM profiles p WHERE p.id=_id),'Collègue') $f$;
CREATE FUNCTION public.fil_etat() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $f$ DECLARE u uuid:=fil_int_session(); BEGIN
 RETURN jsonb_build_object('voir',fil_int_admis(u,'fil.voir'),'poster',fil_int_admis(u,'fil.poster'),'gerer',fil_int_admis(u,'fil.gerer'),'admin',fil_int_role(u,ARRAY['admin'])); END $f$;
CREATE FUNCTION public.fil_reglages(_patch jsonb DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE u uuid:=fil_int_session(); k text; BEGIN
 IF NOT fil_int_role(u,ARRAY['admin']) THEN RAISE EXCEPTION 'Administrateur seulement' USING ERRCODE='42501'; END IF;
 IF _patch IS NOT NULL THEN
  FOR k IN SELECT jsonb_object_keys(_patch) LOOP IF k NOT IN ('etat','comptes','accord_texte','accord_personne','accord_date','retirer_accord') THEN RAISE EXCEPTION 'Champ interdit'; END IF; END LOOP;
  IF _patch ? 'etat' THEN UPDATE fil_options SET etat=_patch->>'etat'; END IF;
  IF _patch ? 'comptes' THEN UPDATE fil_options SET comptes=ARRAY(SELECT jsonb_array_elements_text(_patch->'comptes')::uuid); END IF;
  IF _patch ? 'accord_texte' THEN IF char_length(_patch->>'accord_texte')>5000 THEN RAISE EXCEPTION 'Texte trop long'; END IF; UPDATE fil_options SET accord_texte=_patch->>'accord_texte'; END IF;
  IF _patch ? 'accord_personne' THEN IF NOT fil_int_compte((_patch->>'accord_personne')::uuid) THEN RAISE EXCEPTION 'Compte inactif'; END IF; INSERT INTO fil_accords VALUES ((_patch->>'accord_personne')::uuid,(_patch->>'accord_date')::date,u) ON CONFLICT(personne_id) DO UPDATE SET donne_le=excluded.donne_le,note_par=u; END IF;
  IF _patch ? 'retirer_accord' THEN DELETE FROM fil_accords WHERE personne_id=(_patch->>'retirer_accord')::uuid; END IF;
 END IF;
 RETURN jsonb_build_object('options',(SELECT to_jsonb(o) FROM fil_options o),'accords',(SELECT coalesce(jsonb_agg(to_jsonb(a)),'[]') FROM fil_accords a),'personnes',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',p.id,'nom',p.full_name) ORDER BY p.full_name,p.id),'[]') FROM profiles p WHERE fil_int_compte(p.id)));
END $f$;
CREATE FUNCTION public.fil_preparer(_affaire uuid,_texte text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$ DECLARE u uuid:=fil_int_session(); BEGIN
 PERFORM 1 FROM fil_options FOR SHARE; PERFORM 1 FROM fil_accords WHERE personne_id=u FOR SHARE;
 IF NOT fil_int_admis(u,'fil.poster') THEN RAISE EXCEPTION 'Le fil est fermé ou votre accord manque' USING ERRCODE='42501'; END IF;
 IF _affaire IS NOT NULL THEN PERFORM 1 FROM affaires WHERE id=_affaire FOR SHARE; PERFORM 1 FROM clients WHERE id=(SELECT client_id FROM affaires WHERE id=_affaire) FOR SHARE; END IF;
 IF _affaire IS NOT NULL AND EXISTS(SELECT 1 FROM affaires WHERE id=_affaire AND phase::text<>'signe') THEN RAISE EXCEPTION 'Ce chantier n’est pas encore signé : choisis « Sans chantier »' USING ERRCODE='42501'; END IF;
 IF NOT fil_int_autorise_affaire(_affaire) THEN RAISE EXCEPTION 'Pas de photo sur ce chantier ou pour ce client' USING ERRCODE='42501'; END IF;
 PERFORM fil_int_texte(_texte); RETURN true; END $f$;
CREATE FUNCTION public.fil_poster(_cle uuid,_affaire uuid,_texte text,_photos jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE u uuid:=fil_int_session(); p fil_publications; t text; h text; x jsonb; n integer:=0; BEGIN
 PERFORM fil_preparer(_affaire,_texte); t:=fil_int_texte(_texte);
 IF jsonb_typeof(_photos)<>'array' OR jsonb_array_length(_photos) NOT BETWEEN 1 AND 4 THEN RAISE EXCEPTION 'Une à quatre photos' USING ERRCODE='22023'; END IF;
 h:=md5(jsonb_build_object('affaire',_affaire,'texte',t,'photos',_photos)::text);
 PERFORM pg_advisory_xact_lock(hashtextextended(u::text||_cle::text,0)); SELECT * INTO p FROM fil_publications WHERE auteur_id=u AND cle=_cle;
 IF p.id IS NOT NULL THEN IF p.empreinte<>h THEN RAISE EXCEPTION 'Cet envoi a déjà un autre contenu'; END IF; RETURN p.id; END IF;
 INSERT INTO fil_publications(auteur_id,affaire_id,texte,cle,empreinte) VALUES(u,_affaire,t,_cle,h) RETURNING * INTO p;
 FOR x IN SELECT jsonb_array_elements(_photos) LOOP
  n:=n+1;
  IF (x->>'chemin') !~ ('^fil/'||u::text||'/'||_cle::text||'/[0-9a-f]{64}\.jpg$') OR NOT EXISTS(SELECT 1 FROM storage.objects o WHERE o.bucket_id='affaires-photos' AND o.name=x->>'chemin' AND o.metadata->>'mimetype'='image/jpeg' AND (o.metadata->>'size')::bigint BETWEEN 1 AND 5242880) THEN RAISE EXCEPTION 'Photo privée introuvable ou invalide' USING ERRCODE='22023'; END IF;
  INSERT INTO fil_photos(publication_id,ordre,chemin) VALUES(p.id,n,x->>'chemin');
 END LOOP; RETURN p.id; END $f$;
CREATE FUNCTION public.fil_int_visible(_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $f$
 SELECT EXISTS(SELECT 1 FROM fil_publications p WHERE p.id=_id AND p.retire_le IS NULL AND fil_int_autorise_affaire(p.affaire_id) AND EXISTS(SELECT 1 FROM fil_photos f WHERE f.publication_id=p.id AND f.etat='visible' AND f.videe_le IS NULL)) $f$;
CREATE FUNCTION public.fil_lire(_affaire uuid DEFAULT NULL,_avant timestamptz DEFAULT NULL,_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $f$
DECLARE u uuid:=fil_int_session(); BEGIN
 IF NOT fil_int_admis(u,'fil.voir') THEN RETURN '[]'::jsonb; END IF;
 RETURN (SELECT coalesce(jsonb_agg(z.j ORDER BY z.cree_le DESC,z.id DESC),'[]'::jsonb) FROM (SELECT p.id,p.cree_le,jsonb_build_object('id',p.id,'date',p.cree_le,'texte',p.texte,'prenom',fil_int_prenom(p.auteur_id),'mien',p.auteur_id=u,'modifiable',p.auteur_id=u AND now()<p.cree_le+interval '1 hour','affaire',CASE WHEN a.id IS NOT NULL THEN jsonb_build_object('id',a.id,'numero',a.numero,'nom',a.nom) END,
 'retirable',fil_int_admis(u,'fil.gerer') OR (fil_int_role(u,ARRAY['chef_chantier']) AND (a.chef_projet_id=u OR public.user_has_affaire_access(a.id))),
 'photos',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',f.id) ORDER BY f.ordre),'[]') FROM fil_photos f WHERE f.publication_id=p.id AND f.etat='visible' AND f.videe_le IS NULL),
 'clous',(SELECT count(*) FROM fil_clous c WHERE c.publication_id=p.id),'mon_clou',EXISTS(SELECT 1 FROM fil_clous c WHERE c.publication_id=p.id AND c.personne_id=u)) j
 FROM fil_publications p LEFT JOIN affaires a ON a.id=p.affaire_id WHERE fil_int_visible(p.id) AND (_affaire IS NULL OR p.affaire_id=_affaire) AND (_avant IS NULL OR (p.cree_le,p.id)<(_avant,_id)) ORDER BY p.cree_le DESC,p.id DESC LIMIT 20) z);
END $f$;
CREATE FUNCTION public.fil_details(_publication uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $f$ DECLARE u uuid:=fil_int_session(); BEGIN
 IF NOT fil_int_admis(u,'fil.voir') OR NOT fil_int_visible(_publication) THEN RETURN NULL; END IF;
 RETURN jsonb_build_object('clous',(SELECT coalesce(jsonb_agg(fil_int_prenom(c.personne_id) ORDER BY c.personne_id),'[]') FROM fil_clous c WHERE publication_id=_publication),'reponses',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',r.id,'texte',r.texte,'prenom',fil_int_prenom(r.auteur_id),'date',r.cree_le) ORDER BY r.cree_le,r.id),'[]') FROM fil_reponses r WHERE publication_id=_publication)); END $f$;
CREATE FUNCTION public.fil_geste(_cle uuid,_geste jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$
DECLARE u uuid:=fil_int_session(); p fil_publications; f fil_photos; ancien jsonb; g text:=_geste->>'genre'; cible uuid:=(_geste->>'id')::uuid; BEGIN
 IF NOT fil_int_admis(u,'fil.voir') THEN RAISE EXCEPTION 'Accès refusé' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(u::text||_cle::text,0)); SELECT geste INTO ancien FROM fil_gestes WHERE personne_id=u AND cle=_cle;
 IF ancien IS NOT NULL THEN IF ancien<>_geste THEN RAISE EXCEPTION 'Envoi déjà utilisé'; END IF; RETURN true; END IF;
 IF g='retrait' OR g IN ('remettre','corbeille') THEN
  SELECT * INTO f FROM fil_photos WHERE id=cible FOR UPDATE; SELECT * INTO p FROM fil_publications WHERE id=f.publication_id;
 ELSE SELECT * INTO p FROM fil_publications WHERE id=cible FOR UPDATE; END IF;
 IF p.id IS NULL THEN RAISE EXCEPTION 'Publication introuvable'; END IF;
 IF g IN ('remettre','corbeille') THEN
  IF NOT fil_int_admis(u,'fil.gerer') AND NOT (g='corbeille' AND fil_int_role(u,ARRAY['chef_chantier']) AND EXISTS(SELECT 1 FROM affaires a WHERE a.id=p.affaire_id AND (a.chef_projet_id=u OR public.user_has_affaire_access(a.id)))) THEN RAISE EXCEPTION 'Gestion refusée' USING ERRCODE='42501'; END IF;
  IF f.videe_le IS NOT NULL OR f.effacement_demande THEN RAISE EXCEPTION 'Fichier déjà vidé ou en cours de retrait définitif'; END IF;
  UPDATE fil_photos SET etat=CASE WHEN g='remettre' THEN 'visible' ELSE 'corbeille' END WHERE id=f.id;
 ELSIF g='retirer' THEN
  IF p.auteur_id<>u THEN RAISE EXCEPTION 'Auteur seulement'; END IF;
  UPDATE fil_publications SET retire_le=now() WHERE id=p.id; UPDATE fil_photos SET etat='corbeille' WHERE publication_id=p.id;
 ELSE
  IF g<>'retrait' AND NOT fil_int_visible(p.id) THEN RAISE EXCEPTION 'Publication retirée'; END IF;
  IF g='retrait' THEN UPDATE fil_photos SET etat='retrait' WHERE id=f.id AND etat='visible'; INSERT INTO fil_retraits(photo_id,personne_id) VALUES(f.id,u) ON CONFLICT DO NOTHING;
  ELSIF g='clou' THEN
   IF coalesce((_geste->>'valeur')::boolean,false) THEN INSERT INTO fil_clous VALUES(p.id,u) ON CONFLICT DO NOTHING; ELSE DELETE FROM fil_clous WHERE publication_id=p.id AND personne_id=u; END IF;
  ELSIF g='repondre' THEN
   IF NOT fil_int_admis(u,'fil.poster') THEN RAISE EXCEPTION 'Poster refusé'; END IF;
   IF fil_int_texte(_geste->>'texte')='' THEN RAISE EXCEPTION 'Réponse vide'; END IF;
   INSERT INTO fil_reponses(publication_id,auteur_id,texte,cle) VALUES(p.id,u,fil_int_texte(_geste->>'texte'),_cle);
  ELSIF g='modifier' THEN
   IF p.auteur_id<>u OR now()>=p.cree_le+interval '1 hour' OR NOT fil_int_admis(u,'fil.poster') THEN RAISE EXCEPTION 'Correction limitée à une heure'; END IF;
   UPDATE fil_publications SET texte=fil_int_texte(_geste->>'texte') WHERE id=p.id;
  ELSE RAISE EXCEPTION 'Geste inconnu'; END IF;
 END IF;
 INSERT INTO fil_gestes VALUES(u,_cle,_geste); RETURN true; END $f$;
CREATE FUNCTION public.fil_choix(_q text DEFAULT '',_selection uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $f$ DECLARE u uuid:=fil_int_session(); BEGIN
 IF NOT fil_int_admis(u,'fil.voir') THEN RETURN '[]'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',z.id,'numero',z.numero,'nom',z.nom,'interdit',NOT fil_int_autorise_affaire(z.id),'prevu',EXISTS(SELECT 1 FROM assignations s JOIN employes e ON e.id=s.employe_id WHERE e.profile_id=u AND s.affaire_id=z.id AND s.date=(now() AT TIME ZONE 'Europe/Paris')::date)) ORDER BY z.numero,z.id),'[]') FROM (SELECT a.id,a.numero,a.nom FROM affaires a WHERE a.archived_at IS NULL AND a.phase::text='signe' AND (a.id=_selection OR coalesce(_q,'')='' OR a.numero ILIKE '%'||_q||'%' OR a.nom ILIKE '%'||_q||'%') ORDER BY (a.id=_selection) DESC NULLS LAST,EXISTS(SELECT 1 FROM assignations s JOIN employes e ON e.id=s.employe_id WHERE e.profile_id=u AND s.affaire_id=a.id AND s.date=(now() AT TIME ZONE 'Europe/Paris')::date) DESC,a.numero,a.id LIMIT 50) z); END $f$;
CREATE FUNCTION public.fil_int_bureau(_u uuid,_affaire uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $f$
 SELECT fil_int_role(_u,ARRAY['admin','commercial','bureau_etude']) OR (_affaire IS NOT NULL AND fil_int_role(_u,ARRAY['chef_chantier']) AND public.user_has_affaire_access(_affaire)) $f$;
CREATE FUNCTION public.fil_sans_photo(_affaire uuid DEFAULT NULL,_client uuid DEFAULT NULL,_valeur boolean DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$ DECLARE u uuid:=fil_int_session(); BEGIN
 IF NOT fil_int_admis(u,'fil.voir') THEN RETURN NULL; END IF;
 IF (_affaire IS NULL)=(_client IS NULL) THEN RAISE EXCEPTION 'Un chantier ou un client'; END IF;
 IF _valeur IS NOT NULL THEN
  IF NOT fil_int_bureau(u,_affaire) THEN RAISE EXCEPTION 'Bureau seulement' USING ERRCODE='42501'; END IF;
  PERFORM set_config('app.fil_sans_photo','oui',true);
  IF _affaire IS NOT NULL THEN UPDATE affaires SET fil_sans_photo=_valeur WHERE id=_affaire; ELSE UPDATE clients SET fil_sans_photo=_valeur WHERE id=_client; END IF;
 END IF;
 RETURN jsonb_build_object('modifier',fil_int_bureau(u,_affaire),'valeur',CASE WHEN _affaire IS NOT NULL THEN (SELECT fil_sans_photo FROM affaires WHERE id=_affaire) ELSE (SELECT fil_sans_photo FROM clients WHERE id=_client) END); END $f$;
CREATE FUNCTION public.fil_int_garde_interdit() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $f$ BEGIN
 IF NEW.fil_sans_photo IS DISTINCT FROM OLD.fil_sans_photo AND current_setting('app.fil_sans_photo',true) IS DISTINCT FROM 'oui' THEN RAISE EXCEPTION 'Passer par le réglage du fil'; END IF; RETURN NEW; END $f$;
CREATE TRIGGER fil_garde_affaire BEFORE UPDATE OF fil_sans_photo ON public.affaires FOR EACH ROW EXECUTE FUNCTION fil_int_garde_interdit();
CREATE TRIGGER fil_garde_client BEFORE UPDATE OF fil_sans_photo ON public.clients FOR EACH ROW EXECUTE FUNCTION fil_int_garde_interdit();
-- Seul le serveur reçoit le chemin, après vérification du compte et de la visibilité actuelle.
CREATE FUNCTION public.fil_srv_fichier(_compte uuid,_photo uuid) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $f$ DECLARE chemin text; BEGIN
 IF NOT fil_int_admis(_compte,'fil.voir') THEN RETURN NULL; END IF;
 SELECT f.chemin INTO chemin FROM fil_photos f WHERE f.id=_photo AND f.etat='visible' AND f.videe_le IS NULL AND fil_int_visible(f.publication_id); RETURN chemin; END $f$;
CREATE FUNCTION public.fil_moderation() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $f$ DECLARE u uuid:=fil_int_session(); BEGIN
 IF NOT fil_int_admis(u,'fil.gerer') THEN RAISE EXCEPTION 'Gestion refusée'; END IF;
 RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',f.id,'etat',f.etat,'publication',f.publication_id,'prenom',fil_int_prenom(p.auteur_id),'numero',a.numero) ORDER BY p.cree_le DESC,f.id),'[]') FROM fil_photos f JOIN fil_publications p ON p.id=f.publication_id LEFT JOIN affaires a ON a.id=p.affaire_id WHERE f.etat<>'visible' AND f.videe_le IS NULL); END $f$;
-- La corbeille n'est vidée que sur demande explicite d'un administrateur. Les chemins restent au serveur.
CREATE FUNCTION public.fil_srv_corbeille(_compte uuid,_photo uuid,_confirmer boolean DEFAULT false) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $f$ DECLARE f fil_photos; BEGIN
 IF NOT fil_int_role(_compte,ARRAY['admin']) THEN RETURN NULL; END IF;
 SELECT * INTO f FROM fil_photos WHERE id=_photo AND etat='corbeille' AND videe_le IS NULL FOR UPDATE;
 IF f.id IS NULL THEN RETURN NULL; END IF;
 IF _confirmer THEN UPDATE fil_photos SET videe_le=now() WHERE id=f.id; ELSE UPDATE fil_photos SET effacement_demande=true WHERE id=f.id; END IF; RETURN f.chemin; END $f$;
DO $a$ DECLARE r record; BEGIN FOR r IN SELECT p.oid::regprocedure sig,p.proname n FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname LIKE 'fil\_%' LOOP
 EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',r.sig);
 IF r.n IN ('fil_etat','fil_reglages','fil_preparer','fil_poster','fil_lire','fil_details','fil_geste','fil_choix','fil_sans_photo','fil_moderation') THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated',r.sig); END IF;
 IF r.n IN ('fil_srv_fichier','fil_srv_corbeille') THEN EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role',r.sig); END IF; END LOOP; END $a$;
-- RETOUR EN ARRIÈRE : aucune autre proposition n'est touchée. Les fichiers restent privés, à retirer au serveur.
--RETOUR DROP TRIGGER fil_garde_affaire ON public.affaires;
--RETOUR DROP TRIGGER fil_garde_client ON public.clients;
--RETOUR DROP POLICY fil_stockage_prive ON storage.objects;
--RETOUR DELETE FROM public.role_capabilities WHERE capability IN ('fil.voir','fil.poster','fil.gerer');
--RETOUR DELETE FROM public.capabilities WHERE key IN ('fil.voir','fil.poster','fil.gerer');
--RETOUR DO $r$ DECLARE f record; BEGIN FOR f IN SELECT p.oid::regprocedure sig FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.proname LIKE 'fil\_%' LOOP EXECUTE 'DROP FUNCTION '||f.sig; END LOOP; END $r$;
--RETOUR DROP TABLE public.fil_retraits,public.fil_gestes,public.fil_clous,public.fil_reponses,public.fil_photos,public.fil_publications,public.fil_accords,public.fil_options;
--RETOUR ALTER TABLE public.affaires DROP COLUMN fil_sans_photo;
--RETOUR ALTER TABLE public.clients DROP COLUMN fil_sans_photo;
