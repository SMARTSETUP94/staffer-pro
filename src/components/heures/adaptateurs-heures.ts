/** Les deux façons de lire et d'envoyer ses heures : le jeton du téléphone (/dispos) ou le compte Staffing. */
import { supabase } from "@/integrations/supabase/client";
import type { AffaireRef, ContextePerso, Envoi, SemainePerso } from "@/lib/heures-equipe";
import type { MonPlanning } from "@/lib/mon-planning";
import type { Bouge, NouvelleDemande, PageRepond } from "@/lib/planning-repond";
import type { Note, Proprio } from "@/lib/hors-ligne/envois";
import type { Brouillon } from "@/lib/heures-equipe";

/** Refus ou message de la base, à afficher tel quel. */
export class ErreurHeures extends Error {
  /** Pas de réponse de la base : réseau absent ou coupé. */
  reseau = false;
  /** La base a fermé l'accès à cet appareil. */
  ferme = false;
}
export const RESEAU = "Pas de réseau : la saisie n'est pas partie. Réessayez dans un instant.";
const erreur = (m: string, extra: Partial<Pick<ErreurHeures, "reseau" | "ferme">>) =>
  Object.assign(new ErreurHeures(m), extra);
const SANS_FICHE = "Aucune fiche salarié n'est reliée à votre compte : voyez avec la RH.";

export type SaisieANoter = { lignes: Envoi[]; repas: boolean; mot: string; brouillon: Brouillon };
export type Noter = { etat: "envoye"; semaine: SemainePerso } | Exclude<Note, { etat: "envoye" }>;
export type AdaptateurHeures = {
  /** Distingue les brouillons gardés sur l'appareil. */
  cle: string;
  charger: (jour?: string) => Promise<{ prenom: string; semaine: SemainePerso }>;
  /** Hors ligne seulement : garde la saisie sur le téléphone avant de l'envoyer. Absent : « envoyer », comme toujours. */
  noter?: (jour: string, vu: string | undefined, saisie: SaisieANoter) => Promise<Noter>;
  /** La personne dont la file d'envoi s'affiche sur l'écran. */
  proprio?: Proprio;
  envoyer: (jour: string, lignes: Envoi[], repas: boolean, mot: string) => Promise<SemainePerso>;
  chantiers: (recherche?: string) => Promise<AffaireRef[]>;
  /** Lieu habituel et jours oubliés. Rien de grave si la lecture échoue : l'écran marche sans. */
  contexte: () => Promise<ContextePerso | null>;
  /** Cette semaine et la suivante, lues dans les plannings de Staffing. */
  planning: () => Promise<MonPlanning>;
  /** Hors ligne seulement : une fois l'écran affiché, garde aussi ce que les autres onglets liront. */
  garderDAvance?: () => Promise<void>;
  /** « Mon planning répond » : appelé seulement quand le planning lu porte « repond ». */
  repond?: ApiRepond;
};

/** Les gestes de « Mon planning ». Un refus de la base revient dans « erreur ». */
export type ApiRepond = {
  lire: () => Promise<PageRepond>;
  /** null : gardé sur le téléphone, il partira tout seul. */
  vu: (changements: Bouge[]) => Promise<PageRepond | null>;
  repondre: (etape: string, reponse: "oui" | "non" | "souci", mot: string) => Promise<ReponseGeste>;
  demander: (d: NouvelleDemande) => Promise<ReponseGeste>;
  retirer: (id: string) => Promise<ReponseGeste>;
};
export type ReponseGeste = PageRepond | { erreur: string };

function apiRepond(jeton: string | null): ApiRepond {
  const appeler = async (nom: string, args: Record<string, unknown>): Promise<ReponseGeste> => {
    const { data, error } = await appelLibre(
      `repond_${jeton ? "tel" : "moi"}_${nom}`,
      jeton ? { _jeton: jeton, ...args } : args,
    );
    verifier(error, "Pas de réseau : rien n'est parti.", "Impossible pour le moment, réessaie.");
    const r = data as { acces?: string; erreur?: string } | null;
    if (r?.erreur) return { erreur: r.erreur };
    if (r?.acces !== "ouvert") throw erreur(ACCES_PERDU, { ferme: true });
    return r as unknown as PageRepond;
  };
  const page = async (p: Promise<ReponseGeste>) => {
    const r = await p;
    if ("erreur" in r) throw new ErreurHeures(r.erreur);
    return r;
  };
  return {
    lire: () => page(appeler("lire", {})),
    vu: (changements) => page(appeler("vu", { _changements: changements, _cle: crypto.randomUUID() })),
    repondre: (etape, reponse, mot) => appeler("repondre", { _etape: etape, _reponse: reponse, _mot: mot }),
    demander: (d) =>
      appeler("conge", { _du: d.du, _au: d.au, _demi: d.demi, _type: d.type, _mot: d.mot, _cle: d.cle }),
    retirer: (id) => appeler("retirer", { _id: id }),
  };
}
type AppelLibre = (
  n: string,
  a?: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
const appelLibre: AppelLibre = (n, a) =>
  (supabase.rpc as unknown as AppelLibre).call(supabase, n, a);
async function lireContexte(n: string, a?: Record<string, unknown>): Promise<ContextePerso | null> {
  try {
    const { data, error } = await appelLibre(n, a);
    const r = data as (Partial<ContextePerso> & { acces?: string }) | null;
    return error || !r || !Array.isArray(r.manques) ? null : (r as ContextePerso);
  } catch {
    return null;
  }
}

async function lirePlanning(n: string, a?: Record<string, unknown>): Promise<MonPlanning> {
  const { data, error } = await appelLibre(n, a);
  verifier(error, "Pas de réseau.", "Lecture du planning impossible, réessayez.");
  const r = data as (Partial<MonPlanning> & { acces?: string }) | null;
  if (r?.acces === "sans_fiche") throw new ErreurHeures(SANS_FICHE);
  if (r?.acces !== "ouvert" || !Array.isArray(r.jours))
    throw erreur("Cet appareil n'a plus accès à votre planning. Rouvrez la page.", { ferme: true });
  return r as MonPlanning;
}

function verifier(
  error: { message?: string; code?: string } | null,
  reseau = RESEAU,
  autre = "Lecture des heures impossible, réessayez.",
) {
  if (!error) return;
  const m = error.message ?? "";
  if (!error.code && /fetch|network|load failed/i.test(m)) throw erreur(reseau, { reseau: true });
  throw new ErreurHeures(m || autre);
}

type ReponseJeton = {
  acces: string;
  prenom?: string;
  /** Avec le hors ligne : l'interrupteur pour ce téléphone, et sa fiche. */
  hors_ligne?: boolean;
  fiche?: string;
  semaine?: SemainePerso;
  erreur?: string;
  chantiers?: AffaireRef[];
};
const ACCES_PERDU = "Cet appareil n'a plus accès à vos heures. Rouvrez la page.";

function lireJetonReponse(data: unknown): ReponseJeton {
  const r = data as ReponseJeton;
  if (r.erreur) throw new ErreurHeures(r.erreur);
  if (r.acces !== "ouvert") throw erreur(ACCES_PERDU, { ferme: true });
  return r;
}

/** Distingue les brouillons gardés sur l'appareil, personne par personne. */
export const cleTelephone = (jeton: string) => `tel-${jeton.slice(0, 8)}`;
export const cleCompte = (userId: string) => `compte-${userId.slice(0, 8)}`;

export function adaptateurJeton(jeton: string): AdaptateurHeures {
  return {
    cle: cleTelephone(jeton),
    charger: async (jour) => {
      const { data, error } = await supabase.rpc("heures_public_moi", {
        _jeton: jeton,
        _jour: jour,
      });
      verifier(error);
      const r = lireJetonReponse(data);
      return { prenom: r.prenom!, semaine: r.semaine! };
    },
    envoyer: async (jour, lignes, repas, mot) => {
      const { data, error } = await supabase.rpc("heures_public_envoyer", {
        _jeton: jeton,
        _jour: jour,
        _lignes: lignes,
        _repas: repas,
        _mot: mot,
      });
      verifier(error);
      return lireJetonReponse(data).semaine!;
    },
    chantiers: async (recherche) => {
      const { data, error } = await supabase.rpc("heures_public_chantiers", {
        _jeton: jeton,
        _recherche: recherche,
      });
      verifier(error);
      return lireJetonReponse(data).chantiers ?? [];
    },
    contexte: () => lireContexte("heures_public_contexte", { _jeton: jeton }),
    planning: () => lirePlanning("planning_public_moi", { _jeton: jeton }),
    repond: apiRepond(jeton),
  };
}

export function adaptateurCompte(userId: string): AdaptateurHeures {
  const lire = (data: unknown) => {
    const r = data as { prenom: string | null; semaine: SemainePerso | null };
    if (!r.semaine) throw new ErreurHeures(SANS_FICHE);
    return { prenom: r.prenom ?? "", semaine: r.semaine };
  };
  return {
    cle: cleCompte(userId),
    charger: async (jour) => {
      const { data, error } = await supabase.rpc("heures_moi", { _jour: jour });
      verifier(error);
      return lire(data);
    },
    envoyer: async (jour, lignes, repas, mot) => {
      const { data, error } = await supabase.rpc("heures_moi_envoyer", {
        _jour: jour,
        _lignes: lignes,
        _repas: repas,
        _mot: mot,
      });
      verifier(error);
      return lire(data).semaine;
    },
    chantiers: async (recherche) => {
      const { data, error } = await supabase.rpc("heures_chantiers", { _recherche: recherche });
      verifier(error);
      return (data ?? []) as AffaireRef[];
    },
    contexte: () => lireContexte("heures_moi_contexte"),
    planning: () => lirePlanning("planning_moi"),
    repond: apiRepond(null),
  };
}
