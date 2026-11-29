-- PROPOSITION — NON APPLIQUÉE. À relire avant toute application.
-- But : prévenir les écrans atelier dès qu'une affectation atelier change (ajout, retrait, chef du jour),
--       par le flux temps réel existant (sujets privés fabrication:metier:N), au lieu d'attendre la relecture de 30 s.
-- Additif : une fonction + trois déclencheurs « après instruction » sur assignations. Aucune donnée modifiée,
--           aucune colonne, aucun droit accordé. Le signal ne contient rien ({}), comme les signaux existants (0162).
-- Sans effet sur l'écriture : toute erreur d'envoi est avalée, l'affectation est enregistrée quoi qu'il arrive.
-- Les lignes terrain (pôle vide) ne déclenchent aucun signal.

CREATE FUNCTION public.fabrication_ecran_planning_statement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE concerne boolean; m integer;
BEGIN
 IF TG_OP='INSERT' THEN SELECT EXISTS(SELECT 1 FROM planning_nouvelles WHERE pole_planning='atelier') INTO concerne;
 ELSIF TG_OP='DELETE' THEN SELECT EXISTS(SELECT 1 FROM planning_anciennes WHERE pole_planning='atelier') INTO concerne;
 ELSE SELECT EXISTS(SELECT 1 FROM planning_nouvelles WHERE pole_planning='atelier')
          OR EXISTS(SELECT 1 FROM planning_anciennes WHERE pole_planning='atelier') INTO concerne;
 END IF;
 IF concerne THEN
  -- « Qui est où » montre tous les métiers : un signal par sujet métier d'écran (6 envois au plus par instruction).
  FOREACH m IN ARRAY ARRAY[1,2,3,4,5,9] LOOP
   PERFORM realtime.send('{}'::jsonb,'changement','fabrication:metier:'||m::text,true);
  END LOOP;
 END IF;
 RETURN NULL;
EXCEPTION WHEN others THEN RETURN NULL;
END;
$fn$;
REVOKE ALL ON FUNCTION public.fabrication_ecran_planning_statement() FROM PUBLIC,anon,authenticated;

CREATE TRIGGER fabrication_ecran_planning_ajout AFTER INSERT ON public.assignations
 REFERENCING NEW TABLE AS planning_nouvelles FOR EACH STATEMENT EXECUTE FUNCTION public.fabrication_ecran_planning_statement();
CREATE TRIGGER fabrication_ecran_planning_modification AFTER UPDATE ON public.assignations
 REFERENCING NEW TABLE AS planning_nouvelles OLD TABLE AS planning_anciennes FOR EACH STATEMENT EXECUTE FUNCTION public.fabrication_ecran_planning_statement();
CREATE TRIGGER fabrication_ecran_planning_retrait AFTER DELETE ON public.assignations
 REFERENCING OLD TABLE AS planning_anciennes FOR EACH STATEMENT EXECUTE FUNCTION public.fabrication_ecran_planning_statement();
