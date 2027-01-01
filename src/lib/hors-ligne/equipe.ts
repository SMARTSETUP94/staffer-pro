/**
 * « La journée » d'un chef avec une copie sur le téléphone : la feuille d'aujourd'hui et de la veille, les personnes
 * et les chantiers à choisir. Rien d'autre ne se garde.
 */
import { ajouterJours } from "@/lib/dispos";
import { aujourdhuiParisIso, type AffaireRef, type JourEquipe, type PersonneDuJour } from "@/lib/heures-equipe";
import { garderLecture, lireLecture } from "./coffre";
import { avecDelai, estPanne, lireMemoire, majCompte, sansReseau, surPageHorsLigne } from "./etat";
import { signalerLecture } from "./bulletin";
import { nettoyerJourEquipe } from "./nettoyer";

export const NOMS_GARDES = new Set(["heures_equipe_jour", "heures_equipe_personnes", "heures_chantiers", "heures_moi"]);

/** Qui lit la copie ; rend null quand le hors ligne est fermé : les appels passent alors tels quels. */
let lecteur: (() => Promise<string | null>) | null = null;
export const ouvrirCopieEquipe = (f: (() => Promise<string | null>) | null) => {
  lecteur = f;
};
/** Sans réseau, la lecture doit rendre la main plutôt qu'attendre (appareil où le hors ligne est ouvert). */
export const copiePossible = () => lecteur !== null && surPageHorsLigne() && lireMemoire().actif;

type Args = Record<string, unknown> | undefined;
const veille = () => ajouterJours(aujourdhuiParisIso(), -1);

/** Le tiroir d'une lecture ; null : elle ne se garde pas. */
export function cleGardee(nom: string, args: Args): string | null {
  if (nom === "heures_equipe_jour") {
    const j = String(args?.["_jour"]);
    return j === aujourdhuiParisIso() || j === veille() ? `equipe:${j}` : null;
  }
  if (nom === "heures_equipe_personnes") return "equipe-personnes";
  if (nom === "heures_chantiers") return args?.["_recherche"] ? null : "equipe-chantiers";
  if (nom === "heures_moi") return "equipe-moi";
  return null;
}
export function aGarder(nom: string, r: unknown): unknown {
  if (nom === "heures_equipe_jour") return nettoyerJourEquipe(r as JourEquipe);
  if (nom === "heures_moi") {
    const m = r as { total?: boolean; prenom?: string | null; chef?: boolean };
    return { total: m.total === true, prenom: m.prenom ?? null, chef: m.chef === true };
  }
  if (nom === "heures_equipe_personnes")
    // Le nom, le métier, la dispo du jour : rien d'autre.
    return (r as PersonneDuJour[]).map((p) => ({
      employe_id: p.employe_id, personne: p.personne, prenom: p.prenom, metier: p.metier, metier_id: p.metier_id,
      regime: p.regime, apprenti: p.apprenti, dispo: p.dispo, pris: p.pris,
    }));
  return (r as AffaireRef[]).map((a) => ({ id: a.id, numero: a.numero, nom: a.nom }));
}

const PAS_LUE = "Pas de réseau : cette journée n'a pas été lue sur ce téléphone.";

export async function lireAvecCopie<T>(nom: string, args: Args, appel: () => Promise<T>): Promise<T> {
  const q = lecteur && NOMS_GARDES.has(nom) ? await lecteur() : null;
  if (!q) return appel();
  const cle = cleGardee(nom, args);
  if (!sansReseau()) {
    try {
      const r = await avecDelai(appel(), 8000);
      if (cle) await garderLecture(q, cle, aGarder(nom, r));
      const prenom = nom === "heures_moi" ? (r as { prenom?: string | null }).prenom : null;
      // Le prénom du chef, pour dire à qui sont les saisies qui attendent.
      if (prenom && q.startsWith("c:")) majCompte(q.slice(2), { nom: prenom });
      if (nom === "heures_equipe_jour") signalerLecture(null);
      return r;
    } catch (e) {
      if (!estPanne(e)) throw e;
    }
  }
  if (nom === "heures_chantiers" && args?.["_recherche"]) {
    const t = String(args["_recherche"]).trim().toLowerCase();
    const l = (await lireLecture<AffaireRef[]>(q, "equipe-chantiers"))?.valeur ?? [];
    return l.filter((a) => `${a.numero} ${a.nom}`.toLowerCase().includes(t)) as T;
  }
  const copie = cle ? await lireLecture<unknown>(q, cle) : null;
  if (!copie) throw Object.assign(new Error(PAS_LUE), { reseau: true });
  if (nom !== "heures_equipe_jour") return copie.valeur as T;
  signalerLecture({ quoi: "journée", le: new Date(copie.le).toISOString() });
  return { ...(copie.valeur as JourEquipe), aujourdhui: aujourdhuiParisIso() } as T;
}
