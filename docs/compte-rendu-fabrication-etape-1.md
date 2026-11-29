# Fabrication & écrans atelier — étape 1, 29 novembre 2026

## Livraison 1A à 1D
- Onglet Fabrication : nouvelle liste de pièces physiques, six métiers atelier, avancement, états à faire/terminé, auteur/date, réouverture motivée, suppression logique et annulation pendant 6 secondes. Ancien modèle budgétaire intact.
- Badge « devis non signé » pour les pièces issues d’un devis Finalisé. Aucune valeur financière lue ou affichée.
- Heures du devis : interrupteur éteint par défaut, lecteur séparé soumis à son propre contrôle. Heures faites = heures prévues des pièces terminées, pas relevé réel.
- Ajout rapide hors devis, métiers et heures manuelles ; collage avec aperçu ; import CSV/TSV/Excel, choix de feuille/colonnes et préservation des codes. Repères automatiques ou proposés depuis le libellé, aperçu modifiable, quantité et codes contrôlés ; regroupement refusé après validation.
- Panneau : détails, note atelier, lien 3D, documents de la pièce/groupe/chantier, PDF/images, historique et signalements. Dépôt groupé avec proposition par code ou nom, choix humain corrigible ; fichiers privés existants, formats et taille contrôlés côté serveur.
- Plannings › Écrans atelier : chantiers signés, types, métiers, avancement, filtres, affichage manuel sans expiration. Historique consolidé, filtres métier/chantier/période et export Excel sans heures ni données commerciales.
- Étape 2 non commencée : aucune API écran, aucun compte écran, aucun Realtime, aucune caméra ni session longue.

## Migrations et comparaison demandée
- 0159 : sept tables et fonctions du fichier proposé, avec protection complète des deux triggers de reprise. Aucun remplacement des fonctions antérieures au lot, aucun backfill.
- Diff proposé → autorisé : événement reprise_erreur et acteur facultatif uniquement pour cet événement ; corps de reprise protégé par EXCEPTION WHEN others ; sans utilisateur, journal « Reprise à faire à la main ». Échec du journal lui-même absorbé pour ne jamais bloquer signature/validation.
- Incident de transcription détecté immédiatement après application : clause ON CONFLICT omise dans fabrication_metiers_enregistrer. Restauration 0160 présentée puis appliquée ; seules ces lignes sont restaurées au texte approuvé. Cette restauration ne touche qu’une fonction créée dans ce lot. Ce point n’est pas présenté comme une application initiale parfaite.
- Comparaison du SQL effectif 0159 + 0160 : égalité octet pour octet avec migration-proposee-v2.sql, SHA-256 2afab11c8a2be82a7e5ec359a58a54fc53b618792fefe1497e6a0c11e48b2504.
- 0161 : lecteur additif du statut/référence source pour le badge demandé, présenté avant application ; fichier appliqué identique au fichier présenté.

### Diff de transcription puis restauration
```diff
--- autorisé
+++ 0159
@@ -567,8 +567,7 @@
      AND NOT metier_id=ANY(_metiers)) THEN RAISE EXCEPTION 'Métier déjà terminé : rouvrir avant de le retirer'; END IF;
  UPDATE public.fabrication_piece_metiers SET actif=(metier_id=ANY(_metiers)) WHERE piece_id=p.id;
  FOREACH m IN ARRAY _metiers LOOP
-   INSERT INTO public.fabrication_piece_metiers(piece_id,metier_id,actif,ordre) VALUES(p.id,m,true,m)
-   ON CONFLICT(piece_id,metier_id) DO UPDATE SET actif=true;
+   INSERT INTO public.fabrication_piece_metiers(piece_id,metier_id,actif,ordre) VALUES(p.id,m,true,m);
  END LOOP;
  PERFORM public.fabrication_journaliser_interne(p.affaire_id,p.id,NULL,'metiers');
  -- Activer automatiquement uniquement si aucune décision manuelle n'a été prise.
```

## Vérifications
- Base réelle après application et après recette : RLS active sur chacune des sept tables ; zéro ligne dans fabrication_pieces, fabrication_piece_metiers, fabrication_piece_heures, fabrication_journal, fabrication_signalements, fabrication_documents et fabrication_affichages.
- 63 tests ciblés passent : 19 exécutent le SQL exact dans PostgreSQL local jetable avec rollback après chaque essai ; 17 vérifient les règles de fichier/codes/collage/quantité/heures/droits ; 27 couvrent navigation, onglets et chargement Excel différé.
- Tests SQL : signature et validation sans utilisateur non bloquantes, reprise défaillante et journal en panne non bloquants ; idempotence, un événement de validation, heures protégées, quantité du devis inchangée après éclatement, journal immuable, annulation 6 s, regroupement refusé après validation, masquage manuel prioritaire et rattachement inter-affaires refusé.
- Application : dernier contrôle build OK. Session admin réelle, pages Écrans atelier et Fabrication ouvertes ; lecture des heures, collage fictif aperçu puis annulé et historique vide vérifiés. Aucune erreur JavaScript observée, aucun débordement de page à 390 px.
- Captures 390 et 1366 px inspectées : Fabrication, collage, Écrans atelier et historique. Liste réelle volontairement vide : aucune reprise de chantier existant.

## Limites de recette à ne pas confondre avec une validation complète
- Les écritures Cloud (création de pièce, validation, réouverture, éclatement, signalement, dépôt et affichage) n’ont pas été exercées bout en bout via l’interface, pour ne pas laisser d’événements immuables sur des chantiers réels. Elles sont couvertes par les essais SQL jetables, pas par une recette Cloud complète.
- Le test des deux validations utilise la file SQL locale ; une course entre deux connexions Cloud distinctes reste non vérifiée.
- Les captures de matrice et panneau peuplés, et le dépôt réel d’un fichier fictif, restent à compléter dans un environnement isolé de recette. Les captures fournies ne prétendent pas montrer des pièces réelles importées.
- Le sélecteur chantier de l’historique propose les 100 premiers chantiers ; les autres restent consultables depuis leur propre fiche.
- PDF/images ont une prévisualisation ; les fichiers 3D sont conservés/téléchargeables, pas rendus en 3D à cette étape.

Aucun devis, prix, document réel, action, notification ou affichage modifié par les essais ; données SQL fictives annulées et base locale fermée. Rien publié. L’étape 2 attend votre validation de l’étape 1.
