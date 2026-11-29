# Planning des personnes — Écrans atelier

29 novembre 2026 — livré dans le code, rien publié.

## Source retenue, confirmée avant écriture

Le « Planning atelier » (/planning-atelier), onglet Personnes, appelle lirePersonnesAtelier puis planning_atelier_personnes_lire. Ce lecteur utilise **assignations avec pole_planning = 'atelier'**. Les périodes et la charge du planning simple viennent séparément de affaire_planning_metier et des dates atelier de l’affaire ; ni staffing_plan publié ni atelier_planning ne sont utilisés comme source nominative de ce lot.

Le nouveau lecteur réutilise donc assignations. Absences : table absences, valide = true, dates et demi-journée ; les personnes Dispos liées à un employé sont rapprochées pour ce contrôle. Aucun motif n’est lu ni transmis.

La source atelier ne possède pas de localisation nominative distincte « Vitry » dans assignations : le périmètre est le pôle atelier existant, pas une adresse déduite du chantier. Aucun montage ni terrain n’est repris.

## Affichage livré

- Onglet Planning à côté d’Objets sur /atelier-ecran ; bouton Qui est où – Atelier ouvrant le plein écran du navigateur.
- Trois jours glissants à partir du jour courant, calculés côté serveur en Europe/Paris. Samedi/dimanche seulement lorsqu’une affectation atelier éligible existe ; sinon sautés. JOURNEE donne matin et après-midi ; AM/PM conservés.
- Groupes par métier, pastille couleur, métier du poste en premier et mis en évidence. Prénom + initiale uniquement, code chantier et nom limité à 48 caractères.
- Les absences validées retirent seulement les demi-journées concernées. Les personnes affectées à l’atelier et absentes aujourd’hui sont rappelées en bas : « Prénom I. · Absent », sans motif ni chantier sur la ligne d’absence. Les absences de personnes sans affectation atelier ne sont pas ajoutées à cet écran.
- Retour aux objets après deux minutes sans interaction. Le retour inverse automatique et les réglages sont réservés à la suite, sans nouvel écran de paramétrage.
- Relecture toutes les deux minutes pendant la vue Planning, y compris en arrière-plan ; rafraîchissement également lors des invalidations du flux objets existant. Aucun nouveau canal temps réel ni déclencheur ajouté.

## Sécurité

Le navigateur appelle uniquement readScreenPlanning : la session écran indépendante est contrôlée par screenContext puis de nouveau par fabrication_ecran_assert_interne dans la transaction du lecteur. Métier appairé obligatoire ; session inconnue, révoquée, expirée ou métier retiré refusés par la garde existante.

Les chantiers restent limités aux affaires signées, non archivées, affichées sur les écrans (choix manuel prioritaire). Les affectations refusées ne sont pas affichées. Le planning montre les autres métiers de cet atelier tout en mettant celui du poste en premier.

La fonction fixe est réservée à l’API écran ; droits EXECUTE vérifiés en base : anonyme false, compte humain false, service API true. Schéma de sortie strict : dates, matin/après-midi, prénom, initiale, métier, chantier, état Absent uniquement. Ni taux, heures, rémunération, contrat, téléphone, prix, client, devis ou motif d’absence ne sont retournés.

Aucune commande d’écriture planning dans cette vue. Aucun UPDATE/INSERT/DELETE de planning, d’absence, de pièce ou de devis réalisé dans ce lot.

## Migration — séparée, additive uniquement

**0164_fabrication_ecran_planning_lecture_seule.sql**, appliquée après présentation du fichier additif. Une seule nouvelle fonction public.fabrication_ecran_planning ; aucune nouvelle table, aucun changement de colonne, aucune redéfinition de fonction existante, aucun changement de données métier. Droits limités à l’API écran.

La définition, les droits et le commentaire appliqués correspondent exactement à la proposition ; seules les notes et l’enveloppe BEGIN/COMMIT sont gérées par l’outil de migration. Aucun changement non additif appliqué.

La proposition antérieure de corrections des reprises de devis reste en attente de l’accord de Gabin ; ce lot ne l’applique pas. Le point 7 conserve bien un bandeau unique, sans badge sur chaque ligne.

## Vérifications

- **84 tests réussis** dans cinq fichiers : planning (18), règles écran (10), SQL écran (36), banc appairé (1), recette 6064 (19).
- PostgreSQL jetable uniquement pour les scénarios : AM/PM/JOURNEE, absences validées/non validées, terrain exclu, refus, chantier masqué, session/métier refusés, révocation, pagination, droits minimaux, migration sans modification des données.
- Parcours navigateur avec postes fictifs appairés : 1366 × 768, 1920 × 1080 (16:9), 390 × 844 ; captures inspectées, aucun débordement horizontal, métier du poste en premier, absences discrètes, plein écran confirmé, requête de relecture après deux minutes observée, retour inactif aux objets et retour manuel au planning confirmés. Horloges simulées pour les délais ; aucune erreur navigateur.
- Compilation automatique : build OK.
- Session personnelle via lovable auth-session --self : pages Écrans atelier et Comptes écran ouvertes. **Aucun poste écran réel n’existe actuellement dans la base** : le parcours /atelier-ecran appairé contre les données réelles n’a donc pas été exercé. Aucun compte ni poste créé en production. Le parcours sur tablette physique à 2 mètres et le flux publié ne sont pas vérifiés.
- Banc fictif arrêté et détruit après vérification ; aucun travail ne reste en cours.

## Fichiers modifiés / ajoutés

- `src/components/atelier-ecran/AtelierEcran.tsx`
- `src/components/atelier-ecran/PlanningEcran.tsx`
- `src/lib/fabrication/ecran-planning.ts`
- `src/lib/fabrication/ecran-core.server.ts`
- `src/lib/fabrication/ecran.functions.ts`
- `src/lib/fabrication/ecran.css`
- `src/lib/fabrication/AGENTS.md`
- `src/routes/atelier-ecran.tsx`
- `src/lib/fabrication/__tests__/ecran-planning.test.ts`
- `src/lib/fabrication/__tests__/planning-fixture.ts`
- `e2e/fabrication/isolated-db.ts`
- `e2e/fabrication/isolated-client.ts`
- `e2e/fabrication/isolated-server.ts`
- `e2e/fabrication/planning-ecran-isole.py`
- `docs/propositions/fabrication-ecran-planning-additif.sql`
- `docs/compte-rendu-planning-ecrans-atelier.md`
- `roadmap.md`
- `drizzle/migrations/0164_fabrication_ecran_planning_lecture_seule.sql`
- `drizzle/migrations/meta/_journal.json`
- `drizzle/migrations/meta/0164_snapshot.json`
- `src/integrations/supabase/types.ts`

Les trois fichiers drizzle et le fichier types.ts sont générés par l’application de la migration ; ils n’ont pas été édités manuellement.
