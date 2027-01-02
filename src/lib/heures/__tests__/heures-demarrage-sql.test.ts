import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { bilanMois, type MoisHeures } from "@/lib/heures-mois";
import { cleSociete } from "@/lib/heures-equipe";
import { semaineParPersonne } from "@/lib/logistique/planning-semaine";

// « Mise en service des heures » (lot 2.22) : la migration exécutée telle quelle sur un PostgreSQL jetable,
// par-dessus toute la chaîne des heures, des contrats, de l'atelier et de la comptabilité. Données fictives.
// Seule l'horloge est remplacée après la migration, pour se placer après le 1er janvier 2027.
// La fin du lot : quatre fonctions remplacées (dont le geste « retirer » et ce qui a été changé) et un index.
// Puis la vie privée : cinq fonctions remplacées, un chef lit « absent » et jamais le motif.
// Puis les absences posées : une lecture interne ajoutée, quatre lectures remplacées, pour que la paie les compte.
// Puis les demi-journées : la lecture interne recréée avec sa « part », le mois et l'année remplacés.
// Enfin, jamais deux fois la même heure : deux fonctions remplacées, cinq ajoutées, les deux vues du suivi chantier,
// puis un correctif d'une ligne (la migration précédente appelait une fonction qui n'existe pas).
// Une seule porte : deux déclencheurs, trois fonctions ajoutées, deux remplacées et la fusion de fiches complétée.
// Puis, un devis signé dans Staffing l'emporte sur l'ancien devis importé même à 0 h : une lecture interne remplacée.
// Enfin, l'accès de la RH (fiches, absences hors intermittents) et le code demandé à un nouveau téléphone,
// puis un correctif d'une fonction : le prénom saisi ne suffit plus à ouvrir un numéro.
// Puis les renforts : deux tables fermées, leurs fonctions, et cinq fonctions en service complétées passage par passage.
let db: PGlite;
const lire = (f: string) => readFileSync(f, "utf8");
const MIGRATION = lire("drizzle/migrations/0214_heures_demarrage.sql");
// La suite : reconnaissance plus stricte et changement de numéro complet (deux fonctions remplacées).
const CORRECTIF = lire("drizzle/migrations/0215_heures_demarrage_2.sql");
const REMPLACEES = "('heures_int_reconnaitre','heures_telephones_accepter')";
const FIN = lire("drizzle/migrations/0216_heures_demarrage_3.sql");
const FINALES =
  "('heures_manquants','heures_telephones_reconnus','heures_int_appliquer','heures_int_semaine')";
const AUTRES_FIN = `SELECT md5(string_agg(p.oid::regprocedure::text || md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text,''), '' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT IN ${FINALES}`;
const DROITS_FIN = `SELECT string_agg(p.proname || ' ' || coalesce(p.proacl::text,''), ' ; ' ORDER BY p.proname) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN ${FINALES}`;
const MOTIF = lire("drizzle/migrations/0217_heures_demarrage_4.sql");
const DISCRETES =
  "('heures_equipe_jour','heures_equipe_semaine','heures_equipe_prochaine','heures_int_appliquer','heures_telephones_reconnus')";
const AUTRES_MOTIF = `SELECT md5(string_agg(p.oid::regprocedure::text || md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text,''), '' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT IN ${DISCRETES}`;
const DROITS_MOTIF = `SELECT string_agg(p.proname || ' ' || coalesce(p.proacl::text,''), ' ; ' ORDER BY p.proname) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN ${DISCRETES}`;
const POSEES = lire("drizzle/migrations/0218_heures_demarrage_5.sql");
const PAIE =
  "('heures_int_absences','heures_int_attendus','heures_mois_lire','heures_annee_lire','heures_telephones_reconnus')";
const AUTRES_POSEES = `SELECT md5(string_agg(p.oid::regprocedure::text || md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text,''), '' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT IN ${PAIE}`;
// La lecture ajoutée n'existe pas avant : seuls les droits des quatre remplacées se comparent.
const DROITS_POSEES = `SELECT string_agg(p.proname || ' ' || coalesce(p.proacl::text,''), ' ; ' ORDER BY p.proname) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN ${PAIE} AND p.proname <> 'heures_int_absences'`;
const DEMIS = lire("drizzle/migrations/0219_heures_demarrage_6.sql");
const PARTS = "('heures_int_absences','heures_mois_lire','heures_annee_lire')";
const AUTRES_DEMIS = `SELECT md5(string_agg(p.oid::regprocedure::text || md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text,''), '' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT IN ${PARTS}`;
// La lecture interne est recréée : ses droits doivent revenir à l'identique, comme ceux des deux autres.
const DROITS_DEMIS = `SELECT string_agg(p.proname || ' ' || coalesce(p.proacl::text,''), ' ; ' ORDER BY p.proname) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN ${PARTS}`;
const DOUBLES = lire("drizzle/migrations/0220_heures_demarrage_7.sql");
const DOUBLES_CORRECTIF = lire("drizzle/migrations/0221_heures_demarrage_7_correctif.sql");
const VUES_AVANT = lire("src/lib/heures/__tests__/reference-avant-consommation.sql");
const SEPT: Record<string, string> = {
  heures_int_appliquer: "d44e78b923edf280eb518a829ea008b5",
  heures_int_creneaux: "6d16c7db83346b218ce86634ffa6c54b",
  heures_int_envoyer: "29041b668548605c87a7be587ea97e23",
  heures_int_heure: "b448841dec02ab03d68f7a4d4b65cbb0",
  heures_mois_detail: "659ef5bff7f95562f96303a9969ed60e",
  heures_sans_nouvelles: "c7a50c0bce55a03882cec6dbc64c6406",
  heures_totaux_metiers: "592db0e4734138b33db267238b5d4952",
};
const PORTE = lire("drizzle/migrations/0222_heures_demarrage_8.sql");
const HUIT: Record<string, string> = {
  heures_affaire_suivi: "9544def8ec1a9692a991768558895a67",
  heures_int_appliquer: "c6987680fa6ce4f577c8d31949c6c837",
  heures_int_devis_metiers: "64a0b8855582a6d3afe13ab650aa16fb",
  heures_int_envoyer: "00275cf334dffdddecae4a6cbb6a904c",
  heures_int_fusionner: "65ad45e7411c1be6cc53bd2e72f7dc4b",
  heures_porte_unique: "b7038b81eca0b9029ca71fb2cd0f3d1d",
  qualite_fusionner_employes: "d86ab0fe17280635a73d06f2290860f5",
};
const NOMS_HUIT = `(${Object.keys(HUIT)
  .map((n) => `'${n}'`)
  .join(",")})`;
// L'ancienne saisie du connecteur perd un droit sans changer de texte : elle se vérifie à part.
const AUTRES_PORTE = `SELECT md5(string_agg(p.oid::regprocedure::text || md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text,''), '' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT IN ${NOMS_HUIT} AND p.proname <> 'mcp_heures_enregistrer_confirme'`;
const DROITS_PORTE = `SELECT string_agg(p.proname || ' ' || coalesce(p.proacl::text,''), ' ; ' ORDER BY p.proname) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN ('heures_int_appliquer','heures_int_envoyer','qualite_fusionner_employes')`;
const CORPS_HUIT = `SELECT jsonb_object_agg(p.proname, md5(p.prosrc)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN ${NOMS_HUIT}`;
const NEUF = lire("drizzle/migrations/0223_heures_demarrage_9.sql");
const AUTRES_NEUF = `SELECT md5(string_agg(p.oid::regprocedure::text || md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text,''), '' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname <> 'heures_int_devis_metiers'`;
const DROITS_NEUF = `SELECT coalesce(p.proacl::text,'') result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = 'heures_int_devis_metiers'`;
const ONZE = [
  lire("drizzle/migrations/0224_heures_rh_acces.sql"),
  lire("drizzle/migrations/0225_heures_telephones_code.sql"),
];
const NOMS_CORRECTIF = lire("drizzle/migrations/0226_heures_telephones_code_correctif.sql");
const ABSENCE_SOI = lire("drizzle/migrations/0228_heures_absence_soi.sql");
const RENFORTS_PRECIS = lire("drizzle/migrations/0229_heures_renforts_precis.sql");
const PRECIS = { corps: {} as Record<string, string> };
const RENFORTS = lire("drizzle/migrations/0227_heures_renforts.sql");
const RESERVE = lire("drizzle/migrations/0230_absences_reserve.sql");
const RESERVE_CORRECTIF = lire("drizzle/migrations/0231_absences_reserve_correctif.sql");
const RESERVE_RELECTURE = lire("drizzle/migrations/0232_absences_reserve_relecture.sql");
const RESERVE_SUITE = lire("drizzle/migrations/0233_absences_reserve_suite.sql");
const MON_PLANNING = lire("drizzle/migrations/0234_mon_planning.sql");
const PLANNING_NEUVES = ["planning_int_affectations", "planning_int_moi", "planning_int_rattacher", "planning_suivre_fiche", "planning_public_moi", "planning_moi"];
const PLANNING_CORPS: Record<string, string> = {
  planning_int_affectations: "21b5875afc24cfa69995cb64402a75cb",
  heures_int_prevu: "7ad04590e2c14cb1fdceb368527eb4cb",
  planning_int_moi: "ac93626e38530bb03c8596a6511eeca2",
  planning_public_moi: "5abf56270450f07d5c0de26fd7dd81e1",
  planning_moi: "3eabbf83fbb89e9e8e6f138c8e62bcb0",
  planning_int_rattacher: "68ef4f529c8f1dfccd4166c0fa8d3430",
  planning_suivre_fiche: "e0eae38f5c02db2542577a318e782740",
  heures_telephones_accepter: "10fff7b20ae3df45a4f580e895259140",
  heures_equipe_prochaine: "a5e29ed622c9fb5a509d41c80cec4bb3",
  mcp_heures_suivi: "aa508663b4da0b9d20fc02a3dc7e2cea",
};
const NOMS_PLANNING = `(${Object.keys(PLANNING_CORPS).map((n) => `'${n}'`).join(",")})`;
const AUTRES_PLANNING = `SELECT md5(string_agg(p.oid::regprocedure::text || md5(prosrc) || coalesce(proacl::text, ''), ',' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p WHERE pronamespace = 'public'::regnamespace AND proname NOT IN ${NOMS_PLANNING}`;
// Les quatre fonctions déjà là gardent leurs droits.
const DROITS_PLANNING = `SELECT string_agg(proname || ' ' || coalesce(proacl::text, ''), ' ; ' ORDER BY proname) result FROM pg_proc
  WHERE pronamespace = 'public'::regnamespace AND proname IN ('heures_int_prevu','heures_telephones_accepter','heures_equipe_prochaine','mcp_heures_suivi')`;
const monPlanning = { avant: ["", ""], apres: ["", ""], corps: {} as Record<string, string> };
const SUITE_RESERVE = {
  corps: {} as Record<string, string>,
  avant: "", apres: "",
};
const AUTRES_SUITE = `SELECT md5(string_agg(p.oid::regprocedure::text || md5(prosrc) || coalesce(proacl::text, ''), ',' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p WHERE pronamespace = 'public'::regnamespace AND proname NOT IN ('absences_int_code','heures_int_prevu','heures_int_lignes')`;
const CINQ_RENFORTS: Record<string, string> = {
  heures_int_renfort: "88792e9ec0ce4b15ce32529539b15126",
  heures_int_appliquer: "765d072d5cefa2d4d938e56c88ab7c50",
  heures_equipe_jour: "ffc7f37f33d6b8bd385e184f13bcd0cd",
  heures_affaire_suivi: "028582b8d441cbd5cea5e07b15fd148c",
  heures_prestataires_lire: "4e59f2f82763b9ddc2ebfe2d9710e0aa",
};
// Les cinq fonctions en service que la migration complète : toutes les autres ne bougent pas, et aucun droit ne change.
const COMPLETEES =
  "('heures_int_appliquer','heures_equipe_jour','heures_equipe_empreinte','heures_int_fusionner','heures_affaire_suivi')";
const AVANT_RENFORTS = `SELECT jsonb_object_agg(p.oid::regprocedure::text, CASE WHEN p.proname IN ${COMPLETEES} THEN '' ELSE md5(pg_get_functiondef(p.oid)) END || coalesce(p.proacl::text,'')) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.prokind = 'f'`;
const CORPS_RENFORTS = `SELECT jsonb_object_agg(p.proname, md5(p.prosrc)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN (${Object.keys(
    CINQ_RENFORTS,
  )
    .map((n) => `'${n}'`)
    .join(",")})`;
const CORPS_DOUZIEME: Record<string, string> = {
  audit_heures_validation: "9ce1f729b193fca01f97d9d49a4466c8",
  dispos_int_meme_personne: "8494e168d213de67de1bde923de59fca",
  dispos_int_noms: "cfcdec8270b902b5e537c9d1b5b29d14",
  dispos_public_identifier: "7344e7efd44a232b68c0b4b382208c8e",
  heures_int_code: "6a50f4e72b2b9050e49a8aaf4163d62f",
  heures_int_code_requis: "72c8337a6da210b2ca08538ef83c2b0c",
  heures_int_porte: "df87d617b5242757eb85363ed5d1c3d3",
  heures_public_contexte: "30ca32d655c86b1a111e16a9266f7605",
  heures_public_demander: "d60dce79f5db8f1ad854177ef420e510",
  heures_public_moi: "ec45964bebfbe11ed0aed85b33bf0b9b",
  heures_reglages: "14b85f0a5e160a3bb558d963a9064779",
  heures_telephones_accepter: "6e18f4e093f1a01646bb11022c30ee75",
  heures_telephones_decider: "ca50acd43d3461bb24d29c0300a7858a",
  heures_telephones_reconnus: "3f7cee248f91c6045f3c7fa099e198d5",
  heures_telephones_retenir: "8c9a1308cfe46553d025aacd08842496",
  notify_absence_change: "25e7a1be597705aa717957fc4ef3549f",
  rh_absence_planning: "d8141aa30e7fe622127145810681fbbe",
  rh_absences_personnes: "321f8ecadf9d1008e28dfbcca37fcc60",
  rh_int_absence: "39b326cf5936f8830c62245616f484fc",
  rh_int_compte: "5ce886b2a2117457dcc16686e720e3bf",
};
const NOMS_DOUZIEME = `(${Object.keys(CORPS_DOUZIEME)
  .map((n) => `'${n}'`)
  .join(",")})`;
const AUTRES_DOUZIEME = `SELECT md5(string_agg(p.oid::regprocedure::text || md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text,''), '' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT IN ${NOMS_DOUZIEME}`;
// Les droits des fonctions déjà là : ceux d'une fonction ajoutée se vérifient un par un.
const DROITS_DOUZIEME = `SELECT jsonb_object_agg(p.proname, coalesce(p.proacl::text,'')) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN ${NOMS_DOUZIEME}`;
const CORPS_ONZE = `SELECT jsonb_object_agg(p.proname, md5(p.prosrc)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN ${NOMS_DOUZIEME}`;
// Tout sauf la règle des noms : ce que le correctif ne doit pas toucher, et ses droits.
const AUTRES_NOMS = `SELECT md5(string_agg(p.oid::regprocedure::text || md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text,''), '' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname <> 'dispos_int_meme_personne'`;
const REGLE_NOMS = `SELECT md5(prosrc) || ' ' || coalesce(proacl::text,'') result FROM pg_proc WHERE proname = 'dispos_int_meme_personne'`;
const NOMS_SEPT = `(${Object.keys(SEPT)
  .map((n) => `'${n}'`)
  .join(",")})`;
const AUTRES_DOUBLES = `SELECT md5(string_agg(p.oid::regprocedure::text || md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text,''), '' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT IN ${NOMS_SEPT}`;
const DROITS_DOUBLES = `SELECT string_agg(p.proname || ' ' || coalesce(p.proacl::text,''), ' ; ' ORDER BY p.proname) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN ('heures_int_appliquer','heures_int_envoyer')`;
const CORPS = `SELECT jsonb_object_agg(p.proname, md5(p.prosrc)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN ${NOMS_SEPT}`;
const COLONNES_VUES = `SELECT string_agg(c.relname || '.' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod) || ' ' || c.reloptions::text || ' ' || coalesce(c.relacl::text,''), ' ; ' ORDER BY c.relname, a.attnum) result
  FROM pg_class c JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 WHERE c.relname IN ('v_devis_consommation','v_affaire_consommation')`;
const AUTRES = `SELECT md5(string_agg(p.oid::regprocedure::text || md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text,''), '' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT IN ${REMPLACEES}`;
const DROITS = `SELECT string_agg(p.proname || ' ' || coalesce(p.proacl::text,''), ' ; ' ORDER BY p.proname) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN ${REMPLACEES}`;

const PUBLIQUES = [
  "heures_demarrage",
  "heures_manquants",
  "heures_moi_contexte",
  "heures_public_contexte",
  "heures_regimes_definir",
  "heures_regimes_lire",
  "heures_telephones_accepter",
  "heures_telephones_reconnus",
  "mcp_heures_suivi",
];
const INTERNES = [
  "heures_int_attendus",
  "heures_int_contexte",
  "heures_int_debut",
  "heures_int_fini",
  "heures_int_mots",
  "heures_int_portable",
  "heures_int_reconnaitre",
];
const NEUVES = [...PUBLIQUES, ...INTERNES];
const LISTE = NEUVES.map((n) => `'${n}'`).join(",");
const EXISTANT = `SELECT md5(string_agg(md5(pg_get_functiondef(p.oid)) || coalesce(p.proacl::text,''), '' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.proname NOT IN (${LISTE})`;

const u = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ADMIN = u(1),
  RH = u(2),
  C_PEINT = u(3),
  C_BOIS = u(4);
const SIGNE = u(100);
const E = {
  admin: u(201),
  rh: u(202),
  cPeint: u(203),
  cBois: u(204),
  nina: u(207),
  ines: u(208),
  yann: u(209),
};
const ANCIEN = u(300),
  NOUVEAU = u(301),
  SUR = u(302);
const jetonDe = (c: string) => c.repeat(64);
const hash = (j: string) => createHash("sha256").update(j).digest("hex");

const NOMS_RESERVE = `('absences_reserver','absences_int_lire','absences_int_code','heures_int_absences','heures_int_prevu','notify_absence_change','get_inbox_items')`;
const CORPS_RESERVE = `SELECT jsonb_object_agg(proname, md5(prosrc)) result FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname IN ${NOMS_RESERVE}`;
const AUTRES_RESERVE = `SELECT md5(string_agg(p.oid::regprocedure::text || md5(prosrc) || coalesce(proacl::text, ''), ',' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p WHERE pronamespace = 'public'::regnamespace AND proname NOT IN ${NOMS_RESERVE} AND proname <> 'absences_int_mot'`;
const AUTRES_RELECTURE = `SELECT md5(string_agg(p.oid::regprocedure::text || md5(prosrc) || coalesce(proacl::text, ''), ',' ORDER BY p.oid::regprocedure::text)) result
  FROM pg_proc p WHERE pronamespace = 'public'::regnamespace AND proname NOT IN ('absences_int_code','employes_garder_compte')`;
/** L'adresse portée par le jeton de connexion, pour les essais qui en ont besoin. */
const ADRESSES: Record<string, string> = {};
const reserve = {
  avantRelecture: "",
  apresRelecture: "",
  relu: {} as Record<string, string>,
  autres: ["", ""],
  corps: {} as Record<string, string>,
  corrige: {} as Record<string, string>,
};
async function value<T>(sql: string, args: unknown[] = []): Promise<T> {
  const { rows } = await db.query<{ result: T }>(sql, args);
  const row = rows[0];
  if (!row) throw new Error("Résultat absent");
  return row.result;
}
/** Appel par un compte ; sans compte : le rôle anonyme du téléphone. */
async function appel<T = any>(qui: string, sql: string, args: unknown[] = [], client?: string) {
  const claims = {
    role: qui ? "authenticated" : "anon",
    ...(client ? { client_id: client } : {}),
    ...(ADRESSES[qui] ? { email: ADRESSES[qui] } : {}),
  };
  await db.exec(
    `SELECT set_config('request.jwt.claim.sub','${qui}',false); SELECT set_config('request.jwt.claims','${JSON.stringify(claims)}',false); SAVEPOINT s; SET ROLE ${qui ? "authenticated" : "anon"}`,
  );
  try {
    const r = await value<T>(sql, args);
    await db.exec("RESET ROLE; RELEASE SAVEPOINT s");
    return { ok: true as const, r };
  } catch (e) {
    await db.exec("ROLLBACK TO SAVEPOINT s; RELEASE SAVEPOINT s; RESET ROLE");
    return { ok: false as const, message: String((e as Error).message) };
  }
}
async function ok<T = any>(qui: string, sql: string, args: unknown[] = []): Promise<T> {
  const r = await appel<T>(qui, sql, args);
  if (!r.ok) throw new Error(r.message);
  return r.r;
}
const refus = async (qui: string, sql: string, args: unknown[] = [], client?: string) => {
  const r = await appel(qui, sql, args, client);
  return r.ok ? null : r.message;
};
const heureDeParis = (iso: string) =>
  db.exec(`SELECT set_config('banc.maintenant','${iso}+01',false)`);

type Manquant = {
  employe_id: string;
  jours: string[];
  chef: string | null;
  matricule: string | null;
};
const manquants = async (qui: string) =>
  ok<{ total: boolean; personnes: Manquant[] }>(
    qui,
    "SELECT heures_manquants('2026-12-28','2027-01-12') result",
  );
const joursDe = async (qui: string, employe: string) =>
  (await manquants(qui)).personnes.find((p) => p.employe_id === employe)?.jours ?? null;

const telephone = (id: string, numero: string, jeton: string, employe: string | null) =>
  db.query(
    "INSERT INTO dispos_intervenants(id,prenom,nom,telephone,employe_id,jeton_hash) VALUES ($1,'Nina','Peintre',$2,$3,$4)",
    [id, numero, employe, hash(jeton)],
  );
const accepter = (qui: string, intervenant: string, employe: string, client?: string) =>
  appel(
    qui,
    "SELECT heures_telephones_accepter($1::jsonb) result",
    [JSON.stringify([{ intervenant_id: intervenant, employe_id: employe }])],
    client,
  );
const accesDe = async (jeton: string) =>
  (await ok<{ acces: string }>("", "SELECT heures_public_contexte($1) result", [jeton])).acces;
const journal = () =>
  db.query<{ par: string; employe_id: string; detail: Record<string, unknown> }>(
    "SELECT par, employe_id, detail FROM heures_journal WHERE action='telephone_relie'",
  );

const porte = {
  avant: ["", ""],
  apres: ["", ""],
  corps: {} as Record<string, string>,
  fusionAvant: "",
};
const neuf = { avant: ["", ""], apres: ["", ""], corps: "" };
const douze = {
  autres: ["", ""],
  noms: ["", "", "", ""],
  droits: [{}, {}] as Record<string, string>[],
  corps: {} as Record<string, string>,
};
let md5Avant = "";
let md5Apres = "";
const correctif = { avant: ["", ""], apres: ["", ""] };
const renforts = {
  autres: [{}, {}] as Record<string, string>[],
  corps: {} as Record<string, string>,
};
const fin = { avant: ["", ""], apres: ["", ""] };
const motif = { avant: ["", ""], apres: ["", ""] };
const posees = { avant: ["", ""], apres: ["", ""] };
const demis = { avant: ["", ""], apres: ["", ""] };
const doubles = {
  avant: ["", "", ""],
  apres: ["", "", ""],
  corps: {} as Record<string, string>,
  corrige: {} as Record<string, string>,
};
beforeAll(async () => {
  db = new PGlite({ extensions: { unaccent, pg_trgm } });
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-charge-affaires.sql"));
  for (const r of ["atelier_chef", "atelier_metier", "ecran_atelier"])
    await db.exec(`ALTER TYPE public.app_role ADD VALUE '${r}'`);
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-charge-affaires-reel.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-avant-charge-affaires.sql"));
  await db.exec(`ALTER FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) OWNER TO mcp_business_rls;
    GRANT USAGE ON SCHEMA public, auth, extensions TO anon, authenticated, service_role; GRANT CREATE ON SCHEMA public TO mcp_business_rls;
    GRANT ALL ON ALL TABLES IN SCHEMA public TO authenticated; REVOKE ALL ON public.mcp_write_dispatch_context FROM authenticated;
    REVOKE ALL ON FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION public.mcp_dispatch_write(text,jsonb,uuid,uuid) TO service_role;
    REVOKE ALL ON FUNCTION public.mcp_assert_write(text) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.mcp_assert_write(text) TO authenticated, service_role;
    CREATE TRIGGER trg_clients_normalize BEFORE INSERT OR UPDATE OF nom ON public.clients FOR EACH ROW EXECUTE FUNCTION tg_clients_normalize();`);
  await db.exec(lire("drizzle/migrations/0191_mcp_charge_affaires.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-charge-affaires-2.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-avant-charge-affaires-2.sql"));
  await db.exec(
    "REVOKE ALL ON FUNCTION public.merge_clients(uuid,uuid) FROM PUBLIC, anon; GRANT EXECUTE ON FUNCTION public.merge_clients(uuid,uuid) TO authenticated, service_role",
  );
  await db.exec(lire("drizzle/migrations/0193_charge_affaires_suite_additif.sql"));
  await db.exec(lire("drizzle/migrations/0194_charge_affaires_suite_b.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-chef-projet.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-avant-chef-projet.sql"));
  await db.exec(
    "REVOKE ALL ON FUNCTION public.mcp_fabrication_ouvert(text) FROM PUBLIC, anon, authenticated; GRANT EXECUTE ON FUNCTION public.mcp_fabrication_ouvert(text) TO service_role",
  );
  await db.exec(lire("drizzle/migrations/0195_chef_projet_additif.sql"));
  await db.exec(lire("drizzle/migrations/0196_chef_projet_b.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/banc-heures.sql"));
  await db.exec(lire("src/lib/mcp/__tests__/sql/reference-avant-heures.sql"));
  await db.exec(`REVOKE ALL ON FUNCTION public.notify_heures_change(), public.create_notification(uuid,public.notification_type,text,text,text,jsonb) FROM PUBLIC, anon, authenticated;
    GRANT EXECUTE ON FUNCTION public.create_notification(uuid,public.notification_type,text,text,text,jsonb) TO service_role`);
  for (const f of [
    // La première saisie par le connecteur, dont la migration 0222 retire le droit d'appel.
    "drizzle/migrations/0197_heures_additif.sql",
    "src/lib/heures/__tests__/banc-heures-equipe.sql",
    "drizzle/migrations/0201_heures_equipe_additif.sql",
    "docs/propositions/heures-equipe-b-a-approuver.sql",
    "src/lib/__tests__/banc-rh.sql",
    "drizzle/migrations/0203_rh_contrats_paie.sql",
    "drizzle/migrations/0204_rh_correction_heures_fichiers.sql",
    "src/lib/__tests__/banc-mon-atelier.sql",
    "drizzle/migrations/0205_mon_atelier.sql",
    "drizzle/migrations/0207_mon_atelier_phrase.sql",
    "drizzle/migrations/0208_role_comptable.sql",
    "src/lib/__tests__/banc-compta.sql",
    "drizzle/migrations/0209_comptabilite.sql",
    "drizzle/migrations/0210_comptabilite_lectures.sql",
    "drizzle/migrations/0211_comptabilite_piece_liee.sql",
  ])
    await db.exec(lire(f));

  // Ce que la base a et que le banc n'avait pas : colonnes, contraintes et normalisation des fiches Dispos.
  await db.exec(`ALTER TABLE public.employes ADD COLUMN IF NOT EXISTS sous_type_contrat text;
    ALTER TABLE public.dispos_intervenants ADD COLUMN IF NOT EXISTS a_valider boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS cree_le timestamptz NOT NULL DEFAULT now(),
      ADD CONSTRAINT dispos_intervenants_telephone_check CHECK (telephone ~ '^0[67][0-9]{8}$'), ADD CONSTRAINT dispos_intervenants_telephone_key UNIQUE (telephone),
      ADD CONSTRAINT dispos_intervenants_jeton_hash_key UNIQUE (jeton_hash);
    CREATE UNIQUE INDEX dispos_intervenants_employe_unique ON public.dispos_intervenants (employe_id) WHERE employe_id IS NOT NULL;
    ALTER TABLE public.dispos_jours ADD UNIQUE (intervenant_id, jour);
    ALTER TABLE public.dispos_notes ADD PRIMARY KEY (intervenant_id, semaine);`);

  md5Avant = await value<string>(EXISTANT);
  await db.exec(MIGRATION);
  md5Apres = await value<string>(EXISTANT);
  correctif.avant = [await value<string>(AUTRES), await value<string>(DROITS)];
  await db.exec(CORRECTIF);
  correctif.apres = [await value<string>(AUTRES), await value<string>(DROITS)];
  fin.avant = [await value<string>(AUTRES_FIN), await value<string>(DROITS_FIN)];
  await db.exec(FIN);
  fin.apres = [await value<string>(AUTRES_FIN), await value<string>(DROITS_FIN)];
  motif.avant = [await value<string>(AUTRES_MOTIF), await value<string>(DROITS_MOTIF)];
  await db.exec(MOTIF);
  motif.apres = [await value<string>(AUTRES_MOTIF), await value<string>(DROITS_MOTIF)];
  posees.avant = [await value<string>(AUTRES_POSEES), await value<string>(DROITS_POSEES)];
  await db.exec(POSEES);
  posees.apres = [await value<string>(AUTRES_POSEES), await value<string>(DROITS_POSEES)];
  demis.avant = [await value<string>(AUTRES_DEMIS), await value<string>(DROITS_DEMIS)];
  await db.exec(DEMIS);
  demis.apres = [await value<string>(AUTRES_DEMIS), await value<string>(DROITS_DEMIS)];

  // Ce que les deux vues lisent et que le banc n'avait pas, puis les vues d'avant (et une copie pour comparer).
  await db.exec(`CREATE TABLE IF NOT EXISTS public.devis_postes(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), devis_id uuid NOT NULL REFERENCES public.devis(id), metier_id integer NOT NULL, heures_prevues numeric NOT NULL DEFAULT 0);
    ALTER TABLE public.metiers ADD COLUMN IF NOT EXISTS couleur text, ADD COLUMN IF NOT EXISTS ordre integer;
    ALTER TABLE public.assignations ADD COLUMN IF NOT EXISTS devis_id uuid;
    GRANT SELECT ON public.devis_postes TO authenticated`);
  await db.exec(VUES_AVANT);
  await db.exec(
    VUES_AVANT.replaceAll("v_devis_consommation", "v_devis_avant").replaceAll(
      "v_affaire_consommation",
      "v_affaire_avant",
    ),
  );
  const releve = async () => [
    await value<string>(AUTRES_DOUBLES),
    await value<string>(DROITS_DOUBLES),
    await value<string>(COLONNES_VUES),
  ];
  doubles.avant = await releve();
  await db.exec(DOUBLES);
  doubles.corps = await value<Record<string, string>>(CORPS);
  await db.exec(DOUBLES_CORRECTIF);
  doubles.corrige = await value<Record<string, string>>(CORPS);
  doubles.apres = await releve();

  await db.exec(lire("src/lib/heures/__tests__/reference-avant-fusion.sql"));
  porte.fusionAvant = await value<string>(
    "SELECT md5(prosrc) result FROM pg_proc WHERE proname='qualite_fusionner_employes'",
  );
  porte.avant = [await value<string>(AUTRES_PORTE), await value<string>(DROITS_PORTE)];
  await db.exec(PORTE);
  porte.apres = [await value<string>(AUTRES_PORTE), await value<string>(DROITS_PORTE)];
  porte.corps = await value<Record<string, string>>(CORPS_HUIT);
  neuf.avant = [await value<string>(AUTRES_NEUF), await value<string>(DROITS_NEUF)];
  await db.exec(NEUF);
  neuf.apres = [await value<string>(AUTRES_NEUF), await value<string>(DROITS_NEUF)];
  neuf.corps = await value<string>(
    "SELECT md5(prosrc) result FROM pg_proc WHERE proname='heures_int_devis_metiers'",
  );

  await db.exec(lire("src/lib/heures/__tests__/reference-avant-rh.sql"));
  douze.autres[0] = await value<string>(AUTRES_DOUZIEME);
  douze.droits[0] = await value<Record<string, string>>(DROITS_DOUZIEME);
  for (const m of ONZE) await db.exec(m);
  douze.autres[1] = await value<string>(AUTRES_DOUZIEME);
  douze.droits[1] = await value<Record<string, string>>(DROITS_DOUZIEME);
  douze.corps = await value<Record<string, string>>(CORPS_ONZE);
  const releveNoms = async () => [
    await value<string>(AUTRES_NOMS),
    await value<string>(REGLE_NOMS),
  ];
  const [autres = "", regle = ""] = await releveNoms();
  await db.exec(NOMS_CORRECTIF);
  const [autresApres = "", regleApres = ""] = await releveNoms();
  douze.noms = [autres, autresApres, regle, regleApres];

  renforts.autres[0] = await value<Record<string, string>>(AVANT_RENFORTS);
  await db.exec(RENFORTS);
  renforts.autres[1] = await value<Record<string, string>>(AVANT_RENFORTS);
  renforts.corps = await value<Record<string, string>>(CORPS_RENFORTS);

  await db.exec(ABSENCE_SOI);
  await db.exec(RENFORTS_PRECIS);
  PRECIS.corps = await value<Record<string,string>>(`SELECT jsonb_object_agg(proname, md5(prosrc)) result FROM pg_proc WHERE proname IN ('rh_int_absence_valide','heures_int_renfort','heures_int_renforts','heures_controle_enregistrer')`);

  await db.exec(lire("src/lib/heures/__tests__/reference-avant-reserve.sql"));
  reserve.autres[0] = await value<string>(AUTRES_RESERVE);
  await db.exec(RESERVE);
  reserve.autres[1] = await value<string>(AUTRES_RESERVE);
  reserve.corps = await value<Record<string, string>>(CORPS_RESERVE);
  await db.exec(RESERVE_CORRECTIF);
  reserve.corrige = await value<Record<string, string>>(CORPS_RESERVE);
  reserve.avantRelecture = await value<string>(AUTRES_RELECTURE);
  await db.exec(RESERVE_RELECTURE);
  reserve.relu = await value<Record<string, string>>(CORPS_RESERVE);
  reserve.apresRelecture = await value<string>(AUTRES_RELECTURE);
  SUITE_RESERVE.avant = await value<string>(AUTRES_SUITE);
  await db.exec(RESERVE_SUITE);
  SUITE_RESERVE.apres = await value<string>(AUTRES_SUITE);
  SUITE_RESERVE.corps = await value<Record<string, string>>(`SELECT jsonb_object_agg(proname, md5(prosrc)) result FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ('absences_int_code','heures_int_prevu','heures_int_lignes')`);

  // Les vraies lectures des plannings, puis « Mon planning » exécuté tel quel.
  await db.exec(lire("src/lib/heures/__tests__/reference-avant-mon-planning.sql"));
  const releveMonPlanning = async () => [
    await value<string>(AUTRES_PLANNING.replace("NOT IN (", `NOT IN (${PLANNING_NEUVES.map((n) => `'${n}',`).join("")}`)),
    await value<string>(DROITS_PLANNING),
  ];
  monPlanning.avant = await releveMonPlanning();
  await db.exec(MON_PLANNING);
  monPlanning.apres = await releveMonPlanning();
  monPlanning.corps = await value<Record<string, string>>(
    `SELECT jsonb_object_agg(proname, md5(prosrc)) result FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN ${NOMS_PLANNING}`,
  );

  // L'horloge du banc : les vraies définitions, « now() » remplacé. La règle des 19 h reste celle de la migration.
  await db.exec(`CREATE FUNCTION public.banc_maintenant() RETURNS timestamptz LANGUAGE sql STABLE AS
    $$ SELECT coalesce(nullif(current_setting('banc.maintenant', true), '')::timestamptz, now()) $$`);
  for (const f of ["heures_int_fini()", "heures_int_aujourdhui()"]) {
    const def = await value<string>(
      `SELECT pg_get_functiondef('public.${f}'::regprocedure) result`,
    );
    expect(def).toContain("now()");
    await db.exec(def.replaceAll("now()", "public.banc_maintenant()"));
  }

  const comptes = [ADMIN, RH, C_PEINT, C_BOIS];
  await db.exec(`INSERT INTO metiers(id,libelle,code,ordre) VALUES (1,'Construction','construction',1),(3,'Peinture','peinture',3) ON CONFLICT DO NOTHING;
    INSERT INTO user_roles(user_id,role) VALUES ('${ADMIN}','admin'),('${RH}','rh'),('${C_PEINT}','employe'),('${C_BOIS}','employe');
    INSERT INTO profiles(id,full_name) SELECT x::uuid,'Compte fictif' FROM unnest(ARRAY['${comptes.join("','")}']) x;
    INSERT INTO affaires(id,numero,nom,phase,statut) VALUES ('${SIGNE}','7014','Plateau fictif','signe','en_cours');
    INSERT INTO employes(id,profile_id,prenom,nom,metier_principal_id,type_contrat,mobile,matricule_silae) VALUES
      ('${E.admin}','${ADMIN}','Ada','Admin',NULL,'CDI',NULL,NULL),('${E.rh}','${RH}','Rose','Hache',NULL,'CDI',NULL,NULL),
      ('${E.cPeint}','${C_PEINT}','Oscar','Couleur',3,'CDI',NULL,'M-CHEF'),('${E.cBois}','${C_BOIS}','Basile','Copeau',1,'CDI',NULL,NULL),
      ('${E.nina}',NULL,'Nina','Peintre',3,'CDI','06 11 11 11 11','M-NINA'),('${E.ines}',NULL,'Inès','Inventée',3,'Interim',NULL,NULL),
      ('${E.yann}',NULL,'Yann','Fictif',3,'Interim','+33 6 33 33 33 33',NULL);
    DELETE FROM heures_chefs;
    INSERT INTO heures_chefs(perimetre,metier_id,employe_id) VALUES ('atelier',3,'${E.cPeint}'),('atelier',1,'${E.cBois}')`);
}, 180_000);
beforeEach(async () => {
  await db.exec("BEGIN");
  await heureDeParis("2027-01-12 20:00:00");
});
afterEach(async () => {
  await db.exec("ROLLBACK");
  await db.exec("RESET ROLE");
});
afterAll(async () => {
  await db.close();
});

describe("Mise en place", () => {
  it("aucune fonction existante ne change", () => {
    expect(md5Apres).toBe(md5Avant);
  });
  it("le correctif ne change aucune autre fonction, ni les droits des deux qu'il remplace", () => {
    expect(correctif.apres).toEqual(correctif.avant);
  });
  it("la fin du lot ne change aucune autre fonction, ni les droits des quatre qu'elle remplace", () => {
    expect(fin.apres).toEqual(fin.avant);
  });
  it("la vie privée ne change aucune autre fonction, ni les droits des cinq qu'elle remplace", () => {
    expect(motif.apres).toEqual(motif.avant);
  });
  it("les absences posées ne changent aucune autre fonction ; la lecture ajoutée ne s'appelle pas", async () => {
    expect(posees.apres).toEqual(posees.avant);
    expect(
      await value<boolean>(
        "SELECT has_function_privilege('anon', 'public.heures_int_absences(date,date,uuid)', 'EXECUTE') OR has_function_privilege('authenticated', 'public.heures_int_absences(date,date,uuid)', 'EXECUTE') result",
      ),
    ).toBe(false);
  });
  it("les demi-journées ne changent aucune autre fonction, ni les droits des trois touchées", () => {
    expect(demis.apres).toEqual(demis.avant);
  });
  it("seize fonctions neuves ; sans compte, une seule ; les internes ne s'appellent pas", async () => {
    const { rows } = await db.query<{ nom: string; anon: boolean; connecte: boolean }>(
      `SELECT p.proname AS nom, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') AS connecte
       FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN (${LISTE})`,
    );
    expect(rows).toHaveLength(16);
    const noms = (f: (r: (typeof rows)[number]) => boolean) =>
      rows
        .filter(f)
        .map((r) => r.nom)
        .sort();
    expect(noms((r) => r.anon)).toEqual(["heures_public_contexte"]);
    expect(noms((r) => r.connecte)).toEqual(PUBLIQUES);
  });
});

describe("Qui n'a rien envoyé", () => {
  const ATTENDUS = [
    "2027-01-04",
    "2027-01-05",
    "2027-01-07",
    "2027-01-08",
    "2027-01-11",
    "2027-01-12",
  ];
  beforeEach(async () => {
    await db.query(
      "INSERT INTO absences(employe_id,date_debut,date_fin,valide) VALUES ($1,'2027-01-06','2027-01-06',true)",
      [E.nina],
    );
  });
  it("un permanent sans saisie ni planning : vu par la RH et son chef de métier, pas par un autre chef", async () => {
    // Ni le 1er janvier (férié), ni les week-ends, ni le 6 (absence validée), ni avant le 1er janvier 2027.
    expect(await joursDe(RH, E.nina)).toEqual(ATTENDUS);
    expect(await joursDe(C_PEINT, E.nina)).toEqual(ATTENDUS);
    expect(await joursDe(C_BOIS, E.nina)).toBeNull();
    const rh = (await manquants(RH)).personnes.find((p) => p.employe_id === E.nina);
    expect(rh).toMatchObject({ chef: "Oscar Couleur", matricule: "M-NINA" });
    const chef = (await manquants(C_PEINT)).personnes.find((p) => p.employe_id === E.nina);
    expect(chef?.matricule).toBeNull();
  });
  it("la journée en cours ne manque qu'à partir de 19 h", async () => {
    await heureDeParis("2027-01-12 18:59:00");
    expect(await joursDe(RH, E.nina)).toEqual(ATTENDUS.slice(0, -1));
    await heureDeParis("2027-01-12 19:00:00");
    expect(await joursDe(RH, E.nina)).toEqual(ATTENDUS);
  });
  it("un intermittent n'est attendu qu'au planning ; une saisie retire le jour", async () => {
    expect(await joursDe(RH, E.ines)).toBeNull();
    // Au planning, on est attendu même un samedi.
    await db.query(
      "INSERT INTO assignations(affaire_id,employe_id,date,demi_journee) VALUES ($1,$2,'2027-01-09','JOURNEE')",
      [SIGNE, E.ines],
    );
    expect(await joursDe(RH, E.ines)).toEqual(["2027-01-09"]);
    await db.query(
      "INSERT INTO heures_saisies(employe_id,affaire_id,date,heures_reelles,statut) VALUES ($1,$2,'2027-01-09',7,'soumis')",
      [E.ines, SIGNE],
    );
    expect(await joursDe(RH, E.ines)).toBeNull();
  });
});

describe("Relier un téléphone", () => {
  it("un chef est refusé quand le portable n'est pas celui de la fiche ; la RH peut ; le journal est écrit", async () => {
    await telephone(NOUVEAU, "0622222222", jetonDe("b"), null);
    const vus = await ok<any[]>(RH, "SELECT heures_telephones_reconnus() result");
    expect(vus[0].propositions[0]).toMatchObject({
      employe_id: E.nina,
      sur: false,
      pourquoi: "même nom, autre portable sur la fiche",
    });
    const non = await accepter(C_PEINT, NOUVEAU, E.nina);
    expect(non.ok ? null : non.message).toMatch(/Nina Peintre : à relier par la RH/);
    expect((await journal()).rows).toHaveLength(0);
    const connecteur = await accepter(RH, NOUVEAU, E.nina, "claude");
    expect(connecteur.ok ? null : connecteur.message).toMatch(/aperçu puis confirmation/);
    expect((await accepter(RH, NOUVEAU, E.nina)).ok).toBe(true);
    expect((await journal()).rows).toEqual([
      { par: RH, employe_id: E.nina, detail: { intervenant: NOUVEAU, numero_change: false } },
    ]);
    expect(await accesDe(jetonDe("b"))).toBe("ouvert");
  });
  it("un chef accepte une fiche sûre : même nom et même portable", async () => {
    await telephone(SUR, "0611111111", jetonDe("c"), null);
    expect((await accepter(C_PEINT, SUR, E.nina)).ok).toBe(true);
    expect(await accesDe(jetonDe("c"))).toBe("ouvert");
  });
  it("changement de numéro : l'ancienne fiche Dispos prend le nouveau numéro, rien n'est effacé", async () => {
    await telephone(ANCIEN, "0611111111", jetonDe("a"), E.nina);
    await telephone(NOUVEAU, "0622222222", jetonDe("b"), null);
    await db.query(
      "INSERT INTO heures_telephones(intervenant_id,jeton_hash,statut) VALUES ($1,$2,'confirme')",
      [ANCIEN, hash(jetonDe("a"))],
    );
    await db.query(
      "INSERT INTO dispos_jours(intervenant_id,jour,journee) VALUES ($1,'2027-01-20',true),($2,'2027-01-21',true),($2,'2027-01-20',false)",
      [ANCIEN, NOUVEAU],
    );
    await db.query(
      "INSERT INTO dispos_notes(intervenant_id,semaine,note) VALUES ($1,'2027-01-18','Fictif')",
      [NOUVEAU],
    );
    expect((await accepter(C_PEINT, NOUVEAU, E.nina)).ok).toBe(false);
    expect((await accepter(RH, NOUVEAU, E.nina)).ok).toBe(true);
    const fiches = await db.query(
      "SELECT id, telephone, jeton_hash, employe_id, actif FROM dispos_intervenants ORDER BY id",
    );
    expect(fiches.rows).toEqual([
      {
        id: ANCIEN,
        telephone: "0622222222",
        jeton_hash: hash(jetonDe("b")),
        employe_id: E.nina,
        actif: true,
      },
      { id: NOUVEAU, telephone: "0611111111", jeton_hash: null, employe_id: null, actif: false },
    ]);
    // Les réponses du nouveau numéro suivent ; le jour déjà répondu sur l'ancienne fiche reste tel quel.
    const jours = await db.query(
      "SELECT intervenant_id AS qui, jour::text AS jour, journee FROM dispos_jours ORDER BY intervenant_id, jour",
    );
    expect(jours.rows).toEqual([
      { qui: ANCIEN, jour: "2027-01-20", journee: true },
      { qui: ANCIEN, jour: "2027-01-21", journee: true },
      { qui: NOUVEAU, jour: "2027-01-20", journee: false },
    ]);
    expect(await value<string>("SELECT intervenant_id::text result FROM dispos_notes")).toBe(
      ANCIEN,
    );
    expect((await journal()).rows[0]?.detail).toEqual({
      intervenant: NOUVEAU,
      numero_change: true,
    });
    expect(await accesDe(jetonDe("b"))).toBe("ouvert");
    expect(await accesDe(jetonDe("a"))).toBe("session");
  });
});

describe("Reconnaissance stricte", () => {
  const inscrire = (id: string, prenom: string, nom: string, numero: string, jeton: string) =>
    db.query(
      "INSERT INTO dispos_intervenants(id,prenom,nom,telephone,jeton_hash) VALUES ($1,$2,$3,$4,$5)",
      [id, prenom, nom, numero, hash(jeton)],
    );
  const propositions = async (id: string) =>
    (await ok<any[]>(RH, "SELECT heures_telephones_reconnus() result")).find(
      (x) => x.intervenant_id === id,
    ).propositions;

  it("« Lou Peintre » avec le numéro de « Nina Peintre » : proposée, jamais sûre, refusée à un chef", async () => {
    await inscrire(NOUVEAU, "Lou", "Peintre", "0611111111", jetonDe("b"));
    expect(await propositions(NOUVEAU)).toEqual([
      expect.objectContaining({
        employe_id: E.nina,
        sur: false,
        pourquoi: "même portable, mais pas le même prénom ou pas le même nom",
      }),
    ]);
    const non = await accepter(C_PEINT, NOUVEAU, E.nina);
    expect(non.ok ? null : non.message).toMatch(/Nina Peintre : à relier par la RH/);
    expect((await journal()).rows).toHaveLength(0);
  });
  it("deux fiches possibles : aucune n'est sûre", async () => {
    await db.query(
      "INSERT INTO employes(id,prenom,nom,metier_principal_id,type_contrat,mobile) VALUES ($1,'Nina','Peintre',3,'CDI','06 11 11 11 11')",
      [u(210)],
    );
    await inscrire(NOUVEAU, "Nina", "Peintre", "0611111111", jetonDe("b"));
    expect((await propositions(NOUVEAU)).map((p: { sur: boolean }) => p.sur)).toEqual([
      false,
      false,
    ]);
    expect((await accepter(C_PEINT, NOUVEAU, E.nina)).ok).toBe(false);
  });
  it("une fiche Dispos fermée mais encore reliée ne bloque pas le lot : la RH la rouvre, pas un chef", async () => {
    await telephone(ANCIEN, "0699999999", jetonDe("a"), E.nina);
    await db.query(
      "UPDATE dispos_intervenants SET actif = false, jeton_hash = NULL WHERE id = $1",
      [ANCIEN],
    );
    await inscrire(NOUVEAU, "Nina", "Peintre", "0611111111", jetonDe("b"));
    await inscrire(SUR, "Yann", "Fictif", "0633333333", jetonDe("c"));
    const non = await accepter(C_PEINT, NOUVEAU, E.nina);
    expect(non.ok ? null : non.message).toMatch(/Nina Peintre : à relier par la RH/);
    const lot = await appel(RH, "SELECT heures_telephones_accepter($1::jsonb) result", [
      JSON.stringify([
        { intervenant_id: NOUVEAU, employe_id: E.nina },
        { intervenant_id: SUR, employe_id: E.yann },
      ]),
    ]);
    expect(lot).toEqual({ ok: true, r: { acceptes: 2 } });
    const rouverte = await db.query(
      "SELECT telephone, employe_id, actif FROM dispos_intervenants WHERE id = $1",
      [ANCIEN],
    );
    expect(rouverte.rows).toEqual([{ telephone: "0611111111", employe_id: E.nina, actif: true }]);
    expect(await accesDe(jetonDe("b"))).toBe("ouvert");
  });
});

describe("Régimes et démarrage", () => {
  const definir = "SELECT heures_regimes_definir($1::jsonb) result";
  const liste = () => [JSON.stringify([{ employe_id: E.ines, regime: "intermittent" }])];
  it("refusés à un chef", async () => {
    for (const [sql, args] of [
      [definir, liste()],
      ["SELECT heures_regimes_lire() result", []],
      ["SELECT heures_demarrage() result", []],
    ] as const)
      expect(await refus(C_PEINT, sql, [...args])).toMatch(/administrateurs et à la RH/);
    expect(await value<number>("SELECT count(*)::int result FROM heures_regimes")).toBe(0);
  });
  it("la RH range en une fois et lit ce qui reste", async () => {
    expect(await ok(RH, definir, liste())).toEqual({ ranges: 1 });
    expect(await ok(RH, "SELECT heures_demarrage() result")).toMatchObject({
      debut: "2027-01-01",
      regimes_intermittents: 1,
    });
  });
});

describe("Lecture par le connecteur", () => {
  const suivi = "SELECT mcp_heures_suivi($1,'2027-01-06') result";
  it("oublis de la semaine sans numéro ni matricule ; démarrage réservé ; rien d'autre", async () => {
    await telephone(ANCIEN, "0611111111", jetonDe("a"), E.nina);
    const r = await ok<any>(RH, suivi, ["oublis"]);
    expect(r).toMatchObject({ du: "2027-01-04", au: "2027-01-10", total: true });
    expect(r.personnes.map((p: Manquant) => p.employe_id)).toContain(E.nina);
    expect(JSON.stringify(r)).not.toMatch(/telephone|matricule|M-NINA|0[67]\d{8}/);
    expect(await ok<any>(RH, suivi, ["mes_oublis"])).toHaveProperty("manques");
    expect(await refus(C_PEINT, suivi, ["demarrage"])).toMatch(/administrateurs et à la RH/);
    expect(await refus(RH, suivi, ["mois"])).toMatch(/Vue inconnue/);
  });
});

describe("La RH se voit, le chef non", () => {
  it("la RH qui a une fiche figure dans ses manquants, signalée « moi » ; un chef jamais lui-même", async () => {
    const rh = (await manquants(RH)).personnes;
    expect(rh.find((p) => p.employe_id === E.rh)).toMatchObject({ moi: true });
    expect(rh.find((p) => p.employe_id === E.cPeint)).toMatchObject({ moi: false });
    const chef = (await manquants(C_PEINT)).personnes;
    expect(chef.map((p) => p.employe_id)).toContain(E.nina);
    expect(chef.map((p) => p.employe_id)).not.toContain(E.cPeint);
  });
});

type Proposition = { employe_id: string; sur: boolean; pourquoi: string };
const reconnu = async (qui: string, intervenant: string) =>
  (
    await ok<{ intervenant_id: string; propositions: Proposition[] }[]>(
      qui,
      "SELECT heures_telephones_reconnus() result",
    )
  ).find((x) => x.intervenant_id === intervenant)?.propositions;

describe("Reconnus : le téléphone du chef, et un numéro déjà accepté", () => {
  it("le téléphone du chef lui est proposé sans être « sûr » ; il l'est pour la RH", async () => {
    await db.query("UPDATE employes SET mobile='06 44 44 44 44' WHERE id=$1", [E.cPeint]);
    await db.query(
      "INSERT INTO dispos_intervenants(id,prenom,nom,telephone,jeton_hash) VALUES ($1,'Oscar','Couleur','0644444444',$2)",
      [SUR, hash(jetonDe("c"))],
    );
    expect(await reconnu(C_PEINT, SUR)).toEqual([
      expect.objectContaining({
        employe_id: E.cPeint,
        sur: false,
        pourquoi: "votre propre téléphone : un autre l'accepte",
      }),
    ]);
    expect(await reconnu(RH, SUR)).toEqual([
      expect.objectContaining({ employe_id: E.cPeint, sur: true }),
    ]);
  });
  it("un numéro déjà accepté puis redemandé est « sûr » pour un chef comme pour la RH", async () => {
    // Autre portable sur la fiche : la première fois, seule la RH peut accepter.
    await telephone(NOUVEAU, "0622222222", jetonDe("b"), null);
    expect((await reconnu(RH, NOUVEAU))?.[0]).toMatchObject({ sur: false });
    expect((await accepter(RH, NOUVEAU, E.nina)).ok).toBe(true);
    // La même fiche Dispos se réinscrit (navigateur vidé) : nouveau jeton, de nouveau à accepter.
    await db.query("UPDATE dispos_intervenants SET jeton_hash=$2 WHERE id=$1", [
      NOUVEAU,
      hash(jetonDe("d")),
    ]);
    for (const qui of [C_PEINT, RH])
      expect(await reconnu(qui, NOUVEAU)).toEqual([
        expect.objectContaining({
          employe_id: E.nina,
          sur: true,
          pourquoi: expect.stringMatching(/^même numéro, déjà accepté le \d\d\/\d\d$/),
        }),
      ]);
    expect((await accepter(C_PEINT, NOUVEAU, E.nina)).ok).toBe(true);
    expect(await accesDe(jetonDe("d"))).toBe("ouvert");
  });
});

describe("Retirer une ligne notée par erreur", () => {
  const JOUR = "2027-01-11";
  const enregistrer = (qui: string, geste: Record<string, unknown>) =>
    appel<any>(qui, "SELECT heures_equipe_enregistrer($1::jsonb) result", [
      JSON.stringify([geste]),
    ]);
  const message = async (qui: string, geste: Record<string, unknown>) => {
    const r = await enregistrer(qui, geste);
    return r.ok ? null : r.message;
  };
  const arreter = (qui: string) =>
    appel(qui, "SELECT heures_mois_arreter('2027-01-01', true) result");
  const ligne = { affaire_id: SIGNE, debut: "08:00", fin: "17:00", pause: 60 };
  const envoyer = () =>
    ok<any>("", "SELECT heures_public_envoyer($1,$2,$3::jsonb,true,null) result", [
      jetonDe("c"),
      JOUR,
      JSON.stringify([ligne]),
    ]);
  const idDe = (employe: string) =>
    value<string>(
      "SELECT id::text result FROM heures_saisies WHERE employe_id=$1 AND date=$2 AND retire_le IS NULL",
      [employe, JOUR],
    );
  const jourDeNina = async () =>
    (
      await ok<any>("", "SELECT heures_public_moi($1,$2) result", [jetonDe("c"), JOUR])
    ).semaine.jours.find((j: { jour: string }) => j.jour === JOUR);
  const repas = () =>
    value<boolean>(
      "SELECT repas_non_fourni result FROM heures_journees WHERE employe_id=$1 AND jour=$2",
      [E.nina, JOUR],
    );
  let id = "";
  beforeEach(async () => {
    await telephone(SUR, "0611111111", jetonDe("c"), null);
    expect((await accepter(C_PEINT, SUR, E.nina)).ok).toBe(true);
    await envoyer();
    id = await idDe(E.nina);
  });

  it("refusé sans raison, et à un autre chef", async () => {
    expect(await message(C_PEINT, { type: "retirer", id })).toMatch(
      /dire pourquoi ces heures sont retirées/,
    );
    expect(await message(C_BOIS, { type: "retirer", id, motif: "Erreur" })).toMatch(
      /cette journée est validée par Oscar Couleur/,
    );
    expect(
      await value<number>(
        "SELECT count(*)::int result FROM heures_saisies WHERE retire_le IS NOT NULL",
      ),
    ).toBe(0);
  });
  it("refusé sur ses propres heures", async () => {
    await ok(C_PEINT, "SELECT heures_moi_envoyer($1,$2::jsonb) result", [
      JOUR,
      JSON.stringify([ligne]),
    ]);
    expect(
      await message(C_PEINT, { type: "retirer", id: await idDe(E.cPeint), motif: "Erreur" }),
    ).toMatch(/cette journée est validée par/);
  });
  it("refusé quand le mois est arrêté", async () => {
    expect((await enregistrer(C_PEINT, { type: "valider", id })).ok).toBe(true);
    expect((await arreter(RH)).ok).toBe(true);
    expect(await message(RH, { type: "retirer", id, motif: "Erreur" })).toMatch(
      /Le mois de 01\/2027 est arrêté/,
    );
  });
  it("la ligne reste en base, le repas tombe, le mois s'arrête ensuite", async () => {
    expect(await repas()).toBe(true);
    const avant = await arreter(RH);
    expect(avant.ok ? null : avant.message).toMatch(/Il reste 1 ligne/);
    const r = await enregistrer(C_PEINT, { type: "retirer", id, motif: "Mauvais chantier" });
    expect(r.ok ? r.r : r.message).toMatchObject({ retirees: 1 });
    const { rows } = await db.query(
      "SELECT retire_le IS NOT NULL AS retiree, statut::text AS statut, heures_reelles::int AS heures FROM heures_saisies WHERE id=$1",
      [id],
    );
    expect(rows).toEqual([{ retiree: true, statut: "brouillon", heures: 0 }]);
    expect(await repas()).toBe(false);
    expect((await arreter(RH)).ok).toBe(true);
  });
  it("le repas reste s'il y a encore des heures ce jour-là", async () => {
    await ok(C_PEINT, "SELECT heures_equipe_enregistrer($1::jsonb) result", [
      JSON.stringify([
        {
          type: "saisir",
          employe_id: E.nina,
          jour: JOUR,
          code: "atelier",
          debut: "18:00",
          fin: "20:00",
          pause: 0,
        },
      ]),
    ]);
    expect((await enregistrer(C_PEINT, { type: "retirer", id, motif: "Doublon" })).ok).toBe(true);
    expect(await repas()).toBe(true);
  });
  it("la personne lit la raison, puis « suivi » se vide quand elle renvoie sa journée", async () => {
    // Les gestes d'un essai partagent la même heure : on recule le premier envoi avant le retrait.
    await db.exec("UPDATE heures_journees SET envoye_le = envoye_le - interval '1 hour'");
    expect((await jourDeNina()).suivi).toEqual([]);
    expect(
      (await enregistrer(C_PEINT, { type: "retirer", id, motif: "Mauvais chantier" })).ok,
    ).toBe(true);
    expect((await jourDeNina()).suivi).toEqual([
      {
        geste: "retirer",
        ou: "7014",
        effet: "8 h, retiré",
        motif: "Mauvais chantier",
        par: "Oscar Couleur",
      },
    ]);
    await envoyer();
    expect((await jourDeNina()).suivi).toEqual([]);
  });
});

type Lu = {
  lignes: { employe_id: string; jour?: string; code: string | null }[];
  personnes: {
    employe_id: string;
    lignes: { jour: string; code: string | null }[];
    jours: { jour: string; absence: string | null }[];
  }[];
};
type Retour = { phrases: string[] };
const gestes = (qui: string, geste: Record<string, unknown>) =>
  ok<Retour>(qui, "SELECT heures_equipe_enregistrer($1::jsonb) result", [JSON.stringify([geste])]);

describe("Le motif d'une absence reste à la RH et aux administrateurs", () => {
  const JOUR = "2027-01-11";
  // Les trois lectures de l'équipe : la journée, la semaine, la semaine à préparer.
  const lus = async (qui: string) => {
    const jour = await ok<Lu>(qui, "SELECT heures_equipe_jour($1) result", [JOUR]);
    const semaine = await ok<Lu>(qui, "SELECT heures_equipe_semaine($1) result", [JOUR]);
    const prochaine = await ok<Lu>(qui, "SELECT heures_equipe_prochaine($1) result", [JOUR]);
    return [
      jour.lignes.find((l) => l.employe_id === E.nina)?.code,
      semaine.personnes.find((p) => p.employe_id === E.nina)?.lignes.find((l) => l.jour === JOUR)
        ?.code,
      prochaine.personnes.find((p) => p.employe_id === E.nina)?.jours.find((j) => j.jour === JOUR)
        ?.absence,
    ];
  };
  beforeEach(async () => {
    await db.exec(
      "INSERT INTO role_capabilities(role,capability,granted) VALUES ('employe','dispos.view',true)",
    );
    await db.query(
      "INSERT INTO absences(employe_id,date_debut,date_fin,valide,type) VALUES ($1,$2,$2,true,'arret_maladie')",
      [E.nina, JOUR],
    );
  });
  it("pour un arrêt maladie : le chef lit « absent » dans les trois lectures, la RH le motif", async () => {
    expect(await lus(C_PEINT)).toEqual(["absent", "absent", "absent"]);
    expect(await lus(RH)).toEqual(["maladie", "maladie", "maladie"]);
  });
  it("la phrase du retrait dit « absence » au chef, et la donnée enregistrée ne change pas", async () => {
    const saisir = { type: "saisir", employe_id: E.nina, jour: JOUR, code: "maladie" };
    await gestes(C_PEINT, saisir);
    const id = await value<string>(
      "SELECT id::text result FROM heures_hors_chantier WHERE employe_id=$1 AND jour=$2",
      [E.nina, JOUR],
    );
    // La ligne notée remplace le prévu dans la journée ; « Préparer » garde toujours l’absence.
    expect(await lus(C_PEINT)).toEqual(["absent", "absent", "absent"]);
    const retrait = { type: "retirer", id, motif: "Erreur" };
    const chef = await gestes(C_PEINT, retrait);
    expect(chef.phrases).toEqual(["Nina Peintre, 11/01, absence : retiré"]);
    expect(
      await value<string>("SELECT code result FROM heures_hors_chantier WHERE id=$1", [id]),
    ).toBe("maladie");
    await gestes(RH, saisir);
    const nouvelle = await value<string>(
      "SELECT id::text result FROM heures_hors_chantier WHERE employe_id=$1 AND jour=$2 AND retire_le IS NULL",
      [E.nina, JOUR],
    );
    const rh = await gestes(RH, { ...retrait, id: nouvelle });
    expect(rh.phrases).toEqual(["Nina Peintre, 11/01, arrêt maladie : retiré"]);
  });
});

describe("Retirer une ligne saisie par un administrateur", () => {
  const notifications = () =>
    value<number>("SELECT count(*)::int result FROM notifications WHERE user_id=$1", [C_BOIS]);
  it("ne crée aucune notification pour la personne, qui a un compte", async () => {
    await gestes(ADMIN, {
      type: "saisir",
      employe_id: E.cBois,
      jour: "2027-01-11",
      affaire_id: SIGNE,
      debut: "08:00",
      fin: "17:00",
      pause: 60,
    });
    const avant = await notifications();
    // La saisie, elle, a bien prévenu : le chemin des notifications est actif sur le banc.
    expect(avant).toBe(1);
    const id = await value<string>(
      "SELECT id::text result FROM heures_saisies WHERE employe_id=$1",
      [E.cBois],
    );
    await gestes(ADMIN, { type: "retirer", id, motif: "Mauvaise personne" });
    expect(await notifications()).toBe(avant);
  });
});

describe("Un numéro confirmé depuis « Tous les téléphones »", () => {
  it("puis réinscrit est « sûr » : déjà accepté", async () => {
    // Fiche déjà reliée mais autre portable : sans confirmation passée, rien n'est sûr.
    await telephone(NOUVEAU, "0622222222", jetonDe("b"), E.nina);
    expect((await reconnu(RH, NOUVEAU))?.[0]).toMatchObject({ sur: false });
    await ok(RH, "SELECT heures_telephones_decider($1::uuid[], true) result", [[NOUVEAU]]);
    await db.query("UPDATE dispos_intervenants SET jeton_hash=$2 WHERE id=$1", [
      NOUVEAU,
      hash(jetonDe("d")),
    ]);
    for (const qui of [C_PEINT, RH])
      expect(await reconnu(qui, NOUVEAU)).toEqual([
        expect.objectContaining({
          employe_id: E.nina,
          sur: true,
          pourquoi: expect.stringMatching(/^même numéro, déjà accepté le \d\d\/\d\d$/),
        }),
      ]);
  });
});

describe("Les absences posées dans « Absences » comptent pour la paie", () => {
  // Le 8 janvier 2027 est un vendredi, le 12 un mardi.
  const JOUR = "2027-01-11";
  const poser = (du: string, au: string, type = "conges", demi: string | null = null, ok = true) =>
    db.query(
      "INSERT INTO absences(employe_id,date_debut,date_fin,type,demi_journee,valide) VALUES ($1,$2,$3,$4,$5,$6)",
      [E.nina, du, au, type, demi, ok],
    );
  const noter = (jour: string, heures: number) =>
    db.query(
      "INSERT INTO heures_saisies(employe_id,affaire_id,date,heures_reelles,statut) VALUES ($1,$2,$3,$4,'valide')",
      [E.nina, SIGNE, jour, heures],
    );
  const mois = async () => {
    const m = await ok<MoisHeures>(RH, "SELECT heures_mois_lire('2027-01-01') result");
    const p = m.personnes.find((x) => x.employe_id === E.nina);
    const bilan = p ? bilanMois(p, m.du, m.au) : null;
    return {
      lignes: (p?.lignes ?? []).map((l) => [l.jour, l.code, "posee" in l]),
      parts: (p?.lignes ?? []).filter((l) => l.posee).map((l) => [l.code, l.part]),
      conges: bilan?.conges ?? 0,
      maladie: bilan?.maladie ?? 0,
      jours: bilan?.jours ?? 0,
    };
  };
  const annee = async () => {
    const a = await ok<{
      personnes: {
        employe_id: string;
        absences: { jour: string; code: string; part: number }[];
      }[];
    }>(RH, "SELECT heures_annee_lire(2027) result");
    return a.personnes.find((p) => p.employe_id === E.nina)?.absences ?? [];
  };
  beforeEach(async () => {
    await db.query("INSERT INTO heures_regimes(employe_id,regime) VALUES ($1,'annualise')", [
      E.nina,
    ]);
  });

  it("un congé du vendredi au mardi fait 3 jours dans le mois, sans le week-end", async () => {
    await poser("2027-01-08", "2027-01-12");
    expect(await mois()).toMatchObject({
      conges: 3,
      lignes: [
        ["2027-01-08", "conge", true],
        ["2027-01-11", "conge", true],
        ["2027-01-12", "conge", true],
      ],
    });
  });
  it("un arrêt posé compte en jours de maladie dans le mois et dans l'année", async () => {
    await poser("2027-01-11", "2027-01-12", "arret_maladie");
    expect(await mois()).toMatchObject({ maladie: 2, conges: 0 });
    expect(await annee()).toEqual([
      { jour: "2027-01-11", code: "maladie", part: 1 },
      { jour: "2027-01-12", code: "maladie", part: 1 },
    ]);
  });
  it("posé et noté : compté une seule fois", async () => {
    await poser(JOUR, JOUR, "arret_maladie");
    await gestes(RH, { type: "saisir", employe_id: E.nina, jour: JOUR, code: "maladie" });
    expect(await mois()).toMatchObject({ maladie: 1, lignes: [[JOUR, "maladie", false]] });
    expect(await annee()).toEqual([{ jour: JOUR, code: "maladie", part: 1 }]);
  });
  it("des heures notées ce jour-là : le congé ne compte plus", async () => {
    await poser(JOUR, JOUR);
    await noter(JOUR, 7);
    expect(await mois()).toMatchObject({ conges: 0, jours: 1, lignes: [[JOUR, null, false]] });
    expect(await annee()).toEqual([]);
  });
  it("une demi-journée posée et des heures : les deux comptent", async () => {
    await poser(JOUR, JOUR, "conges", "AM");
    await noter(JOUR, 4);
    expect(await mois()).toMatchObject({ conges: 0.5, jours: 1 });
  });
  it.each(["atelier", "bureau", "ecole"])(
    "une demi-journée posée et l'autre moitié notée « %s » : 0,5",
    async (code) => {
      await poser(JOUR, JOUR, "conges", "AM");
      const saisir = { type: "saisir", employe_id: E.nina, jour: JOUR, code };
      await gestes(RH, { ...saisir, debut: "13:00", fin: "17:00", pause: 0 });
      expect(await mois()).toMatchObject({ conges: 0.5, jours: 1, parts: [["conge", 0.5]] });
      expect(await annee()).toEqual([{ jour: JOUR, code: "conge", part: 0.5 }]);
    },
  );
  it("une demi-journée d'arrêt sans heures : 0,5 dans le mois et dans l'année", async () => {
    await poser(JOUR, JOUR, "arret_maladie", "PM");
    expect(await mois()).toMatchObject({ maladie: 0.5, parts: [["maladie", 0.5]] });
    expect(await annee()).toEqual([{ jour: JOUR, code: "maladie", part: 0.5 }]);
  });
  it("matin en congé et après-midi en arrêt : 0,5 et 0,5 ; deux moitiés de congé : 1 jour", async () => {
    await poser(JOUR, JOUR, "conges", "AM");
    await poser(JOUR, JOUR, "arret_maladie", "PM");
    await poser("2027-01-12", "2027-01-12", "conges", "AM");
    await poser("2027-01-12", "2027-01-12", "conges", "PM");
    expect(await mois()).toMatchObject({ conges: 1.5, maladie: 0.5 });
    expect((await annee()).map((a) => `${a.jour} ${a.code} ${a.part}`).sort()).toEqual([
      "2027-01-11 conge 0.5",
      "2027-01-11 maladie 0.5",
      "2027-01-12 conge 0.5",
      "2027-01-12 conge 0.5",
    ]);
  });
  it("journée entière et demi-journées posées en double : la journée seule", async () => {
    await poser(JOUR, JOUR);
    await poser(JOUR, JOUR, "arret_maladie", "AM");
    await poser(JOUR, JOUR, "conges", "PM");
    expect(await mois()).toMatchObject({ conges: 1, maladie: 0, parts: [["conge", 1]] });
    expect(await annee()).toEqual([{ jour: JOUR, code: "conge", part: 1 }]);
  });
  it("une formation posée laisse le jour attendu, sans rien compter", async () => {
    await poser(JOUR, JOUR, "formation");
    expect(await joursDe(RH, E.nina)).toContain(JOUR);
    expect((await mois()).lignes).toEqual([]);
  });
  it("une absence non validée ne compte pour rien", async () => {
    await poser(JOUR, JOUR, "conges", null, false);
    expect((await mois()).lignes).toEqual([]);
    expect(await annee()).toEqual([]);
    expect(await joursDe(RH, E.nina)).toContain(JOUR);
  });
});

describe("Un téléphone refusé depuis", () => {
  it("accepté, refusé, puis réinscrit : plus « sûr »", async () => {
    await telephone(NOUVEAU, "0622222222", jetonDe("b"), null);
    expect((await accepter(RH, NOUVEAU, E.nina)).ok).toBe(true);
    await ok(RH, "SELECT heures_telephones_decider($1::uuid[], false) result", [[NOUVEAU]]);
    await db.query("UPDATE dispos_intervenants SET jeton_hash=$2 WHERE id=$1", [
      NOUVEAU,
      hash(jetonDe("d")),
    ]);
    for (const qui of [C_PEINT, RH])
      expect(await reconnu(qui, NOUVEAU)).toEqual([
        expect.objectContaining({ employe_id: E.nina, sur: false }),
      ]);
  });
});

describe("La même heure ne compte jamais deux fois", () => {
  const JOUR = "2027-01-11";
  const LENDEMAIN = "2027-01-12";
  const AUTRE = u(101);
  type Ligne = Record<string, unknown>;
  const sur = (affaire: string, debut: string, fin: string, pause = 0): Ligne => ({
    affaire_id: affaire,
    lieu: "atelier",
    debut,
    fin,
    pause,
  });
  const hors = (code: string, debut?: string, fin?: string): Ligne => ({
    code,
    ...(debut ? { debut, fin, pause: 0 } : {}),
  });
  // La personne envoie sa journée (Oscar, qui a un compte) ; le chef note celle de Nina.
  const ENVOI = "SELECT heures_moi_envoyer($1,$2::jsonb) result";
  const envoyer = (jour: string, ...lignes: Ligne[]) =>
    ok(C_PEINT, ENVOI, [jour, JSON.stringify(lignes)]);
  const envoiRefuse = (jour: string, ...lignes: Ligne[]) =>
    refus(C_PEINT, ENVOI, [jour, JSON.stringify(lignes)]);
  const FEUILLE = "SELECT heures_equipe_enregistrer($1::jsonb) result";
  const feuille = (...actions: Ligne[]) => ok(RH, FEUILLE, [JSON.stringify(actions)]);
  const feuilleRefusee = (...actions: Ligne[]) => refus(RH, FEUILLE, [JSON.stringify(actions)]);
  const saisir = (employe: string, ligne: Ligne, jour = JOUR) => ({
    type: "saisir",
    employe_id: employe,
    jour,
    ...ligne,
  });
  const lignes = async (employe: string) =>
    (
      await db.query<{ l: string }>(
        `SELECT concat_ws(' ', to_char(l.jour, 'DD'), coalesce(a.numero, l.code), to_char(l.debut, 'HH24:MI'), to_char(l.fin, 'HH24:MI'), l.statut) AS l
         FROM heures_int_toutes l LEFT JOIN affaires a ON a.id = l.affaire_id WHERE l.employe_id = $1 ORDER BY l.jour, l.debut, 1`,
        [employe],
      )
    ).rows.map((r) => r.l);
  const idDe = (employe: string, debut: string) =>
    value<string>(
      "SELECT id result FROM heures_int_toutes WHERE employe_id = $1 AND to_char(debut, 'HH24:MI') = $2",
      [employe, debut],
    );
  const traces = () => value<number>("SELECT count(*)::int result FROM heures_journal");
  beforeEach(async () => {
    await db.query(
      "INSERT INTO affaires(id,numero,nom,phase,statut) VALUES ($1,'7015','Décor fictif','signe','en_cours')",
      [AUTRE],
    );
  });

  it("les deux migrations : corps attendus, aucune autre fonction, droits et colonnes des vues inchangés", () => {
    expect(doubles.corps).toEqual(SEPT);
    const { heures_int_appliquer: avant, ...autres } = doubles.corps;
    const { heures_int_appliquer: apres, ...memes } = doubles.corrige;
    expect(apres).not.toBe(avant);
    expect(memes).toEqual(autres);
    expect(doubles.apres).toEqual(doubles.avant);
  });
  it("les internes ne s'appellent pas ; les trois lectures, avec un compte seulement", async () => {
    const { rows } = await db.query<{ nom: string; anon: boolean; connecte: boolean }>(
      `SELECT p.proname AS nom, has_function_privilege('anon', p.oid, 'EXECUTE') AS anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') AS connecte
       FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname IN ${NOMS_SEPT} ORDER BY 1`,
    );
    expect(rows.filter((r) => r.anon)).toEqual([]);
    expect(rows.filter((r) => r.connecte).map((r) => r.nom)).toEqual([
      "heures_mois_detail",
      "heures_sans_nouvelles",
      "heures_totaux_metiers",
    ]);
  });
  // Un seul accès à la base ici : la simultanéité vraie se joue avec plusieurs connexions.
  it("dix envois identiques : une seule ligne", async () => {
    for (let i = 0; i < 10; i++) await envoyer(JOUR, sur(SIGNE, "08:00", "12:00"));
    expect(await lignes(E.cPeint)).toEqual(["11 7014 08:00 12:00 soumis"]);
  });
  it("une correction qui empiète est refusée, nomme les deux lignes, et rien n'est écrit", async () => {
    await feuille(
      saisir(E.nina, sur(SIGNE, "08:00", "12:00")),
      saisir(E.nina, hors("atelier", "13:00", "17:00")),
    );
    const avant = [await lignes(E.nina), await traces()];
    expect(
      await feuilleRefusee({
        type: "corriger",
        id: await idDe(E.nina, "08:00"),
        debut: "08:00",
        fin: "14:00",
        pause: 0,
        motif: "Fini plus tard",
      }),
    ).toBe(
      "Nina Peintre le 11/01 : deux lignes se chevauchent, 7014 (8 h à 14 h) et atelier ou dépôt (13 h à 17 h)",
    );
    expect([await lignes(E.nina), await traces()]).toEqual(avant);
  });
  it.each(["raccourcir puis saisir", "saisir puis raccourcir"])(
    "première ligne raccourcie et deuxième saisie dans la même feuille (%s) : accepté",
    async (ordre) => {
      await feuille(saisir(E.nina, sur(SIGNE, "08:00", "17:00", 60)));
      const gestesDeLaFeuille = [
        {
          type: "corriger",
          id: await idDe(E.nina, "08:00"),
          debut: "08:00",
          fin: "12:00",
          pause: 0,
          motif: "Parti à midi à l'atelier",
        },
        saisir(E.nina, hors("atelier", "13:00", "17:00")),
      ];
      await feuille(
        ...(ordre.startsWith("saisir") ? gestesDeLaFeuille.reverse() : gestesDeLaFeuille),
      );
      expect(await lignes(E.nina)).toEqual([
        "11 7014 08:00 12:00 valide",
        "11 atelier 13:00 17:00 valide",
      ]);
    },
  );
  it("une ligne validée, puis un autre chantier à la même heure : refusé des deux côtés", async () => {
    await envoyer(JOUR, sur(SIGNE, "08:00", "12:00"));
    await feuille({ type: "valider", id: await idDe(E.cPeint, "08:00") });
    expect(await envoiRefuse(JOUR, sur(AUTRE, "10:00", "14:00"))).toBe(
      "Ces horaires chevauchent une ligne déjà validée : 7014 (8 h à 12 h). Changez-les, ou voyez avec votre chef",
    );
    expect(await feuilleRefusee(saisir(E.cPeint, sur(AUTRE, "10:00", "14:00")))).toContain(
      "deux lignes se chevauchent, 7014 (8 h à 12 h) et 7015 (10 h à 14 h)",
    );
    expect(await lignes(E.cPeint)).toEqual(["11 7014 08:00 12:00 valide"]);
    await envoyer(JOUR, sur(AUTRE, "12:00", "16:00"));
    expect(await lignes(E.cPeint)).toHaveLength(2);
  });
  it("une nuit de 20 h à 6 h ne se renote pas le lendemain, dans aucun ordre", async () => {
    await envoyer(JOUR, sur(SIGNE, "20:00", "06:00"));
    expect(await envoiRefuse(LENDEMAIN, sur(SIGNE, "00:00", "06:00"))).toContain(
      "Ces heures sont déjà notées : 7014 (le 11/01, 20 h à 6 h)",
    );
    await feuille(saisir(E.nina, sur(SIGNE, "00:00", "06:00"), LENDEMAIN));
    expect(await feuilleRefusee(saisir(E.nina, sur(SIGNE, "20:00", "06:00")))).toContain(
      "deux lignes se chevauchent",
    );
    expect(await lignes(E.nina)).toHaveLength(1);
  });
  it("minuit pile des deux côtés : accepté", async () => {
    await envoyer(JOUR, sur(SIGNE, "20:00", "00:00"));
    await envoyer(LENDEMAIN, sur(SIGNE, "00:00", "06:00"));
    expect(await lignes(E.cPeint)).toEqual([
      "11 7014 20:00 00:00 soumis",
      "12 7014 00:00 06:00 soumis",
    ]);
  });
  it("deux absences le même jour : refusé, envoyées ou notées par le chef", async () => {
    expect(await envoiRefuse(JOUR, hors("conge"), hors("maladie"))).toBe(
      "Une seule absence par journée",
    );
    await envoyer(JOUR, hors("conge"));
    await feuille({ type: "valider", id: await value("SELECT id result FROM heures_int_toutes") });
    expect(await envoiRefuse(JOUR, hors("maladie"))).toBe("Une seule absence par journée");
    expect(await feuilleRefusee(saisir(E.cPeint, hors("maladie")))).toBe(
      "Oscar Couleur le 11/01 : une absence est déjà notée ce jour-là",
    );
    await feuille(saisir(E.nina, sur(SIGNE, "08:00", "12:00")));
    expect(await feuilleRefusee(saisir(E.nina, hors("non_travaille")))).toBe(
      "Nina Peintre le 11/01 : des heures sont déjà notées ce jour-là",
    );
  });
  it("des heures notées par le chef remplacent « pas travaillé » : retiré, jamais supprimé", async () => {
    await envoyer(JOUR, hors("non_travaille"));
    await feuille(saisir(E.cPeint, sur(SIGNE, "08:00", "12:00")));
    expect(await lignes(E.cPeint)).toEqual(["11 7014 08:00 12:00 valide"]);
    expect(
      await value<number>(
        "SELECT count(*)::int result FROM heures_hors_chantier WHERE code='non_travaille' AND retire_le IS NOT NULL",
      ),
    ).toBe(1);
  });

  describe("Le suivi du chantier", () => {
    const [D1, D2, A1, A2] = [u(401), u(402), u(403), u(404)];
    type Suivi = {
      devis_id: string;
      heures_reelles_validees: number;
      heures_reelles_soumises: number;
    };
    const vue = (qui: string, nom: string, tri = "devis_id, metier_id") =>
      ok<Suivi[]>(
        qui,
        `SELECT coalesce(jsonb_agg(to_jsonb(v) ORDER BY ${tri}), '[]') result FROM ${nom} v WHERE affaire_id = '${SIGNE}'`,
      );
    const validees = async (qui: string) =>
      (await vue(qui, "v_devis_consommation")).map((l) => [l.devis_id, l.heures_reelles_validees]);
    const total = async (qui: string) =>
      (
        await ok<{ total_heures_reelles_validees: number }[]>(
          qui,
          `SELECT jsonb_agg(to_jsonb(v)) result FROM v_affaire_consommation v WHERE affaire_id = '${SIGNE}'`,
        )
      )[0]?.total_heures_reelles_validees;
    const noter = (heures: number, statut: string, affectation: string | null) =>
      db.query(
        "INSERT INTO heures_saisies(employe_id,affaire_id,date,heures_reelles,statut,assignation_id,metier_id) VALUES ($1,$2,$3,$4,$5,$6,3)",
        [E.nina, SIGNE, JOUR, heures, statut, affectation],
      );
    beforeEach(async () => {
      for (const [id, numero, cree] of [
        [D1, "F-1", "2026-01-01"],
        [D2, "F-2", "2026-02-01"],
      ]) {
        await db.query("INSERT INTO devis(id,affaire_id,numero,created_at) VALUES ($1,$2,$3,$4)", [
          id,
          SIGNE,
          numero,
          cree,
        ]);
        await db.query(
          "INSERT INTO devis_postes(devis_id,metier_id,heures_prevues) VALUES ($1,3,40)",
          [id],
        );
      }
      await db.query(
        "INSERT INTO assignations(id,affaire_id,employe_id,date,demi_journee,metier_id,heures,devis_id) VALUES ($1,$3,$4,$5,'AM',3,4,$6), ($2,$3,$4,$5,'PM',3,4,NULL)",
        [A1, A2, SIGNE, E.nina, JOUR, D2],
      );
      await noter(5, "valide", A1);
      await noter(3, "soumis", A2);
      // Sur le banc, personne ne lit les chantiers : la vue par chantier a besoin de leur ligne, comme dans la base.
      await db.exec(
        "CREATE POLICY banc_lire ON public.affaires FOR SELECT TO authenticated USING (true)",
      );
    });

    it("avec une affectation : identique à avant, pour toutes les colonnes", async () => {
      const devis = await vue(ADMIN, "v_devis_consommation");
      expect(
        devis.map((l) => [l.devis_id, l.heures_reelles_validees, l.heures_reelles_soumises]),
      ).toEqual([
        [D1, 0, 3],
        [D2, 5, 0],
      ]);
      expect(devis).toEqual(await vue(ADMIN, "v_devis_avant"));
      const chantier = await vue(ADMIN, "v_affaire_consommation", "affaire_id");
      expect(chantier).toHaveLength(1);
      expect(chantier).toEqual(await vue(ADMIN, "v_affaire_avant", "affaire_id"));
    });
    it("sans affectation : comptée sur le premier devis du métier (avant : sur aucun)", async () => {
      await noter(7, "valide", null);
      expect(await validees(ADMIN)).toEqual([
        [D1, 7],
        [D2, 5],
      ]);
      expect(await total(ADMIN)).toBe(12);
      expect((await vue(ADMIN, "v_devis_avant")).map((l) => l.heures_reelles_validees)).toEqual([
        0, 5,
      ]);
    });
    it("0 pour un compte sans droit ; le chef de projet du chantier lit les totaux", async () => {
      await noter(7, "valide", null);
      expect(await validees(C_BOIS)).toEqual([
        [D1, 0],
        [D2, 0],
      ]);
      expect(await total(C_BOIS)).toBe(0);
      await db.query("UPDATE affaires SET chef_projet_id=$1 WHERE id=$2", [C_BOIS, SIGNE]);
      expect(await total(C_BOIS)).toBe(12);
    });
  });

  it("pas prévus et rien reçu : son chef et la RH lisent son nom, pas un autre chef", async () => {
    await db.query(
      "INSERT INTO heures_saisies(employe_id,affaire_id,date,heures_reelles,statut) VALUES ($1,$2,'2027-01-05',7,'valide')",
      [E.ines, SIGNE],
    );
    const noms = async (qui: string) =>
      (
        await ok<{ personnes: { employe_id: string }[] }>(
          qui,
          "SELECT heures_sans_nouvelles('2027-01-11','2027-01-12') result",
        )
      ).personnes.map((p) => p.employe_id);
    expect(await noms(RH)).toContain(E.ines);
    expect(await noms(C_PEINT)).toContain(E.ines);
    expect(await noms(C_BOIS)).not.toContain(E.ines);
    await feuille(saisir(E.ines, sur(SIGNE, "08:00", "12:00")));
    expect(await noms(RH)).not.toContain(E.ines);
  });
  it("le détail du mois : une ligne par jour et par chantier, RH et administrateurs seulement", async () => {
    await feuille(
      saisir(E.nina, sur(SIGNE, "08:00", "12:00")),
      saisir(E.nina, sur(AUTRE, "13:00", "17:00")),
    );
    const DETAIL = "SELECT heures_mois_detail('2027-01-01') result";
    const detail = await ok<{ employe_id: string; affaire: string; heures: number }[]>(RH, DETAIL);
    expect(detail.filter((l) => l.employe_id === E.nina).map((l) => [l.affaire, l.heures])).toEqual(
      [
        ["7014", 4],
        ["7015", 4],
      ],
    );
    expect(await refus(C_PEINT, DETAIL)).toBe("Réservé aux administrateurs et à la RH");
  });
});

describe("Une seule porte pour les heures de 2027", () => {
  const JOUR = "2027-01-11";
  const AVANT = "2026-12-15";
  const [SAMI, CA, BE, TIERS] = [u(5), u(6), u(7), u(8)];
  const ECRIRE =
    "Les heures se notent dans « Mes heures » et se valident dans « Heures de l'équipe »";
  const EFFACER =
    "Une heure notée ne s'efface pas : « Retirer », dans « Heures de l'équipe », la sort des totaux et garde la trace";
  const ligne = (debut: string, fin: string, affaire: string | null = SIGNE) => ({
    ...(affaire ? { affaire_id: affaire } : { code: "atelier" }),
    lieu: affaire ? "atelier" : undefined,
    debut,
    fin,
    pause: 0,
  });
  const saisir = (employe: string, l: object, jour = JOUR) => ({
    type: "saisir",
    employe_id: employe,
    jour,
    ...l,
  });
  const feuille = (qui: string, ...actions: object[]) =>
    ok(qui, "SELECT heures_equipe_enregistrer($1::jsonb) result", [JSON.stringify(actions)]);
  const envoyer = (qui: string, jour: string, l: object, client?: string) =>
    appel(
      qui,
      "SELECT heures_moi_envoyer($1::date,$2::jsonb) result",
      [jour, JSON.stringify([l])],
      client,
    );
  const touchees = (qui: string, sql: string) =>
    appel<number>(qui, `WITH x AS (${sql} RETURNING 1) SELECT count(*)::int result FROM x`);
  const etat = async () =>
    (
      await db.query<{ l: string }>(
        "SELECT concat_ws(' ', employe_id, date, heures_reelles, statut, commentaire, devis_id) AS l FROM heures_saisies ORDER BY 1",
      )
    ).rows.map((r) => r.l);

  beforeEach(async () => {
    await db.exec(`INSERT INTO profiles(id,full_name) SELECT x::uuid,'Compte fictif' FROM unnest(ARRAY['${[SAMI, CA, BE, TIERS].join("','")}']) x;
      INSERT INTO user_roles(user_id,role) VALUES ('${SAMI}','employe'),('${CA}','commercial'),('${BE}','bureau_etude'),('${TIERS}','employe')`);
    await db.query("UPDATE employes SET profile_id=$1 WHERE id=$2", [SAMI, E.nina]);
  });

  it("les empreintes attendues ; rien d'autre ne change ; l'ancienne saisie du connecteur ne s'appelle plus", async () => {
    expect(porte.fusionAvant).toBe("8c76899a07444614421870edef1d6191");
    expect(porte.corps).toEqual(HUIT);
    expect(porte.apres).toEqual(porte.avant);
    for (const role of ["anon", "authenticated"])
      expect(
        await value<boolean>(
          `SELECT has_function_privilege('${role}','public.mcp_heures_enregistrer_confirme(uuid,jsonb)','EXECUTE') result`,
        ),
      ).toBe(false);
    expect(
      await value<boolean>(
        "SELECT has_function_privilege('anon','public.heures_affaire_suivi(uuid)','EXECUTE') result",
      ),
    ).toBe(false);
  });

  it("écriture et changement directs : refusés à un employé, un chef et un administrateur", async () => {
    expect((await envoyer(SAMI, JOUR, ligne("08:00", "12:00"))).ok).toBe(true);
    const avant = await etat();
    for (const qui of [SAMI, C_PEINT, ADMIN]) {
      expect(
        await refus(
          qui,
          "INSERT INTO heures_saisies(employe_id,affaire_id,date,heures_reelles,statut) VALUES ($1,$2,$3,2,'soumis') RETURNING id result",
          [E.nina, SIGNE, JOUR],
        ),
      ).toBe(ECRIRE);
      const change = await touchees(qui, "UPDATE heures_saisies SET heures_reelles=9");
      expect(change).toEqual({ ok: false, message: ECRIRE });
    }
    expect(await etat()).toEqual(avant);
  });

  it("effacement : un employé et un chef ne touchent aucune ligne, l'administrateur est refusé, le chantier reste", async () => {
    await envoyer(SAMI, JOUR, ligne("08:00", "12:00"));
    const avant = await etat();
    for (const qui of [SAMI, C_PEINT])
      expect(await touchees(qui, "DELETE FROM heures_saisies")).toEqual({ ok: true, r: 0 });
    expect(await touchees(ADMIN, "DELETE FROM heures_saisies")).toEqual({
      ok: false,
      message: EFFACER,
    });
    // En cascade depuis le chantier, comme dans la base (le banc n'avait pas la cascade) : refusé aussi.
    await db.exec(`ALTER TABLE public.heures_saisies DROP CONSTRAINT heures_saisies_affaire_id_fkey,
      ADD CONSTRAINT heures_saisies_affaire_id_fkey FOREIGN KEY (affaire_id) REFERENCES public.affaires(id) ON DELETE CASCADE`);
    await db.exec(`SELECT set_config('request.jwt.claim.sub','${ADMIN}',false); SAVEPOINT c`);
    await expect(db.query("DELETE FROM affaires WHERE id=$1", [SIGNE])).rejects.toThrow(
      "Des heures y sont déjà notées",
    );
    await db.exec("ROLLBACK TO SAVEPOINT c");
    expect(await etat()).toEqual(avant);
  });

  it("commenter et rattacher à un devis restent permis", async () => {
    await envoyer(SAMI, JOUR, ligne("08:00", "12:00"));
    await db.query("INSERT INTO devis(id,affaire_id,numero) VALUES ($1,$2,'F-9')", [u(409), SIGNE]);
    expect(await touchees(ADMIN, "UPDATE heures_saisies SET commentaire='vu'")).toEqual({
      ok: true,
      r: 1,
    });
    expect(await touchees(ADMIN, `UPDATE heures_saisies SET devis_id='${u(409)}'`)).toEqual({
      ok: true,
      r: 1,
    });
  });

  it("une date de 2026 ne change pas de règle, mais ne se déplace pas en 2027", async () => {
    await db.query(
      "INSERT INTO heures_saisies(employe_id,affaire_id,date,heures_reelles,statut) VALUES ($1,$2,$3,2,'soumis')",
      [E.nina, SIGNE, AVANT],
    );
    expect(await touchees(ADMIN, "UPDATE heures_saisies SET heures_reelles=3")).toEqual({
      ok: true,
      r: 1,
    });
    expect(await touchees(ADMIN, `UPDATE heures_saisies SET date='${JOUR}'`)).toEqual({
      ok: false,
      message: ECRIRE,
    });
    expect(await touchees(ADMIN, "DELETE FROM heures_saisies")).toEqual({ ok: true, r: 1 });
  });

  it("« Mes heures », « Heures de l'équipe », le téléphone et le connecteur écrivent toujours", async () => {
    expect((await envoyer(C_PEINT, JOUR, ligne("08:00", "12:00"))).ok).toBe(true);
    await feuille(RH, saisir(E.ines, ligne("08:00", "12:00")));
    await telephone(SUR, "0611111111", jetonDe("c"), null);
    expect((await accepter(RH, SUR, E.yann)).ok).toBe(true);
    await ok("", "SELECT heures_public_envoyer($1,$2,$3::jsonb,true,null) result", [
      jetonDe("c"),
      JOUR,
      JSON.stringify([ligne("08:00", "12:00")]),
    ]);
    // Connecteur : sans confirmation, refusé ; dans le contexte que pose la confirmation, écrit.
    const sans = await envoyer(C_BOIS, JOUR, ligne("13:00", "17:00"), "claude");
    expect(sans.ok ? null : sans.message).toMatch(/aperçu puis confirmation/);
    await db.query(
      "INSERT INTO mcp_write_dispatch_context(txid,tool,user_id,client_id) VALUES (txid_current(),'heures_moi_envoyer',$1,'claude')",
      [C_BOIS],
    );
    expect((await envoyer(C_BOIS, JOUR, ligne("13:00", "17:00"), "claude")).ok).toBe(true);
    expect(await value<number>("SELECT count(*)::int result FROM heures_saisies")).toBe(4);
  });

  describe("Fusion de deux fiches", () => {
    const FUSION = "SELECT qualite_fusionner_employes($1,$2) result";
    const releve = async () =>
      (
        await db.query<{ l: string }>(
          `SELECT concat_ws(' ', 'ligne', employe_id, jour, genre, heures) AS l FROM heures_int_toutes
           UNION ALL SELECT concat_ws(' ', 'repas', employe_id, jour, repas_non_fourni) FROM heures_journees
           UNION ALL SELECT concat_ws(' ', 'regime', employe_id, regime) FROM heures_regimes
           UNION ALL SELECT concat_ws(' ', 'chef', perimetre, metier_id, employe_id, remplacant_id) FROM heures_chefs
           UNION ALL SELECT concat_ws(' ', 'fiche', id, actif, fusionne_dans) FROM employes ORDER BY 1`,
        )
      ).rows.map((r) => r.l);
    const deQui = (table: string, id: string) =>
      value<number>(`SELECT count(*)::int result FROM ${table} WHERE employe_id=$1`, [id]);

    beforeEach(async () => {
      await feuille(
        RH,
        saisir(E.ines, ligne("08:00", "12:00")),
        saisir(E.ines, ligne("08:00", "12:00", null), "2027-01-07"),
        { ...saisir(E.yann, ligne("13:00", "17:00")), repas_non_fourni: true },
        saisir(E.yann, ligne("08:00", "12:00", null), "2027-01-08"),
      );
      await db.query(
        "INSERT INTO heures_regimes(employe_id,regime) VALUES ($1,'intermittent') ON CONFLICT (employe_id) DO UPDATE SET regime='intermittent'",
        [E.yann],
      );
      await db.query("UPDATE heures_chefs SET remplacant_id=$1 WHERE metier_id=3", [E.yann]);
      await db.query(
        "INSERT INTO heures_chefs(perimetre,metier_id,employe_id) VALUES ('terrain',NULL,$1)",
        [E.yann],
      );
    });

    it("emporte les heures de chantier, le hors chantier, les repas, le régime et les rôles de chef", async () => {
      const r = await ok<{ heures: number; hors_chantier: number }>(ADMIN, FUSION, [
        E.ines,
        E.yann,
      ]);
      expect(r).toMatchObject({ heures: 1, hors_chantier: 1 });
      for (const t of ["heures_saisies", "heures_hors_chantier"]) {
        expect(await deQui(t, E.ines)).toBe(2);
        expect(await deQui(t, E.yann)).toBe(0);
      }
      expect(
        await value<boolean>(
          "SELECT repas_non_fourni result FROM heures_journees WHERE employe_id=$1 AND jour=$2",
          [E.ines, JOUR],
        ),
      ).toBe(true);
      expect(
        await value("SELECT regime result FROM heures_regimes WHERE employe_id=$1", [E.ines]),
      ).toBe("intermittent");
      expect(
        await value<number>(
          "SELECT count(*)::int result FROM heures_chefs WHERE employe_id=$1 OR remplacant_id=$1",
          [E.ines],
        ),
      ).toBe(2);
      expect(
        await value<number>(
          "SELECT count(*)::int result FROM heures_journal WHERE action='fusion'",
        ),
      ).toBe(1);
    });

    it("des heures au même moment sur les deux fiches : refusée, et rien n'a bougé", async () => {
      await feuille(RH, saisir(E.yann, ligne("10:00", "11:00", null)));
      const avant = await releve();
      expect(await refus(ADMIN, FUSION, [E.ines, E.yann])).toMatch(
        /^Fusion refusée : les deux fiches ont des heures au même moment le 11\/01, /,
      );
      expect(await releve()).toEqual(avant);
    });
  });

  describe("« Heures » d'un chantier", () => {
    type Suivi = {
      noms: boolean;
      detail: { employe_id: string }[] | null;
      prevues: number | null;
      source: string | null;
      validees: number;
      a_valider: number;
    };
    const SUIVI = "SELECT heures_affaire_suivi($1) result";
    const suivi = (qui: string) => ok<Suivi>(qui, SUIVI, [SIGNE]);
    const code = async (qui: string) => {
      await db.exec(
        `SELECT set_config('request.jwt.claim.sub','${qui}',false); SELECT set_config('request.jwt.claims','{"role":"authenticated"}',false); SAVEPOINT k; SET ROLE authenticated`,
      );
      const r = await db.query(SUIVI, [SIGNE]).then(
        () => null,
        (e: { code?: string }) => e.code,
      );
      await db.exec("ROLLBACK TO SAVEPOINT k; RELEASE SAVEPOINT k; RESET ROLE");
      return r;
    };

    beforeEach(async () => {
      await db.query("UPDATE affaires SET chef_projet_id=$1, charge_affaires_id=$2 WHERE id=$3", [
        C_BOIS,
        CA,
        SIGNE,
      ]);
      await feuille(RH, saisir(E.ines, ligne("08:00", "12:00")));
      await envoyer(SAMI, JOUR, ligne("08:00", "11:00"));
    });

    it("les noms pour la RH, l'administrateur et le chef de projet", async () => {
      for (const qui of [RH, ADMIN, C_BOIS]) {
        const s = await suivi(qui);
        expect(s).toMatchObject({ noms: true, validees: 4, a_valider: 3 });
        expect(s.detail?.map((d) => d.employe_id).sort()).toEqual([E.nina, E.ines].sort());
      }
    });
    it("les totaux seuls pour le bureau d'études et le chargé d'affaires quand il y a un chef de projet", async () => {
      for (const qui of [BE, CA])
        expect(await suivi(qui)).toMatchObject({
          noms: false,
          detail: null,
          validees: 4,
          a_valider: 3,
        });
      await db.query("UPDATE affaires SET chef_projet_id=NULL WHERE id=$1", [SIGNE]);
      expect((await suivi(CA)).noms).toBe(true);
      expect((await suivi(BE)).noms).toBe(false);
    });
    it("les autres sont refusés (42501)", async () => {
      for (const qui of [TIERS, SAMI, C_PEINT]) expect(await code(qui)).toBe("42501");
    });
    it("prévu : les devis signés, comme « RH » ; sinon l'ancien devis importé", async () => {
      expect(await suivi(RH)).toMatchObject({ prevues: null, source: null });
      await db.query("INSERT INTO devis(id,affaire_id,numero) VALUES ($1,$2,'F-1')", [
        u(411),
        SIGNE,
      ]);
      await db.query(
        "INSERT INTO devis_postes(devis_id,metier_id,heures_prevues) VALUES ($1,3,40),($1,1,8)",
        [u(411)],
      );
      expect(await suivi(RH)).toMatchObject({ prevues: 48, source: "import" });
      for (const [id, famille, version, heures] of [
        [u(412), u(420), 1, { "3": 100 }],
        [u(413), u(420), 2, { "1": 10, "3": 22.5 }],
        [u(414), u(421), 1, { "3": 7 }],
      ])
        await db.query(
          "INSERT INTO devis(id,affaire_id,numero,famille_id,version,statut_redaction,totaux_snapshot) VALUES ($1,$2,$3,$4,$5,'signe',$6::jsonb)",
          [
            id,
            SIGNE,
            `S-${String(id).slice(-3)}`,
            famille,
            version,
            JSON.stringify({ heures_metier: heures }),
          ],
        );
      const s = await suivi(RH);
      expect(s).toMatchObject({ prevues: 39.5, source: "devis" });
      expect(s.prevues).toBe(Number(await value("SELECT rh_int_devis_heures($1) result", [SIGNE])));
    });
    it("un devis signé à 0 h l'emporte sur l'ancien devis importé : rien de prévu, source vide", async () => {
      await db.query("INSERT INTO devis(id,affaire_id,numero) VALUES ($1,$2,'F-1')", [
        u(411),
        SIGNE,
      ]);
      await db.query(
        "INSERT INTO devis_postes(devis_id,metier_id,heures_prevues) VALUES ($1,3,11)",
        [u(411)],
      );
      expect(await suivi(RH)).toMatchObject({ prevues: 11, source: "import" });
      await db.query(
        "INSERT INTO devis(id,affaire_id,numero,famille_id,version,statut_redaction,totaux_snapshot) VALUES ($1,$2,'S-0',$3,1,'signe',$4::jsonb)",
        [u(415), SIGNE, u(422), JSON.stringify({ heures_metier: { "3": 0 } })],
      );
      expect(await suivi(RH)).toMatchObject({ prevues: null, source: null });
      expect(Number(await value("SELECT rh_int_devis_heures($1) result", [SIGNE]))).toBe(0);
    });
    it("seule la lecture du prévu change : son empreinte attendue, ses droits et les autres fonctions intacts", () => {
      expect(neuf.corps).toBe("6ff0cb2c370674651a5391616059510d");
      expect(neuf.apres).toEqual(neuf.avant);
    });
  });
});

describe("Accès de la RH : fiches salarié et absences", () => {
  const CHEF = u(9),
    SANS = u(10);
  const NEUVE = u(250);
  const combien = async (qui: string, sql: string, args: unknown[] = [], client?: string) => {
    const r = await appel<number>(
      qui,
      `WITH x AS (${sql} RETURNING 1) SELECT count(*)::int result FROM x`,
      args,
      client,
    );
    return r.ok ? r.r : r.message;
  };
  const fiches = async (qui: string, client?: string) => {
    const r = await appel<number>(qui, "SELECT count(*)::int result FROM employes", [], client);
    return r.ok ? r.r : r.message;
  };
  const absence = (qui: string, employe: string, client?: string, valide = true) =>
    combien(
      qui,
      "INSERT INTO absences(employe_id,date_debut,date_fin,type,valide) VALUES ($1,'2027-02-01','2027-02-02','conges',$2)",
      [employe, valide],
      client,
    );
  const permises = async (qui: string, client?: string) => {
    const r = await appel<string[] | null>(
      qui,
      "SELECT rh_absences_personnes() result",
      [],
      client,
    );
    if (!r.ok) throw new Error(r.message);
    return r.r;
  };
  beforeEach(async () => {
    await db.exec(`INSERT INTO profiles(id,full_name) VALUES ('${CHEF}','Compte fictif'),('${SANS}','Compte fictif');
      INSERT INTO user_roles(user_id,role) VALUES ('${CHEF}','chef_chantier'),('${SANS}','employe')`);
  });

  it("les empreintes attendues ; rien d'autre ne change ; les droits des fonctions remplacées restent", () => {
    expect(douze.corps).toEqual(CORPS_DOUZIEME);
    expect(douze.autres[1]).toBe(douze.autres[0]);
    for (const [nom, droits] of Object.entries(douze.droits[0] ?? {}))
      expect(douze.droits[1]?.[nom]).toBe(droits);
  });
  it("la RH lit, crée et modifie une fiche, et ne la supprime pas", async () => {
    const toutes = await value<number>("SELECT count(*)::int result FROM employes");
    expect(await fiches(RH)).toBe(toutes);
    expect(await fiches(SANS)).toBe(0);
    expect(
      await combien(
        RH,
        "INSERT INTO employes(id,prenom,nom,type_contrat) VALUES ($1,'Lou','Neuve','CDI')",
        [NEUVE],
      ),
    ).toBe(1);
    expect(await combien(RH, "UPDATE employes SET nom='Renommée' WHERE id=$1", [NEUVE])).toBe(1);
    expect(
      await combien(RH, "INSERT INTO employe_metiers(employe_id,metier_id) VALUES ($1,3)", [NEUVE]),
    ).toBe(1);
    expect(await combien(RH, "DELETE FROM employes WHERE id=$1", [NEUVE])).toBe(0);
  });
  it("la RH pose, corrige et retire une absence d'un permanent, pas d'un intermittent", async () => {
    expect(await absence(RH, E.nina)).toBe(1);
    expect(
      await combien(RH, "UPDATE absences SET motif='Famille' WHERE employe_id=$1", [E.nina]),
    ).toBe(1);
    expect(
      await combien(RH, "UPDATE absences SET employe_id=$1 WHERE employe_id=$2", [E.ines, E.nina]),
    ).toMatch(/row-level security/);
    expect(await combien(RH, "DELETE FROM absences WHERE employe_id=$1", [E.nina])).toBe(1);
    expect(await absence(RH, E.ines)).toMatch(/row-level security/);
    // Posée par un autre, une absence d'intermittent ne se lit ni ne se retire côté RH.
    await db.query(
      "INSERT INTO absences(employe_id,date_debut,date_fin) VALUES ($1,'2027-03-01','2027-03-01')",
      [E.ines],
    );
    expect(await combien(RH, "DELETE FROM absences WHERE employe_id=$1", [E.ines])).toBe(0);
    // Le régime fait foi : rangée « annualisé », elle peut poser son absence.
    await db.query("INSERT INTO heures_regimes(employe_id,regime) VALUES ($1,'annualise')", [
      E.ines,
    ]);
    expect(await absence(RH, E.ines)).toBe(1);
  });
  it("la liste réservée à un compte RH seul : sans les intermittents, vide pour un chef et un administrateur", async () => {
    const liste = await permises(RH);
    expect(liste).toContain(E.nina);
    expect(liste).not.toContain(E.ines);
    expect(await permises(CHEF)).toBeNull();
    expect(await permises(ADMIN)).toBeNull();
    expect(await permises(SANS)).toBeNull();
  });
  it("déjà au planning : la RH le lit, un autre compte sans droit ne lit rien", async () => {
    await db.query(
      "INSERT INTO assignations(employe_id,affaire_id,date,heures,demi_journee) VALUES ($1,$2,'2027-02-01',7,'JOURNEE')",
      [E.nina, SIGNE],
    );
    const lu = (qui: string) =>
      ok<{ date: string; affaires: { numero: string } }[]>(
        qui,
        "SELECT rh_absence_planning($1,'2027-02-01','2027-02-02') result",
        [E.nina],
      );
    expect(await lu(RH)).toMatchObject([{ date: "2027-02-01", affaires: { numero: "7014" } }]);
    expect(await lu(SANS)).toEqual([]);
  });
  it("tout est refusé au connecteur et à un compte RH désactivé", async () => {
    const connecteur = async () => {
      expect(await fiches(RH, "claude")).toBe(1); // sa propre fiche, comme tout compte
      expect(await absence(RH, E.nina, "claude")).toMatch(/row-level security/);
      expect(await combien(RH, "UPDATE employes SET nom='X' WHERE id=$1", [E.nina], "claude")).toBe(
        0,
      );
      expect(await permises(RH, "claude")).toBeNull();
      expect(
        await appel(
          RH,
          "SELECT rh_absence_planning($1,'2027-02-01','2027-02-02') result",
          [E.nina],
          "claude",
        ),
      ).toEqual({ ok: true, r: [] });
    };
    await connecteur();
    await db.query("UPDATE user_roles SET status='desactive' WHERE user_id=$1", [RH]);
    expect(await fiches(RH)).toBe(1);
    expect(await absence(RH, E.nina)).toMatch(/row-level security/);
  });
  it("« Mes heures » est ouvert à la RH ; la demande d'un arrêt ne dit plus son nom aux chefs", async () => {
    expect(
      await value<boolean>(
        "SELECT granted result FROM role_capabilities WHERE role='rh' AND capability='heures.personnelles.saisir'",
      ),
    ).toBe(true);
    await db.query(
      "INSERT INTO absences(employe_id,date_debut,date_fin,type,valide) VALUES ($1,'2027-02-01','2027-02-01','arret_maladie',false)",
      [E.nina],
    );
    const { rows } = await db.query<{ message: string }>(
      "SELECT message FROM notifications WHERE type='absence_demandee'",
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      expect(r.message).toContain("Nina Peintre a demandé une absence 01");
      expect(r.message).not.toMatch(/arret|maladie|autre|motif|\(/i);
    }
  });
  it("un administrateur sans fiche salarié valide une heure de chantier", async () => {
    await db.query("UPDATE employes SET profile_id=NULL WHERE id=$1", [E.admin]);
    const id = await value<string>(
      "INSERT INTO heures_saisies(employe_id,affaire_id,date,heures_reelles,statut) VALUES ($1,$2,'2027-01-05',7,'soumis') RETURNING id::text result",
      [E.nina, SIGNE],
    );
    await gestes(ADMIN, { type: "valider", id });
    expect(
      await value<string>("SELECT statut::text result FROM heures_saisies WHERE id=$1", [id]),
    ).toBe("valide");
    expect(
      await value<number>(
        "SELECT count(*)::int result FROM heures_validations WHERE heure_saisie_id=$1",
        [id],
      ),
    ).toBe(0);
  });
});

describe("Un numéro déjà connu, et le code d'un nouveau téléphone", () => {
  const NUMERO = "0611111111";
  const AUTRE_NOM = "Ce numéro est déjà enregistré à un autre nom";
  const PREMIER = jetonDe("c");
  const identifier = (prenom: string, nom: string) =>
    ok<{ jeton?: string; erreur?: string }>(
      "",
      "SELECT dispos_public_identifier($1,$2,$3) result",
      [prenom, nom, NUMERO],
    );
  const porte = (fn: string, jeton: string) =>
    ok<{ acces: string; code?: string }>("", `SELECT ${fn}($1) result`, [jeton]);
  const enPlace = () =>
    value<string>("SELECT jeton_hash result FROM dispos_intervenants WHERE id=$1", [SUR]);
  const attendu = (jeton: string) =>
    String(
      parseInt(
        createHash("md5")
          .update(`code:${hash(jeton)}`)
          .digest("hex")
          .slice(0, 7),
        16,
      ) % 10000,
    ).padStart(4, "0");
  const avecCode = (qui: string, code?: string) =>
    appel(qui, "SELECT heures_telephones_accepter($1::jsonb) result", [
      JSON.stringify([{ intervenant_id: SUR, employe_id: E.nina, ...(code ? { code } : {}) }]),
    ]);
  const decider = (ok_: boolean) =>
    appel(RH, "SELECT heures_telephones_decider(ARRAY[$1]::uuid[],$2) result", [SUR, ok_]);
  const noter = () =>
    db.query(
      "INSERT INTO heures_saisies(employe_id,affaire_id,date,heures_reelles,statut) VALUES ($1,$2,'2027-01-05',7,'soumis')",
      [E.nina, SIGNE],
    );
  const nouveau = async () => {
    const r = await identifier("Nina", "Peintre");
    if (!r.jeton) throw new Error(r.erreur);
    return r.jeton;
  };
  beforeEach(async () => {
    await db.exec(
      "INSERT INTO heures_options(cle,valeur) VALUES ('telephone','ouvert') ON CONFLICT (cle) DO UPDATE SET valeur='ouvert'",
    );
    await telephone(SUR, NUMERO, PREMIER, null);
  });

  it("le même numéro sous un autre nom est refusé, sans toucher au téléphone en place", async () => {
    expect((await accepter(RH, SUR, E.nina)).ok).toBe(true);
    const r = await identifier("Mohamed", "Diallo");
    expect(r.erreur).toContain(AUTRE_NOM);
    expect(r.jeton).toBeUndefined();
    expect(await enPlace()).toBe(hash(PREMIER));
    expect(await accesDe(PREMIER)).toBe("ouvert");
  });
  it("le prénom saisi ne suffit pas à lui seul : « Peintre Diallo » n'est pas Nina Peintre", async () => {
    expect((await accepter(RH, SUR, E.nina)).ok).toBe(true);
    const r = await identifier("Peintre", "Diallo");
    expect(r.erreur).toContain(AUTRE_NOM);
    expect(await enPlace()).toBe(hash(PREMIER));
    expect(await accesDe(PREMIER)).toBe("ouvert");
  });
  it("le correctif ne change que la règle des noms, sans toucher à ses droits", () => {
    const [autres, autresApres, regle = "", regleApres = ""] = douze.noms;
    expect(autresApres).toBe(autres);
    expect(regleApres.split(" ")[0]).toBe("0bba1f2aadee45f93e5f5c96ce8464bc");
    expect(regleApres.split(" ")[1]).toBe(regle.split(" ")[1]);
  });
  it.each([
    ["Nina", "Peintr"],
    ["Nina", "Le Peintre"],
    ["Nina", "Peintre-Durand"],
    ["Ninette", "PEINTRE"],
    ["Peintre", "Nina"],
  ])(
    "une faute de frappe, une particule, un nom composé ou les deux intervertis passent : %s %s",
    async (p, n) => {
      expect((await identifier(p, n)).jeton).toMatch(/^[0-9a-f]{64}$/);
    },
  );
  it("la première fois, un seul geste et sans code", async () => {
    await noter();
    expect((await porte("heures_public_demander", PREMIER)).acces).toBe("en_attente");
    expect((await avecCode(C_PEINT)).ok).toBe(true);
    expect(await accesDe(PREMIER)).toBe("ouvert");
  });
  it("une fiche sans heures : un nouveau téléphone s'ouvre sans code", async () => {
    expect((await accepter(RH, SUR, E.nina)).ok).toBe(true);
    const jeton = await nouveau();
    await porte("heures_public_demander", jeton);
    expect((await avecCode(C_PEINT)).ok).toBe(true);
    expect(await accesDe(jeton)).toBe("ouvert");
  });
  it("après des heures : le code s'affiche sur le téléphone et lui seul l'ouvre", async () => {
    expect((await accepter(RH, SUR, E.nina)).ok).toBe(true);
    await noter();
    const jeton = await nouveau();
    const demande = await porte("heures_public_demander", jeton);
    expect(demande).toEqual({ acces: "en_attente", code: attendu(jeton) });
    expect(await porte("heures_public_contexte", jeton)).toEqual(demande);
    expect(await porte("heures_public_moi", jeton)).toEqual(demande);

    const reconnus = await ok<{ propositions: { sur: boolean; code: boolean }[] }[]>(
      RH,
      "SELECT heures_telephones_reconnus() result",
    );
    expect(reconnus[0]?.propositions[0]).toMatchObject({ sur: false, code: true });
    const reglages = await ok<{ telephones: unknown[] }>(RH, "SELECT heures_reglages() result");
    expect(JSON.stringify(reglages)).toContain('"code":true');

    const sans = await avecCode(C_PEINT);
    expect(sans.ok ? "" : sans.message).toContain("Tapez le code à quatre chiffres");
    const faux = await avecCode(RH, attendu(jeton) === "0000" ? "0001" : "0000");
    expect(faux.ok).toBe(false);
    const lot = await decider(true);
    expect(lot.ok ? "" : lot.message).toContain("avec le code affiché sur son écran");
    expect(await accesDe(jeton)).toBe("en_attente");

    expect((await avecCode(C_PEINT, attendu(jeton))).ok).toBe(true);
    expect(await porte("heures_public_contexte", jeton)).not.toHaveProperty("code");
    expect(await accesDe(jeton)).toBe("ouvert");
    expect(await accesDe(PREMIER)).toBe("session");
  });
  it("un téléphone refusé ne fait pas oublier que la fiche en avait un", async () => {
    expect((await accepter(RH, SUR, E.nina)).ok).toBe(true);
    await noter();
    await porte("heures_public_demander", await nouveau());
    expect((await decider(false)).ok).toBe(true);
    const encore = await nouveau();
    await porte("heures_public_demander", encore);
    expect((await avecCode(RH)).ok).toBe(false);
    expect((await avecCode(RH, attendu(encore))).ok).toBe(true);
  });
  it("les fonctions internes ne s'appellent ni par un compte ni sans compte", async () => {
    for (const f of [
      "heures_int_code(text)",
      "heures_int_code_requis(uuid,uuid)",
      "heures_int_porte(text,uuid)",
      "dispos_int_meme_personne(uuid,text,text)",
    ])
      for (const role of ["anon", "authenticated"])
        expect(
          await value<boolean>("SELECT has_function_privilege($1, $2, 'EXECUTE') result", [
            role,
            `public.${f}`,
          ]),
        ).toBe(false);
  });
});

describe("Les renforts : une société et un nombre de personnes, déclarés par un chef", () => {
  const JOUR = "2027-01-12";
  const AUTRE = u(110);
  // Chaque façon d'être autorisé, puis chaque refus : un compte, une fiche, et ce qui le relie (ou non) au chantier.
  const C = {
    remplacant: u(501),
    terrain: u(502),
    remplacantTerrain: u(503),
    chefDuJour: u(504),
    montage: u(505),
    constructeur: u(506),
    respMontage: u(507),
    respDemontage: u(508),
    chefProjet: u(509),
    charge: u(510),
    simple: u(511),
    dessinateur: u(512),
    autreJour: u(513),
    autreChantier: u(514),
    logistique: u(515),
    be: u(516),
    compta: u(517),
    parti: u(518),
  };
  const fiche = (compte: string) => compte.replace(/-000000000/, "-000000001");
  type Geste = Record<string, unknown>;
  const geste = (patch: Geste = {}): Geste => ({
    type: "renfort",
    jour: JOUR,
    affaire_id: SIGNE,
    societe: "Roads du Nord",
    genre: "road",
    lieu: "terrain",
    nombre: 4,
    debut: "08:00",
    fin: "17:00",
    pause: 60,
    ...patch,
  });
  const FEUILLE = "SELECT heures_equipe_enregistrer($1::jsonb) result";
  const envoyer = (qui: string, g: Geste, client?: string) =>
    appel<any>(qui, FEUILLE, [JSON.stringify([g])], client);
  const declarer = async (qui: string, patch: Geste = {}) => {
    const r = await envoyer(qui, geste(patch));
    return r.ok ? null : r.message;
  };
  const jour = (qui: string, j = JOUR) =>
    ok<{ renforts: { ecrit: boolean; lignes: any[]; societes: any[] } }>(
      qui,
      "SELECT heures_equipe_jour($1) result",
      [j],
    ).then((r) => r.renforts);
  const premiere = async () => (await jour(RH)).lignes[0];

  beforeEach(async () => {
    await db.exec(`INSERT INTO metiers(id,libelle,code,ordre) VALUES (7,'Machiniste','machiniste',7) ON CONFLICT DO NOTHING;
      INSERT INTO affaires(id,numero,nom,phase,statut) VALUES ('${AUTRE}','7015','Autre plateau fictif','signe','en_cours')`);
    const roles: Partial<Record<keyof typeof C, string>> = {
      logistique: "logistique",
      be: "bureau_etude",
      compta: "comptable",
    };
    for (const [nom, compte] of Object.entries(C)) {
      await db.query("INSERT INTO user_roles(user_id,role) VALUES ($1,$2)", [
        compte,
        roles[nom as keyof typeof C] ?? "employe",
      ]);
      await db.query("INSERT INTO profiles(id,full_name) VALUES ($1,'Compte fictif')", [compte]);
      await db.query(
        "INSERT INTO employes(id,profile_id,prenom,nom,type_contrat) VALUES ($1,$2,$3,'Fictif','CDI')",
        [fiche(compte), compte, nom],
      );
    }
    await db.exec(`UPDATE user_roles SET status='desactive' WHERE user_id='${C.parti}';
      UPDATE heures_chefs SET remplacant_id='${fiche(C.remplacant)}' WHERE metier_id=3;
      INSERT INTO heures_chefs(perimetre,metier_id,employe_id,remplacant_id) VALUES ('terrain',NULL,'${fiche(C.terrain)}','${fiche(C.remplacantTerrain)}');
      UPDATE affaires SET responsable_montage_id='${C.respMontage}', responsable_demontage_id='${C.respDemontage}', chef_projet_id='${C.chefProjet}', charge_affaires_id='${C.charge}' WHERE id='${SIGNE}';
      INSERT INTO affaire_roles(affaire_id,role,employe_id) VALUES ('${SIGNE}','chef_montage','${fiche(C.montage)}'),
        ('${SIGNE}','chef_constructeur','${fiche(C.constructeur)}'),('${SIGNE}','dessinateur','${fiche(C.dessinateur)}'),('${SIGNE}','chef_montage','${fiche(C.parti)}')`);
    const poser = (affaire: string, compte: string, date: string) =>
      db.query(
        "INSERT INTO assignations(affaire_id,employe_id,date,demi_journee,heures,est_chef_jour) VALUES ($1,$2,$3,'AM',4,true)",
        [affaire, fiche(compte), date],
      );
    await poser(SIGNE, C.chefDuJour, JOUR);
    await poser(SIGNE, C.autreJour, "2027-01-11");
    await poser(AUTRE, C.autreChantier, JOUR);
  });

  it("la migration : les cinq empreintes attendues, et seules les cinq fonctions complétées changent", () => {
    expect(renforts.corps).toEqual(CINQ_RENFORTS);
    const [avant = {}, apres = {}] = renforts.autres;
    for (const [f, v] of Object.entries(avant)) expect([f, apres[f]]).toEqual([f, v]);
    expect(Object.keys(apres).length).toBeGreaterThan(Object.keys(avant).length);
  });

  it.each([
    ["un administrateur", ADMIN],
    ["la RH", RH],
    ["un chef de métier", C_PEINT],
    ["le remplaçant d'un chef de métier", C.remplacant],
    ["le chef du montage", C.terrain],
    ["son remplaçant", C.remplacantTerrain],
    ["le chef du jour", C.chefDuJour],
    ["le chef de montage nommé sur le chantier", C.montage],
    ["le chef constructeur nommé sur le chantier", C.constructeur],
    ["le responsable du montage", C.respMontage],
    ["le responsable du démontage", C.respDemontage],
    ["le chef de projet", C.chefProjet],
    ["le chargé d'affaires", C.charge],
  ])("%s déclare", async (_, qui) => {
    expect(await declarer(qui)).toBeNull();
    expect((await jour(qui)).lignes).toMatchObject([{ nombre: 4, heures: 8, total: 32 }]);
  });

  it.each([
    ["un salarié", C.simple],
    ["le dessinateur du chantier", C.dessinateur],
    ["le chef d'un autre jour", C.autreJour],
    ["le chef du jour d'un autre chantier", C.autreChantier],
    ["la logistique", C.logistique],
    ["le bureau d'études", C.be],
    ["la comptable", C.compta],
    ["un compte désactivé, même nommé sur le chantier", C.parti],
  ])("%s est refusé", async (_, qui) => {
    expect(await declarer(qui)).toMatch(/les renforts se déclarent par un chef|Accès refusé/);
    expect((await jour(RH)).lignes).toEqual([]);
  });

  it("un responsable ne déclare que sur son chantier ; sans compte et par le connecteur, rien", async () => {
    expect(await declarer(C.chefProjet, { affaire_id: AUTRE })).toContain("7015");
    expect(await declarer(C.montage, { affaire_id: AUTRE })).toContain("7015");
    expect((await envoyer("", geste())).ok).toBe(false);
    const c = await envoyer(RH, geste(), "claude");
    expect(c.ok ? "" : c.message).toContain("aperçu puis confirmation");
  });

  it("la même équipe ne se déclare pas deux fois ; une autre heure, si", async () => {
    expect(await declarer(C_PEINT)).toBeNull();
    expect(await declarer(RH, { societe: "SARL roads  du nord", nombre: 2 })).toContain(
      "est déjà noté",
    );
    expect(await declarer(RH, { debut: "18:00", fin: "23:00", pause: 0 })).toBeNull();
    const deux = await appel(RH, FEUILLE, [
      JSON.stringify([geste({ societe: "Autre SARL" }), geste({ societe: "Autre SARL" })]),
    ]);
    expect(deux.ok ? "" : deux.message).toContain("est déjà noté");
    expect((await jour(RH)).lignes).toHaveLength(2);
  });

  it("les quatre empreintes figées du quatorzième envoi", () => {
    expect(PRECIS.corps).toEqual({ rh_int_absence_valide: "7b88f9d3df91f15ef8d75f7332f29761", heures_int_renfort: "0b4960019d7dddf3086c84e73ac01ad8", heures_int_renforts: "b9da7892ecd51737eaa773ddb7c052bd", heures_controle_enregistrer: "ce7fdca14eabf4f5659b6ddc9ef13671" });
  });
  it("horaires qui se croisent : refus sauf autres personnes, même sur deux jours de nuit", async () => {
    expect(await declarer(C_PEINT)).toBeNull();
    expect(await declarer(RH, { debut: "16:45", fin: "20:00" })).toContain("est déjà noté");
    expect(await declarer(RH, { debut: "16:45", fin: "20:00", en_plus: true })).toBeNull();
    expect((await jour(RH)).lignes.some((l) => l.en_plus)).toBe(true);
    expect(await declarer(RH, { societe: "Les nocturnes", jour: "2027-01-11", debut: "22:00", fin: "06:00", pause: 0 })).toBeNull();
    expect(await declarer(RH, { societe: "Les nocturnes", debut: "05:00", fin: "08:00", pause: 0 })).toContain("est déjà noté");
    expect(await declarer(RH, { societe: "Les nocturnes", debut: "05:00", fin: "08:00", pause: 0, en_plus: true })).toBeNull();
  });
  it("l'auteur perd son droit : ne lit, ne change et ne retire plus", async () => {
    expect(await declarer(C.montage)).toBeNull();
    const l = await premiere();
    await db.query("DELETE FROM affaire_roles WHERE employe_id=$1", [fiche(C.montage)]);
    expect((await jour(C.montage)).lignes).toEqual([]);
    for (const g of [{ type: "renfort", id: l.id, nombre: 5 }, { type: "renfort_retirer", id: l.id, motif: "Erreur" }]) {
      const r = await envoyer(C.montage, g);
      expect(r.ok ? "" : r.message).toContain("les renforts se déclarent par un chef");
    }
  });
  it("retrait sur chantier fermé voulu ; au-delà de 62 jours, RH et direction seulement", async () => {
    expect(await declarer(C_PEINT, { jour: "2026-11-11" })).toBeNull();
    const l = (await jour(RH, "2026-11-11")).lignes[0];
    await heureDeParis("2027-01-13 20:00:00");
    await db.query("UPDATE affaires SET statut='annule' WHERE id=$1", [SIGNE]);
    const g = { type: "renfort_retirer", id: l.id, motif: "Erreur trouvée sur facture" };
    const r = await envoyer(C_PEINT, g);
    expect(r.ok ? "" : r.message).toContain("Au-delà de 62 jours");
    expect((await envoyer(RH, g)).ok).toBe(true);
  });
  it("à 62 jours, un chef peut retirer, même sur chantier fermé", async () => {
    expect(await declarer(C_PEINT, { jour: "2026-11-11" })).toBeNull();
    const l = (await jour(RH, "2026-11-11")).lignes[0];
    await db.query("UPDATE affaires SET statut='annule' WHERE id=$1", [SIGNE]);
    expect((await envoyer(C_PEINT, { type: "renfort_retirer", id: l.id, motif: "Erreur" })).ok).toBe(true);
  });

  it.each([
    [{ jour: "2027-01-13" }, "Jour à venir ou trop ancien"],
    [{ jour: "2026-11-10" }, "Jour à venir ou trop ancien"],
    [{ debut: "08:10" }, "quart d'heure"],
    [{ nombre: 61 }, "De 1 à 60 personnes"],
    [{ societe: " " }, "Quelle société ?"],
    [{ societe: "Nina Peintre" }, "a sa fiche"],
    [{ societe: "PEINTRE nina" }, "a sa fiche"],
  ])("refusé : %j", async (patch, message) => {
    expect(await declarer(RH, patch)).toContain(message);
  });

  it("jusqu'à 62 jours en arrière, et jamais sur un chantier qui n'est pas ouvert", async () => {
    expect(await declarer(RH, { jour: "2026-11-11" })).toBeNull();
    await db.exec(`UPDATE affaires SET statut='annule' WHERE id='${AUTRE}'`);
    expect(await declarer(RH, { affaire_id: AUTRE })).toContain("n'est pas ouvert");
  });

  it("une société nouvelle entre dans l'annuaire comme sous-traitant, une seule fois", async () => {
    expect(await declarer(RH)).toBeNull();
    expect(
      await declarer(RH, { societe: "roads du nord SARL", debut: "18:00", fin: "20:00" }),
    ).toBeNull();
    const annuaire = await db.query(
      "SELECT nom, sous_traitant, categorie FROM compta_fournisseurs",
    );
    expect(annuaire.rows).toEqual([
      { nom: "Roads du Nord", sous_traitant: true, categorie: "sous_traitance" },
    ]);
  });

  it("l'écran reconnaît une société avec la même règle que l'annuaire", async () => {
    const noms = [
      "Roads du Nord",
      "SARL Roads du Nord",
      "Société Générale des Décors",
      "S.A.S. Dupont & Fils",
      "Établissements Lévêque",
      "Gars à Momo",
      "RIVERIDE SASU",
    ];
    for (const n of noms)
      expect([n, cleSociete(n)]).toEqual([
        n,
        await value<string>("SELECT public.compta_int_cle($1) result", [n]),
      ]);
  });

  it("retirer demande sa raison ; la ligne reste en base et le journal le dit", async () => {
    expect(await declarer(C_PEINT)).toBeNull();
    const l = await premiere();
    const sans = await envoyer(C_PEINT, { type: "renfort_retirer", id: l.id, motif: "  " });
    expect(sans.ok ? "" : sans.message).toContain("Dire pourquoi");
    const vieux = await envoyer(C_PEINT, {
      type: "renfort_retirer",
      id: l.id,
      motif: "Annulés",
      maj: "2020-01-01T00:00:00Z",
    });
    expect(vieux.ok ? "" : vieux.message).toContain("changé entre-temps");
    expect((await envoyer(C.simple, { type: "renfort_retirer", id: l.id, motif: "x" })).ok).toBe(
      false,
    );
    expect(
      (await envoyer(C.terrain, { type: "renfort_retirer", id: l.id, motif: "Annulés" })).ok,
    ).toBe(true);
    expect((await jour(RH)).lignes).toEqual([]);
    expect(
      await value<string>("SELECT retire_motif result FROM heures_renforts WHERE id=$1", [l.id]),
    ).toBe("Annulés");
    const j = await db.query("SELECT action FROM heures_journal WHERE ligne_id=$1 ORDER BY id", [
      l.id,
    ]);
    expect(j.rows).toEqual([{ action: "renfort" }, { action: "renfort_retirer" }]);
  });

  it("un mois arrêté ne reçoit, ne change ni ne perd plus de renfort", async () => {
    expect(await declarer(RH)).toBeNull();
    const l = await premiere();
    await db.exec(
      "INSERT INTO heures_mois(mois,arrete) VALUES ('2027-01-01',true) ON CONFLICT (mois) DO UPDATE SET arrete=true",
    );
    expect(await declarer(RH, { societe: "Autre SARL" })).toContain("est arrêté");
    for (const g of [
      geste({ id: l.id, nombre: 5 }),
      { type: "renfort_retirer", id: l.id, motif: "Erreur" },
    ]) {
      const r = await envoyer(RH, g);
      expect(r.ok ? "" : r.message).toContain("est arrêté");
    }
  });

  it("aucun compte n'ouvre les tables ni les fonctions internes", async () => {
    for (const role of ["anon", "authenticated"]) {
      for (const t of ["heures_renforts", "heures_controles"])
        expect([
          t,
          await value<boolean>(
            "SELECT has_table_privilege($1, $2, 'SELECT,INSERT,UPDATE,DELETE') result",
            [role, `public.${t}`],
          ),
        ]).toEqual([t, false]);
      for (const f of [
        "heures_int_renfort_droit(uuid,date)",
        "heures_int_renfort_compte(date)",
        "heures_int_societe(jsonb)",
        "heures_int_renfort(jsonb)",
        "heures_int_renforts(date)",
        "heures_int_controle_droit()",
      ])
        expect([
          f,
          await value<boolean>("SELECT has_function_privilege($1, $2, 'EXECUTE') result", [
            role,
            `public.${f}`,
          ]),
        ]).toEqual([f, false]);
    }
    for (const t of ["heures_renforts", "heures_controles"])
      expect(
        await value<boolean>("SELECT relrowsecurity result FROM pg_class WHERE relname=$1", [t]),
      ).toBe(true);
    expect(await refus(ADMIN, "SELECT count(*) result FROM heures_renforts")).toContain(
      "permission denied",
    );
  });

  it("un renfort n'entre ni dans les heures, ni dans « Le mois » et l'année d'où sort la paie", async () => {
    const releve = async () => [
      await value<number>("SELECT count(*)::int result FROM heures_int_toutes"),
      await ok(RH, "SELECT heures_mois_lire('2027-01-01') result"),
      await ok(RH, "SELECT heures_annee_lire(2027) result"),
    ];
    const avant = await releve();
    expect(await declarer(RH)).toBeNull();
    expect(await releve()).toEqual(avant);
  });

  it("onglet « Heures » du chantier : les renforts comptent avec leur métier, et le total est la somme des métiers", async () => {
    expect(
      (
        await envoyer(C_PEINT, {
          type: "saisir",
          employe_id: E.nina,
          jour: JOUR,
          affaire_id: SIGNE,
          lieu: "atelier",
          debut: "08:00",
          fin: "15:00",
          pause: 0,
        })
      ).ok,
    ).toBe(true);
    expect(await declarer(RH)).toBeNull();
    expect(
      await declarer(C_PEINT, { societe: "Peintres & Co", lieu: "atelier", nombre: 2 }),
    ).toBeNull();
    const s = await ok<any>(ADMIN, "SELECT heures_affaire_suivi($1) result", [SIGNE]);
    const somme = (k: string) => s.metiers.reduce((t: number, m: any) => t + Number(m[k]), 0);
    for (const k of ["validees", "a_valider", "renfort"]) expect([k, somme(k)]).toEqual([k, s[k]]);
    expect([s.validees, s.renfort]).toEqual([55, 48]);
    expect(s.metiers).toMatchObject([
      { metier: "Peinture", validees: 23, renfort: 16 },
      { metier: "Machiniste", validees: 32, renfort: 32 },
    ]);
    expect(s.renforts.map((r: any) => [r.societe, r.heures, r.personnes_jours])).toEqual([
      ["Roads du Nord", 32, 4],
      ["Peintres & Co", 16, 2],
    ]);
    expect(s.personnes).toBe(1);
  });

  it("le contrôle du mois : RH, comptable et direction seulement, sans montant", async () => {
    expect(await declarer(C_PEINT)).toBeNull();
    const lire = "SELECT heures_prestataires_lire('2027-01-01') result";
    for (const qui of [ADMIN, RH, C.compta])
      expect((await ok<any>(qui, lire)).lignes).toMatchObject([
        { nom: "Roads du Nord", heures: 32, personnes_jours: 4, factures: [] },
      ]);
    for (const qui of [C_PEINT, C.chefProjet, C.logistique, ""])
      expect((await appel(qui, lire)).ok).toBe(false);

    const societe = (await premiere()).societe.id;
    const noter = (qui: string, x: Geste, client?: string) =>
      appel<any>(
        qui,
        "SELECT heures_controle_enregistrer($1::jsonb) result",
        [JSON.stringify(x)],
        client,
      );
    const facture = { mois: "2027-01-01", societe_id: societe, facture: "F-12", quantite: 32 };
    expect((await noter(C_PEINT, facture)).ok).toBe(false);
    expect((await noter(C.compta, facture, "claude")).ok).toBe(false);
    const note = await noter(C.compta, facture);
    expect(note.ok).toBe(true);
    const double = await noter(RH, { ...facture, facture: "f-12" });
    expect(double.ok ? "" : double.message).toContain("déjà notée");
    const [l] = (await ok<any>(RH, lire)).lignes;
    expect(l.factures).toMatchObject([{ facture: "F-12", quantite: 32, unite: "heures" }]);
    expect(l.papiers).toEqual(["attestation URSSAF", "Kbis", "assurance"]);
    expect(JSON.stringify(l)).not.toMatch(/montant|taux|prix|_ht|ttc/);
    expect((await noter(RH, { retirer: note.ok ? note.r.id : "" })).ok).toBe(true);
    expect((await ok<any>(RH, lire)).lignes[0].factures).toEqual([]);
  });
});

describe("Quatorzième envoi : propre absence de la RH", () => {
  const compter = async (qui: string, sql: string, args: unknown[] = []) => {
    const r = await appel<number>(qui, `WITH x AS (${sql} RETURNING 1) SELECT count(*)::int result FROM x`, args);
    return r.ok ? r.r : r.message;
  };
  it("sa propre absence part non validée et ne se valide pas par elle", async () => {
    const insert = "INSERT INTO absences(employe_id,date_debut,date_fin,type,valide) VALUES ($1,'2027-02-01','2027-02-02','conges',$2)";
    expect(await compter(RH, insert, [E.rh, true])).toMatch(/row-level security/);
    expect(await compter(RH, insert, [E.rh, false])).toBe(1);
    expect(await compter(RH, "UPDATE absences SET valide=true WHERE employe_id=$1", [E.rh])).toMatch(/row-level security/);
    expect(await compter(RH, "UPDATE absences SET motif='Famille' WHERE employe_id=$1", [E.rh])).toBe(1);
    expect(await compter(ADMIN, "UPDATE absences SET valide=true WHERE employe_id=$1", [E.rh])).toBe(1);
    expect(await compter(RH, "UPDATE absences SET motif='Autre' WHERE employe_id=$1", [E.rh])).toBe(0);
    expect(await compter(RH, "UPDATE absences SET valide=false WHERE employe_id=$1", [E.rh])).toBe(0);
    expect(await compter(RH, "DELETE FROM absences WHERE employe_id=$1", [E.rh])).toBe(0);
    expect(await value<boolean>("SELECT valide result FROM absences WHERE employe_id=$1", [E.rh])).toBe(true);
  });
  it("celle d'une autre personne peut être validée, corrigée et retirée par la RH", async () => {
    expect(await compter(RH, "INSERT INTO absences(employe_id,date_debut,date_fin,type,valide) VALUES ($1,'2027-02-01','2027-02-02','conges',true)", [E.nina])).toBe(1);
    expect(await compter(RH, "UPDATE absences SET motif='Famille' WHERE employe_id=$1", [E.nina])).toBe(1);
    expect(await compter(RH, "DELETE FROM absences WHERE employe_id=$1", [E.nina])).toBe(1);
  });
  it("sa demande encore non validée peut être retirée", async () => {
    await db.query("INSERT INTO absences(employe_id,date_debut,date_fin,type,valide) VALUES ($1,'2027-02-01','2027-02-02','conges',false)", [E.rh]);
    expect(await compter(RH, "DELETE FROM absences WHERE employe_id=$1", [E.rh])).toBe(1);
  });
});

describe("La raison d'une absence vit à part : un chef lit « Absent »", () => {
  const CHEF = u(9),
    SANS = u(10),
    AUTRE_CHEF = u(11);
  const MA_FICHE = u(251);
  const REFUS = "La raison de cette absence se précise avec la RH";
  const poser = async (qui: string, type: string, motif: string | null, employe = E.nina) =>
    ok<string>(
      qui,
      "INSERT INTO absences(employe_id,date_debut,date_fin,type,motif,valide) VALUES ($1,'2027-01-11','2027-01-12',$2,$3,true) RETURNING id::text result",
      [employe, type, motif],
    );
  const changer = (qui: string, id: string, quoi: string) =>
    appel(qui, `UPDATE absences SET ${quoi} WHERE id='${id}' RETURNING id::text result`);
  const ligne = (id: string) =>
    value<{ type: string; motif: string | null; du: string }>(
      "SELECT jsonb_build_object('type',type,'motif',motif,'du',date_debut) result FROM absences WHERE id=$1",
      [id],
    );
  const raison = async (qui: string, id: string, client?: string) => {
    const r = await appel<{ type: string; motif: string | null }[]>(
      qui,
      "SELECT coalesce(jsonb_agg(jsonb_build_object('type',type,'motif',motif)),'[]') result FROM absences_reserve WHERE absence_id=$1",
      [id],
      client,
    );
    if (!r.ok) throw new Error(r.message);
    return r.r[0] ?? null;
  };
  const enReserve = (id: string) =>
    value<number>("SELECT count(*)::int result FROM absences_reserve WHERE absence_id=$1", [id]);
  const ARRET = { type: "arret_maladie", motif: "Grippe" };

  beforeEach(async () => {
    await db.exec(`INSERT INTO profiles(id,full_name) VALUES ('${CHEF}','Compte fictif'),('${SANS}','Compte fictif'),('${AUTRE_CHEF}','Compte fictif');
      INSERT INTO user_roles(user_id,role) VALUES ('${CHEF}','chef_chantier'),('${AUTRE_CHEF}','chef_chantier'),('${SANS}','employe')`);
  });

  it("les empreintes attendues ; aucune autre fonction ne change ; les fonctions internes ne s'appellent pas", async () => {
    expect(reserve.corps).toEqual({
      absences_reserver: "b6b3589b57bc9cd045c2f5851b0c7017",
      absences_int_lire: "23ba401d25db605023e1585491aa7a62",
      absences_int_code: "80325087e1fa83aa1fa3763387977012",
      heures_int_absences: "467ebe83db69a16fb920b5bee6162c40",
      heures_int_prevu: "8c75774bc75584349bfafa6b1b87621b",
      notify_absence_change: "9e0a9fcc51b88d092597e84f3d543bd4",
      get_inbox_items: "e2ecc038fc28531ac2e0e7e55cf529be",
    });
    expect(reserve.autres[1]).toBe(reserve.autres[0]);
    for (const f of [
      "absences_reserver()",
      "absences_int_code(uuid,public.absence_type,boolean)",
      "absences_int_mot(text)",
    ])
      expect(
        await value<boolean>(
          `SELECT has_function_privilege('anon','public.${f}','EXECUTE') OR has_function_privilege('authenticated','public.${f}','EXECUTE') result`,
        ),
      ).toBe(false);
  });
  it.each([
    ["arret_maladie", null, "autre"],
    ["arret_maladie", "Grippe", "autre"],
    ["conges", "Mariage", "conges"],
    ["autre", "Deuil", "autre"],
  ])("un chef pose « %s » (motif %s) et ne relit ni l'arrêt ni le motif", async (type, motif, dit) => {
    const id = await poser(CHEF, type, motif);
    expect(await ligne(id)).toMatchObject({ type: dit, motif: null });
    expect(await raison(CHEF, id)).toBeNull();
    expect(await raison(RH, id)).toEqual({ type, motif });
    expect(await raison(ADMIN, id)).toEqual({ type, motif });
  });
  it("un chef change les dates sans perdre la raison, même avec un écran qui renvoie le motif", async () => {
    const id = await poser(RH, ARRET.type, ARRET.motif);
    for (const motif of ["NULL", "''", "'Autre chose'"])
      expect(
        (await changer(CHEF, id, `date_debut='2027-01-08', type='autre', motif=${motif}`)).ok,
      ).toBe(true);
    expect(await ligne(id)).toEqual({ type: "autre", motif: null, du: "2027-01-08" });
    expect(await raison(RH, id)).toEqual(ARRET);
  });
  it("un chef ne change pas le type d'une ligne « Absent » : le même refus avec ou sans raison", async () => {
    const avec = await poser(RH, ARRET.type, ARRET.motif);
    const sans = await poser(CHEF, "autre", null);
    for (const id of [avec, sans])
      expect(await changer(CHEF, id, "type='conges', motif=NULL")).toMatchObject({
        ok: false,
        message: REFUS,
      });
    expect(await raison(RH, avec)).toEqual(ARRET);
  });
  it("la RH précise, change et retire ; un ancien écran (motif absent) ne perd rien", async () => {
    const id = await poser(CHEF, "autre", null);
    await changer(RH, id, "type='arret_maladie', motif=''");
    expect(await raison(RH, id)).toEqual({ type: "arret_maladie", motif: null });
    await changer(RH, id, "type='autre', motif=NULL, date_fin='2027-01-13'");
    expect(await raison(RH, id)).toEqual({ type: "arret_maladie", motif: null });
    await changer(RH, id, "type='autre', motif='Deuil'");
    expect(await raison(RH, id)).toEqual({ type: "autre", motif: "Deuil" });
    await changer(RH, id, "type='conges', motif=''");
    expect(await ligne(id)).toMatchObject({ type: "conges", motif: null });
    expect(await enReserve(id)).toBe(0);
  });
  it("la personne lit la sienne ; le connecteur, un compte sans rôle et un autre chef ne lisent rien", async () => {
    const id = await poser(RH, ARRET.type, ARRET.motif);
    for (const qui of [CHEF, AUTRE_CHEF, SANS]) expect(await raison(qui, id)).toBeNull();
    for (const qui of [ADMIN, RH]) expect(await raison(qui, id, "claude")).toBeNull();
    // La fiche est reliée par le serveur : sans compte appelant.
    await db.exec("SELECT set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false)");
    await db.query("UPDATE employes SET profile_id=$1 WHERE id=$2", [SANS, E.nina]);
    expect(await raison(SANS, id)).toEqual(ARRET);
    expect(await raison(SANS, id, "claude")).toBeNull();
  });
  it("la RH ne lit pas la raison d'un intermittent ; l'administrateur, si", async () => {
    const id = await poser(CHEF, ARRET.type, ARRET.motif, E.ines);
    expect(await raison(RH, id)).toBeNull();
    expect(await raison(ADMIN, id)).toEqual(ARRET);
  });
  it("personne n'écrit dans absences_reserve", async () => {
    const id = await poser(RH, ARRET.type, ARRET.motif);
    for (const qui of [ADMIN, RH, CHEF])
      for (const sql of [
        `INSERT INTO absences_reserve(absence_id,type) VALUES ('${id}','conges') RETURNING 1 result`,
        "UPDATE absences_reserve SET motif='x' RETURNING 1 result",
        "DELETE FROM absences_reserve RETURNING 1 result",
      ])
        expect(await appel(qui, sql)).toMatchObject({
          ok: false,
          message: expect.stringMatching(/permission denied/),
        });
    expect(await raison(ADMIN, id)).toEqual(ARRET);
  });
  it("une absence retirée emporte sa raison", async () => {
    const id = await poser(RH, ARRET.type, ARRET.motif);
    expect(await enReserve(id)).toBe(1);
    await ok(CHEF, "DELETE FROM absences WHERE id=$1 RETURNING 1 result", [id]);
    expect(await enReserve(id)).toBe(0);
  });
  it("les heures lisent « maladie », « absent » sans raison, « autre » avec un motif", async () => {
    const codes = () =>
      value<string[]>(
        "SELECT jsonb_agg(code ORDER BY jour) result FROM heures_int_absences('2027-01-11','2027-01-15',$1)",
        [E.nina],
      );
    await db.exec(`INSERT INTO absences(employe_id,date_debut,date_fin,type,motif,valide) VALUES
      ('${E.nina}','2027-01-11','2027-01-11','arret_maladie',NULL,true),
      ('${E.nina}','2027-01-12','2027-01-12','autre',NULL,true),
      ('${E.nina}','2027-01-13','2027-01-13','autre','Deuil',true)`);
    expect(await codes()).toEqual(["maladie", "absent", "autre"]);
    // Les heures prévues, lues par les chefs, ne disent jamais « autre ».
    expect(
      await value<string[]>(
        "SELECT jsonb_agg(code ORDER BY jour) result FROM heures_int_prevu('2027-01-11','2027-01-15',$1)",
        [E.nina],
      ),
    ).toEqual(["maladie", "absent", "absent"]);
  });
  it("la personne dit pourquoi depuis son téléphone : sa réponse remplace « Absent »", async () => {
    await db.query(
      "INSERT INTO absences(employe_id,date_debut,date_fin,type,valide) VALUES ($1,'2027-01-11','2027-01-11','autre',true)",
      [E.nina],
    );
    const prevus = () =>
      value<string[] | null>(
        "SELECT jsonb_agg(code) result FROM heures_int_prevu('2027-01-11','2027-01-11',$1)",
        [E.nina],
      );
    expect(await prevus()).toEqual(["absent"]);
    await telephone(SUR, "0611111111", jetonDe("c"), null);
    expect((await accepter(RH, SUR, E.nina)).ok).toBe(true);
    await ok("", "SELECT heures_public_envoyer($1,$2,$3::jsonb,true,null) result", [jetonDe("c"), "2027-01-11", JSON.stringify([{code: "maladie"}])]);
    const jour = await ok<Lu>(RH, "SELECT heures_equipe_jour('2027-01-11') result");
    expect(jour.lignes.filter((l) => l.employe_id === E.nina).map((l) => l.code)).toEqual(["maladie"]);
    const prochaine = await ok<Lu>(RH, "SELECT heures_equipe_prochaine('2027-01-11') result");
    expect(prochaine.personnes.find((p) => p.employe_id === E.nina)?.jours.find((j) => j.jour === "2027-01-11")?.absence).toBe("absent");
    expect(await prevus()).toEqual(["absent"]);
    expect(await value<string[]>("SELECT jsonb_agg(code) result FROM heures_int_lignes('2027-01-11','2027-01-11',$1)", [E.nina])).toEqual(["maladie"]);
  });
  it("les messages disent un congé, jamais un arrêt ni un motif", async () => {
    await db.exec(`INSERT INTO absences(employe_id,date_debut,date_fin,type,motif,valide) VALUES
      ('${E.nina}','2027-02-01','2027-02-01','arret_maladie','Grippe',false),
      ('${E.nina}','2027-02-08','2027-02-08','conges','Mariage',false)`);
    const { rows } = await db.query<{ message: string }>(
      "SELECT DISTINCT message FROM notifications WHERE type='absence_demandee'",
    );
    const messages = rows.map((r) => r.message).sort();
    expect(messages).toHaveLength(2);
    expect(messages.join(" ")).toContain("une absence (congés)");
    expect(messages.join(" ")).not.toMatch(/arret|maladie|Grippe|Mariage|autre/i);
  });
  it("un chef ne déplace pas une absence sur une autre fiche, la sienne comprise : la raison reste cachée", async () => {
    await db.query(
      "INSERT INTO employes(id,profile_id,prenom,nom,type_contrat) VALUES ($1,$2,'Moi','Chef','CDI')",
      [MA_FICHE, CHEF],
    );
    const avec = await poser(RH, ARRET.type, ARRET.motif);
    const sans = await poser(CHEF, "conges", null);
    for (const id of [avec, sans])
      for (const fiche of [MA_FICHE, E.ines])
        expect(
          await changer(CHEF, id, `employe_id='${fiche}', type='autre', motif=''`),
        ).toMatchObject({
          ok: false,
          message: "Pour changer de personne, retirez cette absence puis posez-en une autre",
        });
    expect(await raison(CHEF, avec)).toBeNull();
    // Sans changer de personne, rien n'est gêné.
    expect((await changer(CHEF, avec, `employe_id='${E.nina}', date_fin='2027-01-13'`)).ok).toBe(true);
    // La RH et l'administrateur corrigent toujours une erreur de personne : la raison suit.
    expect((await changer(RH, avec, `employe_id='${MA_FICHE}', type='autre', motif=NULL`)).ok).toBe(true);
    expect(await raison(ADMIN, avec)).toEqual(ARRET);
  });
  it.each(["ON CONFLICT (id) DO NOTHING", "ON CONFLICT (id) DO UPDATE SET type = EXCLUDED.type"])(
    "un chef n'écrit pas par-dessus une raison qu'il ne lit pas (%s)",
    async (suite) => {
      const id = await poser(RH, ARRET.type, ARRET.motif);
      expect(
        await appel(
          CHEF,
          `INSERT INTO absences(id,employe_id,date_debut,date_fin,type,motif) VALUES ('${id}','${E.nina}','2027-01-11','2027-01-12','conges','x') ${suite} RETURNING 1 result`,
        ),
      ).toMatchObject({ ok: false, message: "Cette absence existe déjà" });
      expect(await raison(ADMIN, id)).toEqual(ARRET);
    },
  );
  it("le correctif ne touche aucune des fonctions de 0230, et sa fonction ne s'appelle pas", async () => {
    expect(reserve.corrige).toEqual(reserve.corps);
    expect(
      await value<boolean>(
        "SELECT has_function_privilege('anon','public.absences_garder_personne()','EXECUTE') OR has_function_privilege('authenticated','public.absences_garder_personne()','EXECUTE') result",
      ),
    ).toBe(false);
  });
  describe("un chef ne relie pas la fiche d'un autre à son compte", () => {
    const relier = (qui: string, quoi: string, fiche = E.nina) =>
      appel(qui, `UPDATE employes SET ${quoi} WHERE id='${fiche}' RETURNING 1 result`);
    const RELIER = "Seul un administrateur relie une fiche à un compte";
    const ADRESSE = "Votre adresse de connexion ne se pose sur une fiche que par la RH ou un administrateur";
    beforeEach(() => {
      ADRESSES[CHEF] = "chef@essai.test";
      ADRESSES[RH] = "rh@essai.test";
    });
    afterEach(() => {
      for (const k of Object.keys(ADRESSES)) delete ADRESSES[k];
    });

    it("ni par le compte, ni par l'adresse, ni en créant une fiche : la raison reste cachée", async () => {
      const id = await poser(RH, ARRET.type, ARRET.motif);
      for (const fiche of [E.nina, E.cPeint])
        expect(await relier(CHEF, `profile_id='${CHEF}'`, fiche)).toMatchObject({
          ok: false,
          message: RELIER,
        });
      expect(await relier(CHEF, "email='Chef@Essai.test'")).toMatchObject({
        ok: false,
        message: ADRESSE,
      });
      for (const [colonne, valeur, message] of [
        ["profile_id", CHEF, RELIER],
        ["email", "chef@essai.test", ADRESSE],
      ])
        expect(
          await appel(
            CHEF,
            `INSERT INTO employes(id,prenom,nom,type_contrat,${colonne}) VALUES ('${u(252)}','Lou','Neuve','CDI','${valeur}') RETURNING 1 result`,
          ),
        ).toMatchObject({ ok: false, message });
      expect(await raison(CHEF, id)).toBeNull();
    });
    it("le reste de la fiche se modifie comme avant, et l'administrateur relie toujours", async () => {
      expect((await relier(CHEF, "nom='Peintre', email='nina@essai.test', profile_id=NULL")).ok).toBe(true);
      expect((await relier(RH, `profile_id='${RH}'`)).ok).toBe(false);
      expect((await relier(RH, "email='rh@essai.test'", E.rh)).ok).toBe(true);
      expect((await relier(ADMIN, `profile_id='${SANS}'`)).ok).toBe(true);
    });
    it("l'invitation et la connexion, sans compte appelant, relient toujours", async () => {
      await db.exec("SELECT set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false)");
      await db.query("UPDATE employes SET profile_id=$1 WHERE id=$2", [SANS, E.nina]);
      expect(await value<string>("SELECT profile_id::text result FROM employes WHERE id=$1", [E.nina])).toBe(SANS);
    });
  });
  it("le connecteur lit « autre » dans le mois, « absent » dans la journée, jamais la raison", async () => {
    await poser(RH, ARRET.type, ARRET.motif);
    const codes = async (qui: string, client?: string) => {
      const r = await appel<{ personnes: { employe_id: string; lignes: { code: string }[] }[] }>(
        qui,
        "SELECT heures_mois_lire('2027-01-01') result",
        [],
        client,
      );
      if (!r.ok) throw new Error(r.message);
      return r.r.personnes.find((p) => p.employe_id === E.nina)?.lignes.map((l) => l.code);
    };
    for (const qui of [ADMIN, RH]) {
      expect(await codes(qui)).toEqual(["maladie", "maladie"]);
      expect(await codes(qui, "claude")).toEqual(["autre", "autre"]);
      const jour = await appel<{ lignes: { employe_id: string; code: string }[] }>(qui, "SELECT heures_equipe_jour('2027-01-11') result", [], "claude");
      if (!jour.ok) throw new Error(jour.message);
      expect(jour.r.lignes.filter((l) => l.employe_id === E.nina).map((l) => l.code)).toEqual(["absent"]);
    }
  });
  it("la suite a les trois empreintes attendues et ne touche aucune autre fonction ni droit", async () => {
    expect(SUITE_RESERVE.corps).toEqual({
      absences_int_code: "10b26ee25688f8ba8f8ddb00599fe77b",
      heures_int_prevu: "54125f06caf8ec1e1f10eb1002f642e5",
      heures_int_lignes: "ddcf065da04aa99643a965ae237b98b2",
    });
    expect(SUITE_RESERVE.apres).toBe(SUITE_RESERVE.avant);
  });
  it("sans raison, le connecteur garde « absent » dans le mois RH", async () => {
    await poser(RH, "autre", null);
    const r = await appel<{ personnes: { employe_id: string; lignes: { code: string }[] }[] }>(RH, "SELECT heures_mois_lire('2027-01-01') result", [], "claude");
    if (!r.ok) throw new Error(r.message);
    expect(r.r.personnes.find((p) => p.employe_id === E.nina)?.lignes.map((l) => l.code)).toEqual(["absent", "absent"]);
  });
  it("la relecture ne change que la lecture du code ; rien de neuf ne s'appelle", async () => {
    expect(reserve.apresRelecture).toBe(reserve.avantRelecture);
    const { absences_int_code: avant, ...reste } = reserve.corrige;
    const { absences_int_code: apres, ...restent } = reserve.relu;
    expect(restent).toEqual(reste);
    expect(apres).not.toBe(avant);
    for (const f of ["employes_garder_compte()", "absences_int_code(uuid,public.absence_type,boolean)"])
      expect(
        await value<boolean>(
          `SELECT has_function_privilege('anon','public.${f}','EXECUTE') OR has_function_privilege('authenticated','public.${f}','EXECUTE') result`,
        ),
      ).toBe(false);
  });
});

describe("Mon planning : les mêmes lignes que les plannings", () => {
  const LUNDI = "2027-01-11";
  const DATES = Array.from({ length: 14 }, (_, i) => `2027-01-${11 + i}`);
  const AUTRE_CHANTIER = u(600),
    CLOS = u(601);
  const T = { montage: u(401), demontage: u(402), nuit: u(403), annulee: u(404), change: u(405), clos: u(406) };
  const SANS_FICHE = u(501),
    AUTRE_SANS = u(502),
    RELIE = u(503);
  const COMPTE = { nina: u(21), ines: u(22), yann: u(23), sans: u(24) };
  const DE = { [E.nina]: COMPTE.nina, [E.ines]: COMPTE.ines, [E.yann]: COMPTE.yann, [E.cPeint]: C_PEINT, [E.cBois]: C_BOIS };

  type M = {
    id: string; atelier?: boolean; type?: string; metier?: string; affaire: { id: string; numero: string };
    debut?: string; fin?: string; lieu?: string; vehicule?: string; responsable?: string; chef?: boolean;
    horaires?: string; acces?: string; contact?: { nom?: string; tel?: string }; consigne?: string;
    referent?: { moi?: boolean; nom?: string }; avec: { nom: string; chef?: boolean; referent?: boolean }[];
  };
  type P = {
    acces: string; code?: string; prenom: string; du: string; au: string;
    jours: { jour: string; absence?: { code: string; demi?: string }; missions: M[] }[];
    etudes: { affaire: { id: string }; du: string; au: string }[];
  };
  const moi = async (employe: string, client?: string) => {
    const r = await appel<P>(DE[employe]!, "SELECT planning_moi() result", [], client);
    if (!r.ok) throw new Error(r.message);
    return r.r;
  };
  const missions = async (employe: string, jour: string) =>
    (await moi(employe)).jours.find((j) => j.jour === jour)!.missions;
  const prevu = async (employe: string, jour: string) =>
    (
      await db.query<{ debut: string; fin: string; lieu: string; etape: string | null }>(
        "SELECT to_char(debut,'HH24:MI') AS debut, to_char(fin,'HH24:MI') AS fin, lieu, etape FROM heures_int_prevu($2,$2,$1) WHERE code IS NULL ORDER BY debut",
        [employe, jour],
      )
    ).rows;

  const affecter = (
    qui: { employe?: string; intervenant?: string },
    jour: string,
    etape: string | null,
    plus: { affaire?: string; chef?: boolean; referent?: boolean; metier?: number; copie?: string } = {},
  ) =>
    value<string>(
      `INSERT INTO assignations(affaire_id,employe_id,dispos_intervenant_id,date,demi_journee,etape_logistique_id,terrain,heures,heure_debut,role_terrain,est_chef_jour,pole_planning,metier_id)
       VALUES ($1,$2,$3,$4,'JOURNEE',$5,true,$6,$7,$8,$9,$10,$11) RETURNING id::text result`,
      [
        plus.affaire ?? SIGNE, qui.employe ?? null, qui.intervenant ?? null, jour, etape, plus.metier ? 0 : 4,
        // La copie prise le jour où la personne a été placée : elle date.
        plus.metier ? null : (plus.copie ?? "09:45"),
        plus.chef ? "chef_equipe" : "equipier", !!plus.referent, plus.metier ? "atelier" : null, plus.metier ?? null,
      ],
    );
  const repondre = (id: string, statut: "confirmee" | "refusee") =>
    db.query(
      "UPDATE assignations SET statut_confirmation=$2, motif_refus=$3, confirmee_le=$4, refusee_le=$5 WHERE id=$1",
      [id, statut, statut === "refusee" ? "Indisponible" : null, statut === "confirmee" ? "2027-01-05T10:00:00Z" : null, statut === "refusee" ? "2027-01-05T10:00:00Z" : null],
    );
  const etape = (id: string, type: string, du: string, au: string, debut: string | null, fin: string | null, affaire = SIGNE) =>
    db.query(
      "INSERT INTO affaire_etapes_logistiques(id,affaire_id,type,date_debut,date_fin,heure_debut,heure_fin) VALUES ($1,$2,$3,$4,$5,$6,$7)",
      [id, affaire, type, du, au, debut, fin],
    );
  const intervenant = (id: string, prenom: string, nom: string, numero: string, jeton: string | null = null) =>
    db.query("INSERT INTO dispos_intervenants(id,prenom,nom,telephone,jeton_hash) VALUES ($1,$2,$3,$4,$5)", [
      id, prenom, nom, numero, jeton ? hash(jeton) : null,
    ]);
  const serveur = () =>
    db.exec("SELECT set_config('request.jwt.claim.sub','',false), set_config('request.jwt.claims','{}',false)");

  beforeEach(async () => {
    await serveur();
    for (const [nom, compte] of Object.entries(COMPTE)) {
      await db.query("INSERT INTO profiles(id,full_name) VALUES ($1,'Compte fictif')", [compte]);
      await db.query("INSERT INTO user_roles(user_id,role) VALUES ($1,'employe')", [compte]);
      if (nom !== "sans")
        await db.query("UPDATE employes SET profile_id=$1 WHERE id=$2", [compte, E[nom as "nina"]]);
    }
    await db.exec(`INSERT INTO affaires(id,numero,nom,phase,statut,lieu,code_acces,acces_livraison,consignes_tenue,contact_site_nom,contact_site_tel) VALUES
        ('${AUTRE_CHANTIER}','7015','Vitrine fictive','signe','en_cours','2 rue du Banc','4812','Par la cour','Chaussures de sécurité','Paul Gardien','06 99 00 00 01'),
        ('${CLOS}','7016','Clos fictif','signe','en_cours',NULL,NULL,NULL,NULL,NULL,NULL);
      INSERT INTO vehicules(id,nom) VALUES ('${u(700)}','Master 12');
      INSERT INTO lieux(type,adresse_complete) VALUES ('atelier','1 rue de l''Atelier')`);
    await etape(T.montage, "montage", "2027-01-12", "2027-01-12", "07:30", "17:00");
    await etape(T.demontage, "demontage", "2027-01-13", "2027-01-15", "08:00", "16:00", AUTRE_CHANTIER);
    await etape(T.nuit, "rotation", "2027-01-18", "2027-01-18", "20:00", "02:00");
    await etape(T.annulee, "montage", "2027-01-19", "2027-01-19", "07:00", "15:00");
    await etape(T.change, "permanence", "2027-01-20", "2027-01-20", "09:00", "17:00");
    await db.query(
      "UPDATE affaire_etapes_logistiques SET lieu_libre='Hall 3', vehicule_id=$2, responsable='Marc', commentaire_equipe='Badge à l''accueil', note='NOTE INTERNE 4 500 €' WHERE id=$1",
      [T.montage, u(700)],
    );
    await db.query("UPDATE affaire_etapes_logistiques SET immatriculation_libre='AB-123-CD' WHERE id=$1", [T.demontage]);
    await intervenant(SANS_FICHE, "Sami", "Dehors", "0655555555");
    await intervenant(AUTRE_SANS, "Lola", "Passage", "0666666666");

    // Montage : une équipe, un chef, un référent, quelqu'un sans fiche.
    await affecter({ employe: E.nina }, "2027-01-12", T.montage, { referent: true });
    await affecter({ employe: E.ines }, "2027-01-12", T.montage, { chef: true });
    await affecter({ intervenant: SANS_FICHE }, "2027-01-12", T.montage);
    // Démontage sur trois jours, avec un refus le deuxième.
    for (const jour of ["2027-01-13", "2027-01-14", "2027-01-15"]) {
      await affecter({ employe: E.nina }, jour, T.demontage, { affaire: AUTRE_CHANTIER });
      const y = await affecter({ employe: E.yann }, jour, T.demontage, { affaire: AUTRE_CHANTIER, chef: true });
      if (jour === "2027-01-14") await repondre(y, "refusee");
    }
    await affecter({ employe: E.nina }, "2027-01-18", T.nuit);
    await affecter({ intervenant: SANS_FICHE }, "2027-01-18", T.nuit, { chef: true });
    await affecter({ employe: E.nina }, "2027-01-19", T.annulee);
    await affecter({ employe: E.ines }, "2027-01-20", T.change);
    await affecter({ employe: E.yann }, "2027-01-20", T.change);
    // Atelier : deux métiers, quelqu'un sans fiche.
    await affecter({ employe: E.nina }, "2027-01-21", null, { metier: 3 });
    await affecter({ employe: E.cPeint }, "2027-01-21", null, { metier: 3 });
    await affecter({ intervenant: AUTRE_SANS }, "2027-01-21", null, { metier: 3 });
    await affecter({ employe: E.cBois }, "2027-01-21", null, { metier: 1 });
    await affecter({ employe: E.ines }, "2027-01-22", null, { metier: 1 });
    // L'étape change après les affectations.
    await db.query("UPDATE affaire_etapes_logistiques SET heure_debut='06:00', heure_fin='14:00' WHERE id=$1", [T.change]);
    await db.query("UPDATE affaire_etapes_logistiques SET statut='annule' WHERE id=$1", [T.annulee]);
  });

  it("les dix empreintes attendues ; aucune autre fonction ni aucun droit ancien ne change", async () => {
    expect(monPlanning.corps).toEqual(PLANNING_CORPS);
    expect(monPlanning.apres).toEqual(monPlanning.avant);
  });

  it("Planning logistique et Planning atelier : mêmes missions, même équipe, pour chaque personne et chaque jour", async () => {
    type Equipe = { nom: string; prenom: string };
    const semaine = await ok<any>(ADMIN, "SELECT planning_terrain_semaine($1::date, $1::date + 13) result", [LUNDI]);
    const atelier = await ok<any>(ADMIN, "SELECT planning_atelier_personnes_lire($1::date, $1::date + 13) result", [LUNDI]);
    // Un refus ne compte pas dans « Mon planning » (le planning logistique, lui, garde la personne avec sa réponse).
    const affectations = semaine.affectations
      .filter((a: any) => a.confirmation !== "refusee")
      .map((a: any) => ({ ...a, confirmation: a.confirmation }));
    const lignes = semaineParPersonne(DATES, semaine.etapes, affectations, semaine.references.personnes);
    const nomDe = (p: Equipe) => `${p.prenom} ${p.nom}`;
    const hhmm = (h: string | null) => h?.slice(0, 5);
    const libelles = new Map(
      (await db.query<{ id: number; libelle: string }>("SELECT id, libelle FROM metiers")).rows.map((r) => [r.id, r.libelle]),
    );
    let terrainVus = 0,
      atelierVus = 0;
    for (const employe of [E.nina, E.ines, E.yann, E.cPeint, E.cBois]) {
      const p = await moi(employe);
      expect(p.jours.map((j) => j.jour)).toEqual(DATES);
      const ligne = lignes.find((l) => l.personne.origine === "employe" && l.personne.id === employe);
      for (const [i, jour] of DATES.entries()) {
        const attendu = (ligne?.jours[i] ?? []).map((c: any) => ({
          id: c.etape.id,
          type: c.etape.type,
          debut: hhmm(c.etape.heure),
          fin: hhmm(c.etape.heure_fin),
          lieu: c.etape.lieu ?? undefined,
          vehicule: c.etape.vehicule ?? undefined,
          responsable: c.etape.responsable ?? undefined,
          chef: c.chef,
          equipe: affectations
            .filter((a: any) => a.etape_id === c.etape.id && a.date === jour && a.employe_id !== employe)
            .map((a: any) => nomDe(semaine.references.personnes.find((q: any) => (q.origine === "employe" ? a.employe_id === q.id : a.dispos_intervenant_id === q.id))))
            .sort(),
        }));
        const lu = p.jours[i]!.missions.filter((m) => !m.atelier).map((m) => ({
          id: m.id, type: m.type, debut: m.debut, fin: m.fin, lieu: m.lieu, vehicule: m.vehicule, responsable: m.responsable,
          chef: !!m.chef, equipe: m.avec.map((a) => a.nom).sort(),
        }));
        expect([employe, jour, lu]).toEqual([employe, jour, attendu]);
        terrainVus += lu.length;

        const presences = atelier.presences.filter((a: any) => a.date === jour);
        const attenduAtelier = presences
          .filter((a: any) => a.employe_id === employe)
          .map((a: any) => ({
            affaire: a.affaire_id,
            metier: libelles.get(a.metier_id),
            equipe: presences
              .filter((b: any) => b.affaire_id === a.affaire_id && b.metier_id === a.metier_id && b.employe_id !== employe)
              .map((b: any) => nomDe(atelier.personnes.find((q: any) => q.id === (b.employe_id ?? b.dispos_intervenant_id))))
              .sort(),
          }));
        const luAtelier = p.jours[i]!.missions.filter((m) => m.atelier).map((m) => ({
          affaire: m.affaire.id, metier: m.metier, equipe: m.avec.map((a) => a.nom).sort(),
        }));
        expect([employe, jour, luAtelier]).toEqual([employe, jour, attenduAtelier]);
        atelierVus += luAtelier.length;
      }
    }
    // La comparaison porte bien sur quelque chose : montage, démontage (un jour refusé), nuit, étape changée, atelier.
    // Nina 5, Inès 2, Yann 3 sur le terrain ; une case d'atelier pour chacun des quatre.
    expect([terrainVus, atelierVus]).toEqual([10, 4]);
    expect((await missions(E.yann, "2027-01-14"))).toEqual([]);
    expect(await missions(E.nina, "2027-01-19")).toEqual([]);
    expect((await missions(E.nina, "2027-01-18"))[0]).toMatchObject({ debut: "20:00", fin: "02:00" });
    expect((await missions(E.ines, "2027-01-20"))[0]).toMatchObject({ debut: "06:00", fin: "14:00" });
  });

  it("ce qui se lit : lieu, accès, contact, consigne, chef et référent ; ni note interne, ni montant, ni téléphone d'un collègue", async () => {
    const [m] = await missions(E.nina, "2027-01-12");
    expect(m).toMatchObject({ lieu: "Hall 3", vehicule: "Master 12", responsable: "Marc", consigne: "Badge à l'accueil", referent: { moi: true } });
    expect(m!.avec).toEqual([{ nom: "Inès Inventée", chef: true }, { nom: "Sami Dehors" }]);
    const [d] = await missions(E.nina, "2027-01-13");
    expect(d).toMatchObject({ lieu: "2 rue du Banc", acces: "Par la cour · code 4812", contact: { nom: "Paul Gardien", tel: "06 99 00 00 01" }, vehicule: "AB-123-CD" });
    expect((await missions(E.ines, "2027-01-12"))[0]!.avec).toContainEqual({ nom: "Nina Peintre", referent: true });
    const tout = JSON.stringify(await moi(E.nina));
    expect(tout).not.toMatch(/NOTE INTERNE|4 500|€|0655555555|0666666666|611111111|11 11 11|montant|taux|heures_prevues/);
  });

  it("une étape dont l'heure change, qui se déplace ou s'annule : « Mon planning » et « Mes heures » suivent aussitôt", async () => {
    const lire = async (jour: string) => [
      (await missions(E.nina, jour)).map((m) => `${m.debut}-${m.fin}`),
      (await prevu(E.nina, jour)).map((l) => `${l.debut}-${l.fin}`),
    ];
    // La copie (9 h 45) ne compte plus.
    expect(await lire("2027-01-12")).toEqual([["07:30-17:00"], ["07:30-17:00"]]);
    await db.query("UPDATE affaire_etapes_logistiques SET heure_debut='05:00', heure_fin='13:00' WHERE id=$1", [T.montage]);
    expect(await lire("2027-01-12")).toEqual([["05:00-13:00"], ["05:00-13:00"]]);
    await db.query("UPDATE affaire_etapes_logistiques SET date_debut='2027-01-23', date_fin='2027-01-23' WHERE id=$1", [T.montage]);
    expect(await lire("2027-01-12")).toEqual([[], []]);
    expect(await lire("2027-01-23")).toEqual([["05:00-13:00"], ["05:00-13:00"]]);
    await db.query("UPDATE affaire_etapes_logistiques SET statut='annule' WHERE id=$1", [T.montage]);
    expect(await lire("2027-01-23")).toEqual([[], []]);
    // Une nuit : la même journée des deux côtés.
    expect(await lire("2027-01-18")).toEqual([["20:00-02:00"], ["20:00-02:00"]]);
    // Sans heure à l'étape : « à confirmer » au planning, journée supposée de 8 h à 17 h dans les heures.
    await db.query("UPDATE affaire_etapes_logistiques SET heure_debut=NULL, heure_fin=NULL WHERE id=$1", [T.change]);
    expect((await missions(E.ines, "2027-01-20"))[0]).not.toHaveProperty("debut");
    expect(await prevu(E.ines, "2027-01-20")).toMatchObject([{ debut: "08:00", fin: "17:00" }]);
  });

  it("les plans du bureau d'études : les périodes de la personne, si ce planning l'affiche", async () => {
    await db.query(
      "INSERT INTO affaire_roles(affaire_id,role,employe_id,date_debut,date_fin) VALUES ($1,'concepteur',$2,'2027-01-13','2027-01-15'),($3,'concepteur',$2,'2027-03-01','2027-03-02')",
      [SIGNE, E.nina, AUTRE_CHANTIER],
    );
    expect((await moi(E.nina)).etudes).toEqual([]);
    await db.query("INSERT INTO role_referents(employe_id,role,visible_planning_be) VALUES ($1,'concepteur',true)", [E.nina]);
    expect((await moi(E.nina)).etudes).toMatchObject([{ affaire: { id: SIGNE }, du: "2027-01-13", au: "2027-01-15" }]);
    await db.query("UPDATE affaires SET statut='termine' WHERE id=$1", [SIGNE]);
    expect((await moi(E.nina)).etudes).toEqual([]);
  });

  describe("les portes", () => {
    const porte = (jeton: string) => ok<P>("", "SELECT planning_public_moi($1) result", [jeton]);
    it("jeton inconnu, téléphone en attente, puis accepté", async () => {
      expect(await porte(jetonDe("9"))).toEqual({ acces: "session" });
      await telephone(SUR, "0611111111", jetonDe("c"), null);
      const avant = await porte(jetonDe("c"));
      expect(["a_demander", "ferme"]).toContain(avant.acces);
      expect(avant).not.toHaveProperty("jours");
      await db.query("INSERT INTO heures_telephones(intervenant_id,jeton_hash,statut) VALUES ($1,$2,'demande')", [SUR, hash(jetonDe("c"))]);
      const attente = await porte(jetonDe("c"));
      expect(Object.keys(attente).sort()).toEqual(["acces", "code"]);
      expect(attente.acces).toBe("en_attente");
      expect((await accepter(RH, SUR, E.nina)).ok).toBe(true);
      const ouvert = await porte(jetonDe("c"));
      expect(ouvert).toMatchObject({ acces: "ouvert", prenom: "Nina", du: LUNDI, au: "2027-01-24" });
      expect(ouvert.jours).toEqual((await moi(E.nina)).jours);
    });
    it("compte sans fiche, compte désactivé, anonyme", async () => {
      expect(await ok(COMPTE.sans, "SELECT planning_moi() result")).toEqual({ acces: "sans_fiche" });
      await db.query("UPDATE user_roles SET status='desactive' WHERE user_id=$1", [COMPTE.nina]);
      expect(await refus(COMPTE.nina, "SELECT planning_moi() result")).toContain("Accès refusé");
      expect(await refus("", "SELECT planning_moi() result")).toContain("permission denied");
    });
    it("seules les deux portes s'appellent", async () => {
      const droits = await db.query<{ nom: string; anon: boolean; connecte: boolean }>(
        `SELECT proname AS nom, has_function_privilege('anon', oid, 'EXECUTE') AS anon, has_function_privilege('authenticated', oid, 'EXECUTE') AS connecte
         FROM pg_proc WHERE pronamespace='public'::regnamespace AND proname IN (${PLANNING_NEUVES.map((n) => `'${n}'`).join(",")}) ORDER BY proname`,
      );
      expect(droits.rows).toHaveLength(6);
      expect(droits.rows.filter((r) => r.anon).map((r) => r.nom)).toEqual(["planning_public_moi"]);
      expect(droits.rows.filter((r) => r.connecte).map((r) => r.nom)).toEqual(["planning_moi", "planning_public_moi"]);
      for (const qui of ["", COMPTE.nina])
        for (const sql of [
          `SELECT planning_int_moi('${E.ines}') result`,
          `SELECT count(*) result FROM planning_int_affectations('2027-01-11','2027-01-24')`,
          `SELECT planning_int_rattacher('${SANS_FICHE}','${E.ines}') result`,
        ])
          expect(await refus(qui, sql)).toContain("permission denied");
    });
  });

  describe("planifié depuis les dispos, puis relié à sa fiche", () => {
    const lignes = async (intervenantId: string) =>
      (
        await db.query<Record<string, unknown>>(
          `SELECT date::text AS jour, affaire_id, employe_id, dispos_intervenant_id, statut_confirmation::text AS reponse, confirmee_le IS NOT NULL AS confirmee, motif_refus, provenance_terrain AS provenance
           FROM assignations WHERE dispos_intervenant_id=$1 OR provenance_terrain->>'dispos_intervenant_id'=$1::text ORDER BY date, affaire_id`,
          [intervenantId],
        )
      ).rows;
    const total = () => value<number>("SELECT count(*)::int result FROM assignations");
    /** Trois jours : confirmé, refusé, sur un chantier clos ensuite. */
    const planifier = async (id: string) => {
      const a = await affecter({ intervenant: id }, "2027-01-23", null);
      const b = await affecter({ intervenant: id }, "2027-01-24", null);
      await affecter({ intervenant: id }, "2027-01-12", null, { affaire: CLOS });
      await repondre(a, "confirmee");
      await repondre(b, "refusee");
      await db.query("UPDATE affaires SET statut='termine' WHERE id=$1", [CLOS]);
    };
    const verifier = async (id: string, employe: string) => {
      expect(await lignes(id)).toMatchObject([
        { jour: "2027-01-12", affaire_id: CLOS, employe_id: null, dispos_intervenant_id: id },
        { jour: "2027-01-23", employe_id: employe, dispos_intervenant_id: null, reponse: "confirmee", confirmee: true, provenance: { dispos_intervenant_id: id } },
        { jour: "2027-01-24", employe_id: employe, dispos_intervenant_id: null, reponse: "refusee", motif_refus: "Indisponible", provenance: { dispos_intervenant_id: id } },
      ]);
    };

    it.each([
      ["permanent", E.nina],
      ["intérimaire : la réponse donnée n'est pas remise à zéro", E.ines],
    ])("« Relier » dans la Qualité (%s)", async (_, employe) => {
      await intervenant(RELIE, "Rita", "Relais", "0677777777");
      await planifier(RELIE);
      const avant = await total();
      await ok(ADMIN, "SELECT to_jsonb(qualite_relier_dispos($1,$2)) result", [RELIE, employe]);
      await verifier(RELIE, employe);
      expect(await total()).toBe(avant);
      // Planning logistique affiche la fiche, plus « À vérifier ».
      const s = await ok<any>(ADMIN, "SELECT planning_terrain_semaine('2027-01-23','2027-01-24') result");
      expect(s.affectations.map((a: any) => a.employe_id)).toEqual([employe, employe]);
    });
    it("un téléphone accepté (première fiche)", async () => {
      await telephone(SUR, "0611111111", jetonDe("c"), null);
      await planifier(SUR);
      const avant = await total();
      expect((await accepter(RH, SUR, E.nina)).ok).toBe(true);
      await verifier(SUR, E.nina);
      expect(await total()).toBe(avant);
      expect((await missions(E.nina, "2027-01-23"))).toHaveLength(1);
      expect(await prevu(E.nina, "2027-01-23")).toHaveLength(1);
    });
    it("un téléphone accepté quand la fiche avait un ancien numéro : le planning suit la personne", async () => {
      await telephone(ANCIEN, "0611111111", jetonDe("a"), E.nina);
      await telephone(NOUVEAU, "0622222222", jetonDe("b"), null);
      await planifier(NOUVEAU);
      const avant = await total();
      expect((await accepter(RH, NOUVEAU, E.nina)).ok).toBe(true);
      await verifier(NOUVEAU, E.nina);
      expect(await total()).toBe(avant);
    });
    it("déjà placée avec sa fiche sur le même travail : pas de doublon, rien n'est supprimé", async () => {
      await intervenant(RELIE, "Rita", "Relais", "0677777777");
      await affecter({ intervenant: RELIE }, "2027-01-12", T.montage);
      const avant = await total();
      await ok(ADMIN, "SELECT to_jsonb(qualite_relier_dispos($1,$2)) result", [RELIE, E.nina]);
      expect(await lignes(RELIE)).toMatchObject([{ employe_id: null, dispos_intervenant_id: RELIE }]);
      expect(await total()).toBe(avant);
      expect(await missions(E.nina, "2027-01-12")).toHaveLength(1);
      expect(await prevu(E.nina, "2027-01-12")).toHaveLength(1);
    });
    it("reliée avant ce lot : « Mon planning » et « Mes heures » la suivent sans toucher aux lignes", async () => {
      await db.query("INSERT INTO dispos_intervenants(id,prenom,nom,telephone,employe_id) VALUES ($1,'Rita','Relais','0677777777',$2)", [RELIE, E.cBois]);
      await affecter({ intervenant: RELIE }, "2027-01-23", null);
      expect(await missions(E.cBois, "2027-01-23")).toHaveLength(1);
      expect(await prevu(E.cBois, "2027-01-23")).toHaveLength(1);
      expect(await lignes(RELIE)).toMatchObject([{ employe_id: null, dispos_intervenant_id: RELIE }]);
    });
  });

  it("« Semaine prochaine » nomme aussi la personne sans fiche", async () => {
    const r = await ok<any>(RH, "SELECT heures_equipe_prochaine('2027-01-18') result");
    expect(r.besoins.find((b: any) => b.etape_id === T.nuit).prevus).toEqual([
      { employe_id: null, personne: "Sami Dehors" },
      { employe_id: E.nina, personne: "Nina Peintre" },
    ]);
  });

  it("par le connecteur : la même page, un arrêt maladie n'est qu'« absent »", async () => {
    await serveur();
    await db.query("INSERT INTO absences(employe_id,date_debut,date_fin,type,motif,valide) VALUES ($1,'2027-01-22','2027-01-22','arret_maladie','Grippe',true)", [E.nina]);
    const jour = (p: P) => p.jours.find((j) => j.jour === "2027-01-22")!;
    expect(jour(await moi(E.nina)).absence).toEqual({ code: "maladie" });
    const connecteur = await moi(E.nina, "claude");
    expect(jour(connecteur).absence).toEqual({ code: "absent" });
    const vue = await appel<P>(COMPTE.nina, "SELECT mcp_heures_suivi('mon_planning') result", [], "claude");
    if (!vue.ok) throw new Error(vue.message);
    expect(vue.r.jours).toEqual(connecteur.jours);
    expect(JSON.stringify(vue.r)).not.toMatch(/maladie|Grippe|arret/);
  });

  // ─── Lot 2.33 « Mon planning répond » : la proposition exacte, appliquée puis annulée à chaque essai. Données inventées. ───
  describe("Mon planning répond (proposition 2.33)", () => {
    const SQL = lire("docs/propositions/planning-repond-a-approuver.sql");
    const RETOUR = SQL.split("\n").filter((l) => l.startsWith("--RETOUR ")).map((l) => l.slice(9)).join("\n");
    const CLE = (n: number) => u(900 + n);
    const PHOTO = `SELECT jsonb_build_object(
      'fonctions', (SELECT jsonb_agg(p.oid::regprocedure::text || ' ' || md5(p.prosrc) || ' ' || coalesce(p.proacl::text,'') ORDER BY p.oid::regprocedure::text) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace),
      'tables', (SELECT jsonb_agg(c.relname ORDER BY c.relname) FROM pg_class c WHERE c.relnamespace='public'::regnamespace),
      'declencheurs', (SELECT jsonb_agg(t.tgname ORDER BY t.tgname) FROM pg_trigger t WHERE NOT t.tgisinternal),
      'droits', (SELECT jsonb_agg(c.role::text || c.capability ORDER BY c.role::text, c.capability) FROM role_capabilities c)) result`;

    beforeAll(async () => {
      for (const v of ["mission_probleme", "absence_demandee", "absence_validee", "system"])
        await db.exec(`ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS '${v}'`);
      // Les colonnes réelles de la matrice des droits, que le banc n'avait qu'en partie.
      await db.exec(`CREATE TABLE IF NOT EXISTS public.capabilities(key text);
        ALTER TABLE public.capabilities ADD COLUMN IF NOT EXISTS label text, ADD COLUMN IF NOT EXISTS description text, ADD COLUMN IF NOT EXISTS category text, ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
        CREATE UNIQUE INDEX IF NOT EXISTS banc_capabilities_cle ON public.capabilities(key);
        CREATE UNIQUE INDEX IF NOT EXISTS banc_role_capabilities_cle ON public.role_capabilities(role, capability);
        ALTER TABLE public.assignations ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
        ALTER TABLE public.absences ADD COLUMN IF NOT EXISTS created_by uuid`);
    });
    let avant: unknown;
    beforeEach(async () => {
      await serveur();
      await db.exec(`INSERT INTO role_capabilities(role,capability,granted,scope) VALUES ('admin','logistique.etape.edit',true,'all'),('admin','api.mcp',true,'all'),('admin','api.mcp.write',true,'all'),('employe','api.mcp',true,'all'),('employe','api.mcp.write',true,'all') ON CONFLICT DO NOTHING`);
      avant = await value(PHOTO);
      await db.exec(SQL);
      // « L'étape a commencé » se lit à l'horloge du banc, comme le reste.
      const def = await value<string>("SELECT pg_get_functiondef('public.repond_int_commence(date,time)'::regprocedure) result");
      expect(def).toContain("now()");
      await db.exec(def.replaceAll("now()", "public.banc_maintenant()"));
    });

    type Page = {
      acces: string; erreur?: string; mode: string; conge: boolean;
      changements: { genre: string; numero: string; avant: any; apres: any }[];
      etapes: Record<string, { etat?: string; mot?: string; commence?: boolean }>;
      demandes: { id: string; statut: string; reponse_mot?: string; du: string; au: string }[];
    };
    const page = async (employe: string) => ok<Page>(DE[employe]!, "SELECT repond_moi_lire() result");
    const vu = async (employe: string, changements: unknown, cle: string | null = null) =>
      ok<Page>(DE[employe]!, "SELECT repond_moi_vu($1::jsonb,$2) result", [JSON.stringify(changements), cle]);
    const repondreA = (employe: string, etapeId: string, reponse: string, mot: string | null = null) =>
      ok<Page>(DE[employe]!, "SELECT repond_moi_repondre($1,$2,$3) result", [etapeId, reponse, mot]);
    const conge = (employe: string, du: string | null, au: string | null, demi: string | null = null, type = "conges", cle: string | null = null, mot: string | null = null) =>
      ok<Page>(DE[employe]!, "SELECT repond_moi_conge($1,$2,$3,$4,$5,$6) result", [du, au, demi, type, mot, cle]);
    const aTraiter = (qui: string) => ok<any[]>(qui, "SELECT repond_conges_a_traiter() result");
    const decider = (qui: string, id: string, oui: boolean, mot: string | null = null) =>
      appel<any[]>(qui, "SELECT repond_conge_decider($1,$2,$3) result", [id, oui, mot]);
    const bureau = (qui: string, ids: string[]) => ok<Record<string, any>>(qui, "SELECT repond_etapes($1::uuid[]) result", [`{${ids.join(",")}}`]);
    const resume = (p: Page) =>
      p.changements.map((c) => `${c.genre} ${c.numero} ${c.avant ? `${c.avant.jour} ${c.avant.debut}` : "-"} > ${c.apres ? `${c.apres.jour} ${c.apres.debut}` : "-"}`);
    const changerEtape = async (id: string, sets: string) => {
      await serveur();
      await db.exec(`UPDATE affaire_etapes_logistiques SET ${sets} WHERE id='${id}'`);
    };
    const notifs = async () =>
      (await db.query<{ user_id: string; titre: string; message: string; lien: string }>("SELECT user_id,titre,message,lien FROM notifications WHERE titre IN ('Ne peut pas venir','Souci signalé','Demande de congé','Congé accepté','Congé refusé') ORDER BY created_at")).rows;
    const absences = async () => Number(await value("SELECT count(*) result FROM absences"));

    it("les tables sont fermées, les droits donnés fonction par fonction", async () => {
      await serveur();
      const ouvertes = await db.query<{ t: string }>(
        `SELECT t FROM unnest(ARRAY['repond_secret','repond_personnes','repond_vu','repond_reponses','repond_etapes_bougees','repond_conges']) t, unnest(ARRAY['anon','authenticated','service_role']) r WHERE has_table_privilege(r, 'public.'||t, 'SELECT,INSERT,UPDATE,DELETE')`,
      );
      expect(ouvertes.rows).toEqual([]);
      const d = (await db.query<{ nom: string; anon: boolean; connecte: boolean }>(
        `SELECT proname nom, has_function_privilege('anon', oid, 'EXECUTE') anon, has_function_privilege('authenticated', oid, 'EXECUTE') connecte FROM pg_proc WHERE pronamespace='public'::regnamespace AND (proname LIKE 'repond\\_%' OR proname LIKE 'mcp\\_repond%' OR proname LIKE 'planning_int_moi%') ORDER BY proname`,
      )).rows;
      expect(d.filter((r) => r.anon).map((r) => r.nom)).toEqual(["repond_tel_conge", "repond_tel_lire", "repond_tel_repondre", "repond_tel_retirer", "repond_tel_vu"]);
      expect(d.filter((r) => r.connecte && !r.anon).map((r) => r.nom)).toEqual([
        "mcp_repond_apercu", "mcp_repond_confirmer", "mcp_repond_lire", "repond_conge_decider", "repond_conges_a_traiter", "repond_etapes",
        "repond_moi_conge", "repond_moi_lire", "repond_moi_repondre", "repond_moi_retirer", "repond_moi_vu", "repond_pret",
      ]);
    });

    it("retour en arrière : la base redevient à l'identique, « repond » disparaît de « Mon planning »", async () => {
      expect((await moi(E.nina) as P & { repond?: boolean }).repond).toBe(true);
      await serveur();
      await db.exec(RETOUR);
      expect((await moi(E.nina) as P & { repond?: boolean }).repond).toBeUndefined();
      await serveur();
      expect(await value(PHOTO)).toEqual(avant);
    });

    it("la première ouverture n'annonce rien ; un changement puis le retour à l'état d'origine non plus", async () => {
      expect((await page(E.nina)).changements).toEqual([]);
      await changerEtape(T.demontage, "heure_debut='10:30'");
      expect(resume(await page(E.nina))).toEqual([
        "change 7015 2027-01-13 08:00 > 2027-01-13 10:30",
        "change 7015 2027-01-14 08:00 > 2027-01-14 10:30",
        "change 7015 2027-01-15 08:00 > 2027-01-15 10:30",
      ]);
      await changerEtape(T.demontage, "heure_debut='08:00'");
      expect((await page(E.nina)).changements).toEqual([]);
      // Un détail qui ne se voit pas dans la liste (consigne, contact) ne s'annonce pas.
      await changerEtape(T.montage, "commentaire_equipe='Autre badge'");
      expect((await page(E.nina)).changements).toEqual([]);
    });

    it("« J'ai vu » note ce qui était affiché ; un envoi répété ne recommence rien", async () => {
      await page(E.nina);
      await changerEtape(T.change, "id=id");
      await changerEtape(T.nuit, "heure_debut='21:00'");
      const affiche = (await page(E.nina)).changements;
      expect(affiche).toHaveLength(1);
      // Entre l'affichage et l'envoi (hors ligne), l'heure bouge encore : le nouveau changement reste annoncé.
      await changerEtape(T.nuit, "heure_debut='22:00'");
      expect(resume(await vu(E.nina, affiche, CLE(1)))).toEqual(["change 7014 2027-01-18 21:00 > 2027-01-18 22:00"]);
      const suite = (await page(E.nina)).changements;
      expect((await vu(E.nina, suite, CLE(2))).changements).toEqual([]);
      await changerEtape(T.nuit, "heure_debut='23:00'");
      await vu(E.nina, (await page(E.nina)).changements, CLE(3));
      // Le premier envoi, rejoué, ne remet rien en arrière.
      expect((await vu(E.nina, affiche, CLE(1))).changements).toEqual([]);
    });

    it("un « J'ai vu » inventé ne fait pas lire un chantier où la personne n'est pas", async () => {
      await page(E.nina);
      const faux = [{ genre: "nouveau", avant: null, apres: { jour: "2027-01-13", cle: "inventee", affaire_id: CLOS } }];
      expect((await vu(E.nina, faux, CLE(7))).erreur).toBe("Envoi illisible");
      expect(JSON.stringify(await page(E.nina))).not.toContain("Clos fictif");
      // Une ligne authentique retouchée est refusée aussi.
      await changerEtape(T.nuit, "heure_debut='21:00'");
      const affiche = (await page(E.nina)).changements;
      const retouche = [{ ...affiche[0]!, apres: { ...affiche[0]!.apres, affaire_id: CLOS } }];
      expect((await vu(E.nina, retouche, CLE(8))).erreur).toBe("Envoi illisible");
      // La vraie part même si l'affectation a disparu entre l'affichage et l'envoi (hors ligne).
      await serveur();
      await db.query("DELETE FROM assignations WHERE employe_id=$1 AND etape_logistique_id=$2", [E.nina, T.nuit]);
      expect(resume(await vu(E.nina, affiche, CLE(9)))).toEqual(["retire 7014 2027-01-18 21:00 > -"]);
    });

    it("placé, retiré, un jour sur deux qui bouge, changement de chantier le même jour, étape annulée", async () => {
      await page(E.nina);
      await affecter({ employe: E.nina }, "2027-01-20", T.change);
      expect(resume(await page(E.nina))).toEqual(["nouveau 7014 - > 2027-01-20 06:00"]);
      await vu(E.nina, (await page(E.nina)).changements);
      // Le 14 passe au 16 : la même étape, un autre jour.
      await serveur();
      await db.query("UPDATE assignations SET date='2027-01-16' WHERE employe_id=$1 AND etape_logistique_id=$2 AND date='2027-01-14'", [E.nina, T.demontage]);
      expect(resume(await page(E.nina))).toEqual(["change 7015 2027-01-14 08:00 > 2027-01-16 08:00"]);
      await vu(E.nina, (await page(E.nina)).changements);
      // Déplacée d'un chantier à un autre le même jour.
      await serveur();
      await db.query("UPDATE assignations SET etape_logistique_id=$3, affaire_id=$4 WHERE employe_id=$1 AND date=$2", [E.nina, "2027-01-20", T.demontage, AUTRE_CHANTIER]);
      expect(resume(await page(E.nina))).toEqual(["retire 7014 2027-01-20 06:00 > -", "nouveau 7015 - > 2027-01-20 08:00"]);
      await vu(E.nina, (await page(E.nina)).changements);
      await changerEtape(T.nuit, "statut='annule'");
      expect(resume(await page(E.nina))).toEqual(["retire 7014 2027-01-18 20:00 > -"]);
    });

    it("au-delà de quatorze jours : rien n'est annoncé en entrant dans la fenêtre, sauf ce qui a été ajouté depuis", async () => {
      await serveur();
      await etape(u(420), "montage", "2027-02-01", "2027-02-01", "08:00", "17:00");
      await etape(u(421), "montage", "2027-02-02", "2027-02-02", "08:00", "17:00");
      await affecter({ employe: E.nina }, "2027-02-01", u(420));
      await page(E.nina);
      await affecter({ employe: E.nina }, "2027-02-02", u(421));
      expect((await page(E.nina)).changements).toEqual([]);
      await heureDeParis("2027-01-21 09:00:00");
      expect(resume(await page(E.nina))).toEqual(["nouveau 7014 - > 2027-02-02 08:00"]);
    });

    it("une nuit qui passe minuit ne s'annonce pas retirée le lendemain", async () => {
      await page(E.nina);
      await heureDeParis("2027-01-19 01:00:00");
      expect((await page(E.nina)).changements).toEqual([]);
    });

    it("« Je viens » : intermittent seulement, avant le début ; l'étape qui change redemande la réponse", async () => {
      const p = await page(E.ines);
      expect(p.mode).toBe("reponse");
      expect((await repondreA(E.ines, T.change, "oui")).etapes[T.change]).toEqual({ etat: "oui", commence: false });
      await changerEtape(T.change, "commentaire_equipe='Autre'");
      expect((await page(E.ines)).etapes[T.change]!.etat).toBe("oui");
      await changerEtape(T.change, "lieu_libre='Quai B'");
      expect((await page(E.ines)).etapes[T.change]!.etat).toBe("a_redemander");
      await repondreA(E.ines, T.change, "oui");
      await changerEtape(T.change, "heure_debut='07:00'");
      expect((await page(E.ines)).etapes[T.change]!.etat).toBe("a_redemander");
      await changerEtape(T.change, "date_debut='2027-01-25', date_fin='2027-01-25'");
      expect((await page(E.ines)).etapes[T.change]!.etat).toBe("a_redemander");
      expect((await repondreA(E.ines, T.montage, "non")).erreur).toBe("L'étape a commencé : appelle ton chef.");
      expect((await repondreA(E.ines, T.nuit, "oui")).erreur).toBe("Tu n'es pas (ou plus) placé sur cette étape.");
      expect((await repondreA(E.ines, T.change, "souci", "Panne")).erreur).toContain("Je viens");
    });

    it("« Je ne peux pas » et « Signaler un souci » préviennent les responsables du chantier, une fois, sans le mot", async () => {
      await serveur();
      // C_BOIS modifie les étapes et il est placé sur ce chantier : lui seul est prévenu, plus tous ceux qui modifient.
      await db.query("INSERT INTO user_roles(user_id,role) VALUES ($1,'chef_chantier')", [C_BOIS]);
      await db.exec("INSERT INTO role_capabilities(role,capability,granted,scope) VALUES ('chef_chantier','logistique.etape.edit',true,'all') ON CONFLICT DO NOTHING");
      expect((await repondreA(E.yann, T.change, "non", "Déjà pris")).etapes[T.change]).toEqual({ etat: "non", mot: "Déjà pris", commence: false });
      await repondreA(E.yann, T.change, "non", "Déjà pris");
      const n = await notifs();
      expect(n.map((x) => x.user_id)).toEqual([C_BOIS]);
      expect(n[0]).toMatchObject({ titre: "Ne peut pas venir", message: "Yann Fictif ne peut pas venir : permanence 7014, mercredi 20.", lien: "/logistique" });
      expect(JSON.stringify(n)).not.toContain("Déjà pris");
      // Rien ne se retire du planning.
      expect(await missions(E.yann, "2027-01-20")).toHaveLength(1);
      expect((await repondreA(E.nina, T.demontage, "oui")).erreur).toContain("salarié");
      expect((await repondreA(E.nina, T.demontage, "souci")).erreur).toBe("Écris un mot sur le souci.");
      expect((await repondreA(E.nina, T.demontage, "souci", "Pas de voiture")).etapes[T.demontage]!.etat).toBe("souci");
      expect((await notifs()).filter((x) => x.titre === "Souci signalé")).toHaveLength(1);
    });

    it("qui est prévenu : chef de projet, chargé d'affaires, logistique, celui qui modifie et y est placé ; actifs seulement", async () => {
      await serveur();
      const [CP, CA, RP, CAR, LOGI, PARTI, PLACE, AILLEURS] = [u(961), u(962), u(963), u(964), u(965), u(966), C_BOIS, C_PEINT];
      const affaire = await value<string>(`SELECT affaire_id::text result FROM affaire_etapes_logistiques WHERE id='${T.change}'`);
      await db.exec(`INSERT INTO user_roles(user_id,role,status) VALUES ('${CP}','employe','actif'),('${CA}','employe','actif'),('${RP}','employe','actif'),('${CAR}','employe','actif'),
          ('${LOGI}','logistique','actif'),('${PARTI}','logistique','desactive'),('${PLACE}','chef_chantier','actif'),('${AILLEURS}','chef_chantier','actif');
        INSERT INTO role_capabilities(role,capability,granted,scope) VALUES ('chef_chantier','logistique.etape.edit',true,'own') ON CONFLICT DO NOTHING;
        UPDATE affaires SET chef_projet_id='${CP}', charge_affaires_id='${CA}' WHERE id='${affaire}';
        DELETE FROM affaire_roles WHERE affaire_id='${affaire}';`);
      for (const [i, compte, role] of [[1, RP, "responsable_projet"], [2, CAR, "charge_affaires"]] as const) {
        await db.query("INSERT INTO employes(id,prenom,nom,profile_id) VALUES ($1,'Rôle','Inventé',$2)", [u(970 + i), compte]);
        await db.query("INSERT INTO affaire_roles(affaire_id,employe_id,role) VALUES ($1,$2,$3)", [affaire, u(970 + i), role]);
      }
      // PLACE est sur le chantier (sa fiche y a une ligne) ; AILLEURS modifie aussi mais n'y est pas.
      await db.query("INSERT INTO assignations(employe_id,affaire_id,date,demi_journee) VALUES ($1,$2,'2027-01-25','AM')", [E.cBois, affaire]);
      await db.query("DELETE FROM assignations WHERE employe_id=$1 AND affaire_id=$2", [E.cPeint, affaire]);
      const qui = async (sauf: string | null = null) =>
        (await db.query<{ u: string }>("SELECT repond_int_responsables($1,$2) u", [affaire, sauf])).rows.map((r) => r.u).sort();
      expect(await qui()).toEqual([CP, CA, RP, CAR, LOGI, PLACE].sort());
      expect(await qui(CP)).toEqual([CA, RP, CAR, LOGI, PLACE].sort());
      // Un compte désactivé ne reçoit rien, même chef de projet.
      await db.query("UPDATE user_roles SET status='desactive' WHERE user_id=$1", [CP]);
      expect(await qui()).not.toContain(CP);
      // Personne : les administrateurs.
      await db.exec(`UPDATE affaires SET chef_projet_id=NULL, charge_affaires_id=NULL WHERE id='${affaire}';
        DELETE FROM affaire_roles WHERE affaire_id='${affaire}'; DELETE FROM assignations WHERE affaire_id='${affaire}' AND employe_id='${E.cBois}';
        DELETE FROM user_roles WHERE role='logistique';`);
      expect(await qui()).toEqual([ADMIN]);
      expect(await refus(ADMIN, "SELECT repond_int_responsables($1) result", [affaire])).toContain("permission denied");
    });

    it("au bureau : « Pas encore vu » sur une étape qui a bougé, les réponses, et seulement pour qui peut la modifier", async () => {
      await serveur();
      await db.query("UPDATE assignations SET created_at = now() - interval '30 days'");
      await page(E.nina);
      await page(E.ines);
      await page(E.yann);
      // Rien n'a bougé : pas de « Pas encore vu », mais les réponses.
      let b = await bureau(ADMIN, [T.change, T.nuit, T.demontage]);
      expect(b[T.nuit]).toMatchObject({ pas_vu: [], attente: [{ prenom: "Sami", nom: "Dehors" }] });
      expect(b[T.change]).toMatchObject({ attente: [{ prenom: "Inès", nom: "Inventée" }, { prenom: "Yann", nom: "Fictif" }], oui: [] });
      expect(b[T.demontage].pas_vu).toEqual([]);
      await changerEtape(T.change, "heure_debut='07:00'");
      await changerEtape(T.nuit, "heure_debut='19:00'");
      b = await bureau(ADMIN, [T.change, T.nuit]);
      expect(b[T.change].pas_vu).toEqual([{ prenom: "Inès", nom: "Inventée" }, { prenom: "Yann", nom: "Fictif" }]);
      expect(b[T.nuit].pas_vu).toEqual([{ prenom: "Nina", nom: "Peintre" }, { prenom: "Sami", nom: "Dehors" }]);
      await vu(E.nina, (await page(E.nina)).changements);
      await vu(E.ines, (await page(E.ines)).changements);
      await repondreA(E.ines, T.change, "oui");
      await repondreA(E.yann, T.change, "non", "Déjà pris");
      b = await bureau(ADMIN, [T.change, T.nuit]);
      expect(b[T.nuit].pas_vu).toEqual([{ prenom: "Sami", nom: "Dehors" }]);
      expect(b[T.change]).toMatchObject({ pas_vu: [{ prenom: "Yann", nom: "Fictif" }], oui: [{ prenom: "Inès" }], non: [{ prenom: "Yann", mot: "Déjà pris" }], attente: [] });
      // Huit jours après, une étape déjà affichée ne se signale plus.
      await serveur();
      await db.query("UPDATE repond_etapes_bougees SET le = le - 8");
      expect((await bureau(ADMIN, [T.nuit]))[T.nuit].pas_vu).toEqual([]);
      expect(await bureau(COMPTE.nina, [T.change])).toEqual({});
      expect(await refus("", "SELECT repond_etapes('{}') result")).toContain("permission denied");
      expect(await refus(ADMIN, "SELECT repond_etapes('{}') result", [], "claude")).toContain("Accès refusé");
    });

    it("téléphone : pas encore accepté, rien ; accepté, pour lui seul ; fiche inactive, fermé", async () => {
      await intervenant(u(510), "Nina", "Peintre", "0611111111", jetonDe("c"));
      const tel = () => ok<any>("", "SELECT repond_tel_lire($1) result", [jetonDe("c")]);
      expect((await tel()).acces).not.toBe("ouvert");
      expect((await accepter(RH, u(510), E.nina)).ok).toBe(true);
      expect(await tel()).toMatchObject({ acces: "ouvert", mode: "souci", conge: true });
      const r = await ok<any>("", "SELECT repond_tel_conge($1,'2027-03-01','2027-03-02',NULL,'rtt',NULL,$2) result", [jetonDe("c"), CLE(4)]);
      expect(r.demandes).toMatchObject([{ statut: "demandee", du: "2027-03-01" }]);
      expect(await value("SELECT employe_id::text result FROM repond_conges")).toBe(E.nina);
      const retrait = await ok<any>("", "SELECT repond_tel_retirer($1,$2) result", [jetonDe("c"), r.demandes[0].id]);
      expect(retrait.demandes[0].statut).toBe("retiree");
      expect((await ok<any>("", "SELECT repond_tel_repondre($1,$2,'souci','Panne') result", [jetonDe("c"), T.demontage])).etapes[T.demontage].etat).toBe("souci");
      await serveur();
      await db.query("UPDATE employes SET actif=false WHERE id=$1", [E.nina]);
      expect((await tel()).acces).toBe("en_attente");
    });

    it("congé : refus clairs, demi-journées, week-end et jour férié, une clé envoyée deux fois", async () => {
      const e = async (p: Promise<Page>) => (await p).erreur;
      expect(await e(conge(E.nina, "2027-01-11", "2027-01-12"))).toBe("Cette date est passée.");
      expect(await e(conge(E.nina, "2027-03-02", "2027-03-01"))).toBe("La date de fin est avant la date de début.");
      expect(await e(conge(E.nina, "2027-03-01", "2027-04-30"))).toBe("Une demande couvre 60 jours au plus.");
      expect(await e(conge(E.nina, "2027-03-01", "2027-03-02", "AM"))).toBe("La demi-journée se demande pour un seul jour.");
      expect(await e(conge(E.nina, "2027-03-01", "2027-03-01", null, "arret_maladie"))).toContain("préviens ton chef et la RH");
      expect(await e(conge(E.ines, "2027-03-01", "2027-03-01"))).toContain("CDI ou CDD");
      expect((await page(E.ines)).conge).toBe(false);
      expect((await conge(E.nina, "2027-03-01", "2027-04-29", null, "conges", CLE(5))).demandes).toHaveLength(1);
      expect((await conge(E.nina, "2027-03-01", "2027-04-29", null, "conges", CLE(5))).demandes).toHaveLength(1);
      expect(await e(conge(E.nina, "2027-04-29", "2027-05-02"))).toBe("Tu as déjà une demande sur ces jours-là.");
      expect((await conge(E.nina, "2027-05-04", "2027-05-04", "AM")).erreur).toBeUndefined();
      expect((await conge(E.nina, "2027-05-04", "2027-05-04", "PM")).erreur).toBeUndefined();
      // Samedi, dimanche, lundi de Pâques déjà couvert : un week-end ou un férié se demandent comme un autre jour.
      expect((await conge(E.nina, "2027-05-08", "2027-05-09")).erreur).toBeUndefined();
      await serveur();
      await db.query("INSERT INTO absences(employe_id,date_debut,date_fin,type,valide) VALUES ($1,'2027-06-01','2027-06-01','conges',true)", [E.nina]);
      expect(await e(conge(E.nina, "2027-06-01", "2027-06-02"))).toBe("Une absence est déjà notée sur ces jours-là.");
    });

    it("rien dans « Absences » avant l'accord ; accepter crée l'absence, une seule fois ; la personne est prévenue", async () => {
      await serveur();
      await etape(u(422), "montage", "2027-03-02", "2027-03-02", "08:00", "17:00");
      await affecter({ employe: E.nina }, "2027-03-02", u(422));
      await db.query("INSERT INTO absences(employe_id,date_debut,date_fin,type,motif,valide) VALUES ($1,'2027-03-03','2027-03-03','arret_maladie','Grippe',true)", [E.cPeint]);
      await conge(E.nina, "2027-03-01", "2027-03-05", null, "conges", null, "Mariage");
      expect(await absences()).toBe(1);
      expect((await notifs()).filter((x) => x.titre === "Demande de congé").map((x) => x.user_id).sort()).toEqual([ADMIN, RH].sort());
      const [d] = await aTraiter(RH);
      expect(d).toMatchObject({ personne: "Nina Peintre", metier: "Peinture", du: "2027-03-01", au: "2027-03-05", mot: "Mariage", peut_repondre: true, deja: false,
        places: [{ jour: "2027-03-02", numero: "7014", titre: "montage" }], absents: [{ nom: "Oscar Couleur", du: "2027-03-03", au: "2027-03-03" }] });
      expect(JSON.stringify(d)).not.toMatch(/maladie|Grippe/);
      expect(await refus(C_PEINT, "SELECT repond_conges_a_traiter() result")).toContain("Accès refusé");
      expect((await decider(C_PEINT, d.id, true)).ok).toBe(false);
      expect(await refus(RH, "SELECT repond_conge_decider($1,true) result", [d.id], "claude")).toContain("Accès refusé");
      expect(await decider(RH, d.id, true)).toMatchObject({ ok: true });
      const a = (await db.query("SELECT date_debut::text,date_fin::text,type::text,valide,created_by FROM absences WHERE employe_id=$1", [E.nina])).rows;
      expect(a).toEqual([{ date_debut: "2027-03-01", date_fin: "2027-03-05", type: "conges", valide: true, created_by: RH }]);
      expect((await notifs()).filter((x) => x.titre === "Congé accepté")).toMatchObject([{ user_id: COMPTE.nina, lien: "/mon-planning" }]);
      expect(await decider(ADMIN, d.id, true)).toMatchObject({ ok: false, message: "Cette demande est déjà acceptée." });
      expect(await absences()).toBe(2);
      expect((await page(E.nina)).demandes[0]!.statut).toBe("acceptee");
      // La personne ne peut plus la retirer.
      expect((await ok<Page>(COMPTE.nina, "SELECT repond_moi_retirer($1) result", [d.id])).erreur).toContain("Trop tard");
    });

    it("refuser demande un mot ; retirée avant la réponse ; la RH ne répond pas à la sienne", async () => {
      await conge(E.nina, "2027-03-01", "2027-03-01");
      let [d] = await aTraiter(ADMIN);
      expect(await decider(ADMIN, d.id, false, "  ")).toMatchObject({ ok: false, message: "Un refus demande un mot." });
      expect((await decider(ADMIN, d.id, false, "Semaine chargée")).ok).toBe(true);
      expect((await page(E.nina)).demandes[0]).toMatchObject({ statut: "refusee", reponse_mot: "Semaine chargée" });
      await conge(E.nina, "2027-03-08", "2027-03-08");
      [d] = await aTraiter(ADMIN);
      await ok(COMPTE.nina, "SELECT repond_moi_retirer($1) result", [d.id]);
      expect(await decider(ADMIN, d.id, true)).toMatchObject({ ok: false, message: "La personne a retiré sa demande." });
      expect(await absences()).toBe(0);
      await serveur();
      await db.query("UPDATE employes SET profile_id=$1 WHERE id=$2", [RH, E.rh]);
      await ok(RH, "SELECT repond_moi_conge('2027-04-01','2027-04-01',NULL,'rtt',NULL,NULL) result");
      [d] = await aTraiter(RH);
      expect(d.peut_repondre).toBe(false);
      expect(await decider(RH, d.id, true)).toMatchObject({ ok: false, message: "La direction répond à cette demande." });
      expect(await decider(ADMIN, d.id, true)).toMatchObject({ ok: true });
    });

    it("deux fiches réunies : la demande et la réponse suivent la fiche gardée", async () => {
      await repondreA(E.ines, T.change, "oui");
      await conge(E.nina, "2027-03-01", "2027-03-01");
      await serveur();
      await db.query("UPDATE employes SET fusionne_dans=$2, actif=false WHERE id=$1", [E.nina, E.cBois]);
      await db.query("UPDATE employes SET fusionne_dans=$2, actif=false WHERE id=$1", [E.ines, E.yann]);
      expect(await value("SELECT employe_id::text result FROM repond_conges")).toBe(E.cBois);
      expect(await value("SELECT employe_id::text result FROM repond_reponses")).toBe(E.yann);
    });

    it("connecteur : lecture sans rien noter ; la demande passe par un aperçu puis une confirmation", async () => {
      await serveur();
      await db.query("INSERT INTO mcp_connections VALUES ($1,'claude',NULL)", [COMPTE.nina]);
      await db.exec("INSERT INTO feature_flags(flag_key,enabled_globally) VALUES ('mcp_v1',true),('mcp_v2_write',true) ON CONFLICT (flag_key) DO UPDATE SET enabled_globally=true");
      const claude = async <R = any>(sql: string, args: unknown[] = []) => {
        const r = await appel<R>(COMPTE.nina, sql, args, "claude");
        if (!r.ok) throw new Error(r.message);
        return r.r;
      };
      expect(await claude("SELECT mcp_repond_lire() result")).toEqual({ acces: "ouvert", deja_ouvert: false, changements: [], demandes: [] });
      await serveur();
      expect(Number(await value("SELECT count(*) result FROM repond_personnes"))).toBe(0);
      const p = JSON.stringify({ du: "2027-03-01", au: "2027-03-02", type: "conges" });
      const a = await claude("SELECT mcp_repond_apercu('h1',$1::jsonb) result", [p]);
      await serveur();
      expect(Number(await value("SELECT count(*) result FROM repond_conges"))).toBe(0);
      expect((await notifs())).toEqual([]);
      const autre = JSON.stringify({ du: "2027-03-01", au: "2027-03-03", type: "conges" });
      expect((await claude("SELECT mcp_repond_confirmer($1,'h1',$2::jsonb) result", [a.confirmation_id, autre])).statut).toBe("refused");
      const ok1 = await claude("SELECT mcp_repond_confirmer($1,'h1',$2::jsonb) result", [a.confirmation_id, p]);
      expect(ok1).toMatchObject({ statut: "executed", demandes: [{ statut: "demandee" }] });
      expect((await claude("SELECT mcp_repond_confirmer($1,'h1',$2::jsonb) result", [a.confirmation_id, p])).idempotent).toBe(true);
      await serveur();
      expect(Number(await value("SELECT count(*) result FROM repond_conges"))).toBe(1);
      await expect(claude("SELECT mcp_repond_apercu('h2',$1::jsonb) result", [JSON.stringify({ du: "2027-01-01", au: "2027-01-01", type: "conges" })])).rejects.toThrow("passée");
      expect(await refus(COMPTE.nina, "SELECT mcp_repond_lire() result")).toContain("Accès MCP refusé");
      expect(await refus(COMPTE.nina, "SELECT repond_moi_lire() result", [], "claude")).toContain("Accès refusé");
    });
  });
});
