/** Les deux façons de lire « Mon chantier » : le jeton du téléphone (/dispos) ou le compte Staffing. */
import { supabase } from "@/integrations/supabase/client";
import { avecDelai, estPanne, sansReseau } from "@/lib/hors-ligne/etat";
import type { Reponse } from "./types";
import { sondeEtape } from "@/lib/etape/client";
import type { Liste } from "@/lib/etape/regles";

export type AccesChantier = {
  /** « t:fiche » ou « c:compte » : à qui sont les copies du téléphone. */
  qui: string;
  lire: (affaire: string) => Promise<Reponse>;
  /** Les listes « À emporter » où la personne peut cocher. null : pas encore en place, ou pas de réseau. */
  listes?: (affaire: string) => Promise<Liste[] | null>;
  fichier: (document: string) => Promise<Blob>;
};

export const panne = (m = "Pas de réseau.") => Object.assign(new Error(m), { reseau: true });

type Rpc = (
  n: string,
  a: Record<string, unknown>,
) => PromiseLike<{
  data: unknown;
  error: { message: string; code?: string } | null;
  status?: number;
}>;
const rpc: Rpc = (n, a) => (supabase.rpc as unknown as Rpc).call(supabase, n, a);

async function lire(n: string, a: Record<string, unknown>): Promise<Reponse> {
  if (sansReseau()) throw panne();
  let r: Awaited<ReturnType<Rpc>>;
  try {
    r = await avecDelai(rpc(n, a), 8000);
  } catch (e) {
    if (estPanne(e)) throw panne();
    throw e;
  }
  if (r.error) {
    if (r.error.code === "PGRST202") return { acces: "non" };
    if (estPanne(r.error, r.status) || /Trop de tentatives|JWT/i.test(r.error.message))
      throw panne();
    throw new Error(r.error.message);
  }
  const p = r.data as Reponse | null;
  return p?.acces === "ouvert" ? p : { acces: "non" };
}

const listes = (jeton: string | null, affaire: string) =>
  avecDelai(sondeEtape<Liste[]>("etape_emporter_chantier", { _jeton: jeton, _affaire: affaire }), 8000).catch(() => null);

/** Les en-têtes des adresses serveur : le jeton jamais dans l'adresse. */
export async function entetes(
  qui: string,
  jeton: string | null,
): Promise<Record<string, string> | null> {
  if (qui.startsWith("t:")) return jeton ? { "x-chantier-jeton": jeton } : null;
  const { data } = await supabase.auth.getSession();
  const s = data.session;
  return s && s.user.id === qui.slice(2) ? { Authorization: `Bearer ${s.access_token}` } : null;
}

async function fichier(qui: string, jeton: string | null, document: string): Promise<Blob> {
  if (sansReseau()) throw panne();
  const h = await entetes(qui, jeton);
  if (!h) throw panne();
  let r: Response;
  try {
    r = await avecDelai(
      fetch(`/api/public/chantier/fichier?document=${encodeURIComponent(document)}`, {
        headers: h,
        cache: "no-store",
      }),
      60_000,
    );
  } catch {
    throw panne();
  }
  if (r.status === 404) throw new Error("Ce plan n'est plus visible.");
  if (!r.ok) throw panne();
  return r.blob();
}

export function accesTelephone(qui: string, jeton: string): AccesChantier {
  return {
    qui,
    lire: (affaire) => lire("chantier_public_lire", { _jeton: jeton, _affaire: affaire }),
    listes: (affaire) => listes(jeton, affaire),
    fichier: (d) => fichier(qui, jeton, d),
  };
}
export function accesCompte(uid: string): AccesChantier {
  const qui = `c:${uid}`;
  return {
    qui,
    lire: (affaire) => lire("chantier_lire", { _affaire: affaire }),
    listes: (affaire) => listes(null, affaire),
    fichier: (d) => fichier(qui, null, d),
  };
}
