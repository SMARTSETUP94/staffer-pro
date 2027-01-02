/**
 * Cocher « À emporter » depuis « Mon chantier », avec ou sans réseau : la même file d'envoi que les photos et les
 * problèmes (lot 2.26). La clé de l'envoi le fait compter une fois ; une étape déplacée entre-temps le refuse.
 */
import type { AffaireRef } from "@/lib/heures-equipe";
import { avecDelai, estPanne } from "@/lib/hors-ligne/etat";
import { lireJeton } from "@/lib/hors-ligne/jeton";
import type { Element, Reponse } from "@/lib/hors-ligne/file-envoi";
import { appelEtape } from "./client";
import type { Quoi } from "./regles";

export type DonneesCoche = {
  genre: "coche";
  jour: string;
  affaire: AffaireRef;
  etape_id: string;
  /** « Montage, lun. 12/01 » et « 4 × A1 · Plateau » : pour montrer le geste à la personne. */
  libelle: string;
  nom: string;
  ligne: string;
  quoi: Quoi;
  valeur: boolean;
  mot?: string;
};

export const phraseCoche = (d: DonneesCoche) =>
  d.quoi === "manque"
    ? d.valeur
      ? `Manque : ${d.mot ?? ""}`
      : "Retrouvé"
    : `${d.valeur ? "Coché" : "Décoché"} ${d.quoi === "charge" ? "au chargement" : "au déchargement"}`;

export async function envoyerCoche<L>(qui: string, d: DonneesCoche, x: Element<unknown, unknown>): Promise<Reponse<L>> {
  const panne = () => Object.assign(new Error("réseau"), { reseau: true });
  const jeton = qui.startsWith("c:") ? null : lireJeton();
  if (!qui.startsWith("c:") && !jeton) throw panne();
  const { data, error, status } = await avecDelai(
    appelEtape("etape_cocher", {
      _jeton: jeton, _cle: x.cle, _ligne: d.ligne, _quoi: d.quoi, _valeur: d.valeur, _mot: d.mot ?? null, _generation: Number(x.version),
    }),
    30_000,
  );
  if (error?.code === "PGRST202") return { refus: "La liste n'est plus disponible dans Staffing." };
  if (error) {
    if (estPanne(error, status) || status === 401 || /JWT|Trop de tentatives/i.test(error.message)) throw panne();
    return { refus: error.message };
  }
  const r = (data ?? {}) as { ok?: boolean; refus?: string };
  if (r.refus) return { refus: r.refus };
  return { ok: 1, v: x.version };
}
