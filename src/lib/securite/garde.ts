/**
 * Ce que l'appareil garde pour « En cas d'accident » : la feuille lue (textes, numéros, chantiers des prochains jours)
 * et le signalement pas encore parti. Sept jours au plus ; effacé quand l'accès est fermé.
 */
import type { Urgence } from "./regles";

const FEUILLE = "securite:feuille:";
const ENVOI = "securite:envoi:";
const SEPT_JOURS = 7 * 86_400_000;

export type Envoi = {
  /** Une seule clé par signalement : envoyé deux fois, il ne compte qu'une. */
  cle: string;
  lieu: "chantier" | "atelier" | "inconnu";
  affaire_id: string | null;
  le: string;
  parti?: boolean;
  refus?: string;
};
type Coffre = Pick<Storage, "getItem" | "setItem" | "removeItem" | "length" | "key">;
const coffre = (): Coffre | null => {
  try { return globalThis.localStorage ?? null; } catch { return null; }
};
function lire<T>(cle: string, s = coffre()): T | null {
  try { return JSON.parse(s?.getItem(cle) ?? "null") as T | null; } catch { return null; }
}
function ecrire(cle: string, valeur: unknown, s = coffre()): boolean {
  try {
    if (!s) return false;
    if (valeur === null) s.removeItem(cle); else s.setItem(cle, JSON.stringify(valeur));
    return true;
  } catch { return false; }
}

export function lireFeuille(qui: string, maintenant = Date.now(), s = coffre()): Urgence | null {
  const f = lire<{ le: number; u: Urgence }>(FEUILLE + qui, s);
  if (!f || maintenant - f.le > SEPT_JOURS) return null;
  return f.u;
}
/** Une feuille pas prête ou refusée efface la précédente : le bouton disparaît. */
export function garderFeuille(qui: string, u: Urgence, maintenant = Date.now(), s = coffre()) {
  ecrire(FEUILLE + qui, u.pret && !u.refuse ? { le: maintenant, u } : null, s);
}
/** « c: » à la déconnexion : ce que gardait un compte ; un téléphone accepté garde le sien. */
export function effacerFeuilles(debut = "", s = coffre()) {
  if (!s) return;
  for (let i = s.length - 1; i >= 0; i--) {
    const k = s.key(i);
    if (k?.startsWith(FEUILLE + debut)) ecrire(k, null, s);
  }
}

export const lireEnvoi = (qui: string, s = coffre()) => lire<Envoi>(ENVOI + qui, s);
const HEURE = 3_600_000;
/**
 * Un appui sur « Prévenir » : le même lieu dans l'heure garde la même clé (un double appui ne compte qu'une fois) ;
 * un autre lieu, ou plus d'une heure après, est un autre signalement.
 */
export function preparerEnvoi(qui: string, ou: Pick<Envoi, "lieu" | "affaire_id">, maintenant = Date.now(), nouvelleCle: () => string = () => crypto.randomUUID(), s = coffre()): Envoi {
  const avant = lireEnvoi(qui, s);
  if (avant && !avant.refus && avant.lieu === ou.lieu && avant.affaire_id === ou.affaire_id && maintenant - Date.parse(avant.le) < HEURE) return avant;
  const e: Envoi = { cle: nouvelleCle(), lieu: ou.lieu, affaire_id: ou.affaire_id, le: new Date(maintenant).toISOString() };
  ecrire(ENVOI + qui, e, s);
  return e;
}
export type Reponse = { ok?: boolean; refus?: string };
/**
 * Envoie ce qui attend. Sans réponse, ça reste sur l'appareil et repartira avec la même clé.
 * `envoyer` lève une erreur quand la base n'a pas répondu.
 */
export async function faireSuivre(qui: string, envoyer: (e: Envoi) => Promise<Reponse>, s = coffre()): Promise<Envoi | null> {
  const e = lireEnvoi(qui, s);
  if (!e || e.parti || e.refus) return e;
  try {
    const r = await envoyer(e);
    const fini: Envoi = r.refus ? { ...e, refus: r.refus } : r.ok ? { ...e, parti: true } : e;
    // Un autre signalement a pu être préparé pendant l'envoi : on ne l'écrase pas.
    if (lireEnvoi(qui, s)?.cle === e.cle) ecrire(ENVOI + qui, fini, s);
    return fini;
  } catch {
    return e;
  }
}
