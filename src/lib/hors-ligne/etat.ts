/**
 * L'interrupteur « hors ligne », tel que cet appareil l'a lu en dernier, personne par personne.
 * Fermé tant que la base n'a pas dit le contraire : fonction absente ou erreur de la base = fermé.
 * Sans réponse du tout (pas de réseau), on garde le dernier état lu.
 */
import { supabase } from "@/integrations/supabase/client";

export const CLE_MEMOIRE = "staffing-hl";

export type RoleGarde = { role: string; status: string | null };
export type ProfilGarde = { passwordSetDone: boolean; passwordSetAt: string | null; profileCompleted: boolean };
export type MemoireCompte = {
  ouvert: boolean;
  nom?: string;
  roles?: RoleGarde[];
  profil?: ProfilGarde;
  module?: boolean;
  /** « Mon chantier » existe en base et le hors ligne est ouvert pour la personne. */
  chantier?: boolean;
};
export type MemoireTelephone = {
  /** Les seize premiers caractères du jeton : assez pour le reconnaître, pas pour s'en servir. */
  jeton: string;
  fiche: string;
  prenom: string;
  ouvert: boolean;
  chantier?: boolean;
};
export type Memoire = {
  /** Au moins une personne de cet appareil a le hors ligne ouvert. */
  actif: boolean;
  comptes: Record<string, MemoireCompte>;
  tel?: MemoireTelephone;
};

const VIDE = (): Memoire => ({ actif: false, comptes: {} });

export function lireMemoire(): Memoire {
  try {
    const m = JSON.parse(window.localStorage.getItem(CLE_MEMOIRE) ?? "null") as Memoire | null;
    return m?.comptes ? m : VIDE();
  } catch {
    return VIDE();
  }
}
function ecrireMemoire(m: Memoire) {
  m.actif = !!m.tel?.ouvert || Object.values(m.comptes).some((c) => c.ouvert);
  try {
    window.localStorage.setItem(CLE_MEMOIRE, JSON.stringify(m));
  } catch {
    /* stockage indisponible : le hors ligne ne s'ouvre pas */
  }
  (window as unknown as { __staffingHorsLigne?: boolean }).__staffingHorsLigne = m.actif;
}
export function majCompte(uid: string, patch: Partial<MemoireCompte>) {
  const m = lireMemoire();
  const c = { ...(m.comptes[uid] ?? { ouvert: false }), ...patch };
  // Fermé : rien de ce qui servait sans réseau ne reste.
  if (!c.ouvert) {
    delete c.roles;
    delete c.profil;
    delete c.module;
    delete c.chantier;
  }
  m.comptes[uid] = c;
  ecrireMemoire(m);
}
export function majTelephone(t: MemoireTelephone | null) {
  const m = lireMemoire();
  if (t) m.tel = t;
  else delete m.tel;
  ecrireMemoire(m);
}
/** Le hors ligne n'a jamais été ouvert sur cet appareil : aucune file à chercher, rien à créer. */
export const jamaisOuvert = () => {
  try {
    return window.localStorage.getItem(CLE_MEMOIRE) === null;
  } catch {
    return true;
  }
};
export const compteGarde = (uid: string | undefined): MemoireCompte | null =>
  uid ? (lireMemoire().comptes[uid] ?? null) : null;
export const debutJeton = (jeton: string) => jeton.slice(0, 16);
export function telephoneGarde(jeton: string | null): MemoireTelephone | null {
  const t = lireMemoire().tel;
  return t && jeton && t.jeton === debutJeton(jeton) ? t : null;
}

/** Les pages gardées : les quatre du lot 2.26, l'adresse courte et « Mon chantier ». */
export const PAGES_HORS_LIGNE = ["/dispos", "/mon-planning", "/mes-heures", "/heures-equipe", "/heures", "/mon-chantier"];
export const surPageHorsLigne = () =>
  typeof window !== "undefined" && PAGES_HORS_LIGNE.includes(window.location.pathname.replace(/\/$/, "") || "/");

export const sansReseau = () => typeof navigator !== "undefined" && navigator.onLine === false;
/** Pas de réponse de la base : réseau absent, coupé, ou serveur injoignable. Un refus de la base n'en est pas un. */
export function estPanne(e: unknown, statut?: number): boolean {
  if (sansReseau()) return true;
  if (statut !== undefined && (statut === 0 || statut >= 500 || statut === 408 || statut === 429)) return true;
  const x = e as { code?: string; message?: string; reseau?: boolean; name?: string } | null;
  if (!x) return false;
  if (x.reseau) return true;
  if (x.code) return false;
  return /fetch|network|load failed|abort|délai/i.test(`${x.name ?? ""} ${x.message ?? ""}`);
}

/** Au plus « ms » : au-delà, on sert la copie gardée. */
export function avecDelai<T>(p: PromiseLike<T>, ms: number): Promise<T> {
  return new Promise<T>((ok, non) => {
    const t = setTimeout(() => non(Object.assign(new Error("Délai dépassé"), { reseau: true })), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        ok(v);
      },
      (e: unknown) => {
        clearTimeout(t);
        non(e);
      },
    );
  });
}

type Rpc = (n: string, a?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null; status?: number }>;
const rpc: Rpc = (n, a) => (supabase.rpc as unknown as Rpc).call(supabase, n, a);

/** L'interrupteur vu par un compte (ou, sans compte, « ouvert à tous »). */
export async function lireOuverture(uid?: string): Promise<boolean> {
  const dernier = uid ? (compteGarde(uid)?.ouvert ?? false) : false;
  if (sansReseau()) return dernier;
  try {
    const { data, error, status } = await avecDelai(rpc("hors_ligne_moi"), 6000);
    if (error) return estPanne(error, status) ? dernier : memoriser(uid, false);
    const r = data as { ouvert?: boolean; chantier?: boolean } | null;
    return memoriser(uid, r?.ouvert === true, r?.chantier === true);
  } catch (e) {
    return estPanne(e) ? dernier : memoriser(uid, false);
  }
}
function memoriser(uid: string | undefined, ouvert: boolean, chantier = false) {
  // Fermé et jamais ouvert : rien à écrire sur l'appareil.
  if (uid && (ouvert || compteGarde(uid))) majCompte(uid, { ouvert, chantier });
  return ouvert;
}
