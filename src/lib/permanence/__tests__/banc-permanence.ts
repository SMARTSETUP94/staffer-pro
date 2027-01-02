// Banc jetable (PGlite) du lot 2.37 : « Mon chantier » (lot 2.28) tel quel (les demandes de facture sont dans la chaîne
// des migrations), puis un tournage et une permanence inventés.
import { readFileSync } from "node:fs";
import type { PGlite } from "@electric-sql/pglite";
import { affecter, monterChantier, semer, E, PLATEAU, VITRINE, plusJours, u } from "../../chantier/__tests__/banc-chantier";

export * from "../../chantier/__tests__/banc-chantier";
export const PROPOSITION = readFileSync("docs/propositions/permanence-a-approuver.sql", "utf8");
export const RETOUR = PROPOSITION.split("\n")
  .filter((l) => l.startsWith("--RETOUR"))
  .map((l) => l.slice("--RETOUR ".length))
  .join("\n");
export const ETAPE_PERM = u(410);

const COMPLEMENTS = `
  ALTER TYPE public.notification_type ADD VALUE IF NOT EXISTS 'system';
  ALTER TABLE public.capabilities ADD COLUMN IF NOT EXISTS label text, ADD COLUMN IF NOT EXISTS description text,
    ADD COLUMN IF NOT EXISTS category text, ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;
  CREATE UNIQUE INDEX IF NOT EXISTS banc_capabilities_cle ON public.capabilities(key);
  CREATE UNIQUE INDEX IF NOT EXISTS banc_role_capabilities_cle ON public.role_capabilities(role, capability);
  ALTER TABLE public.affaires ADD COLUMN IF NOT EXISTS date_evenement_debut date, ADD COLUMN IF NOT EXISTS date_evenement_fin date;
`;

export async function monterPermanence(db: PGlite) {
  await monterChantier(db);
  await db.exec(COMPLEMENTS);
}

/**
 * Le tournage du Plateau couvre aujourd'hui et demain : Nina et Yann y sont en permanence. Karim est placé sur la
 * Vitrine, sans tournage ni étape permanence.
 */
export async function semerPermanence(db: PGlite) {
  const jour = await semer(db);
  await db.exec(`UPDATE affaires SET date_evenement_debut = '${jour}', date_evenement_fin = '${plusJours(jour, 1)}', charge_affaires_id = (SELECT profile_id FROM employes WHERE id = '${E.admin}') WHERE id = '${PLATEAU}'`);
  return jour;
}
/** Une étape « permanence » sur la Vitrine, un jour donné, avec Karim placé dessus. */
export async function permanenceVitrine(db: PGlite, jour: string, debut = "09:00", fin = "18:00") {
  await db.exec(`INSERT INTO affaire_etapes_logistiques(id,affaire_id,type,date_debut,date_fin,heure_debut,heure_fin,statut,updated_at)
    VALUES ('${ETAPE_PERM}','${VITRINE}','permanence','${jour}','${jour}','${debut}','${fin}','valide',now())`);
  await affecter(db, E.karim, VITRINE, ETAPE_PERM, jour);
}
