/** Les deux façons de lire et d'envoyer ses heures : le jeton du téléphone (/dispos) ou le compte Staffing. */
import { supabase } from "@/integrations/supabase/client";
import type { AffaireRef, ContextePerso, Envoi, SemainePerso } from "@/lib/heures-equipe";
import type { MonPlanning } from "@/lib/mon-planning";

/** Refus ou message de la base, à afficher tel quel. */
export class ErreurHeures extends Error {}
export const RESEAU =
  "Pas de réseau : votre saisie est gardée sur cet appareil. Réessayez dans un instant.";
const SANS_FICHE = "Aucune fiche salarié n'est reliée à votre compte : voyez avec la RH.";

export type AdaptateurHeures = {
  /** Distingue les brouillons gardés sur l'appareil. */
  cle: string;
  charger: (jour?: string) => Promise<{ prenom: string; semaine: SemainePerso }>;
  envoyer: (jour: string, lignes: Envoi[], repas: boolean, mot: string) => Promise<SemainePerso>;
  chantiers: (recherche?: string) => Promise<AffaireRef[]>;
  /** Lieu habituel et jours oubliés. Rien de grave si la lecture échoue : l'écran marche sans. */
  contexte: () => Promise<ContextePerso | null>;
  /** Cette semaine et la suivante, lues dans les plannings de Staffing. */
  planning: () => Promise<MonPlanning>;
};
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
    throw new ErreurHeures("Cet appareil n'a plus accès à votre planning. Rouvrez la page.");
  return r as MonPlanning;
}

function verifier(
  error: { message?: string; code?: string } | null,
  reseau = RESEAU,
  autre = "Lecture des heures impossible, réessayez.",
) {
  if (!error) return;
  const m = error.message ?? "";
  if (!error.code && /fetch|network|load failed/i.test(m)) throw new ErreurHeures(reseau);
  throw new ErreurHeures(m || autre);
}

type ReponseJeton = {
  acces: string;
  prenom?: string;
  semaine?: SemainePerso;
  erreur?: string;
  chantiers?: AffaireRef[];
};
const ACCES_PERDU = "Cet appareil n'a plus accès à vos heures. Rouvrez la page.";

function lireJetonReponse(data: unknown): ReponseJeton {
  const r = data as ReponseJeton;
  if (r.erreur) throw new ErreurHeures(r.erreur);
  if (r.acces !== "ouvert") throw new ErreurHeures(ACCES_PERDU);
  return r;
}

export function adaptateurJeton(jeton: string): AdaptateurHeures {
  return {
    cle: `tel-${jeton.slice(0, 8)}`,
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
  };
}

export function adaptateurCompte(userId: string): AdaptateurHeures {
  const lire = (data: unknown) => {
    const r = data as { prenom: string | null; semaine: SemainePerso | null };
    if (!r.semaine) throw new ErreurHeures(SANS_FICHE);
    return { prenom: r.prenom ?? "", semaine: r.semaine };
  };
  return {
    cle: `compte-${userId.slice(0, 8)}`,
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
  };
}
