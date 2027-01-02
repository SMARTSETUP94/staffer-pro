/**
 * Les appels de « L'étape complète ». Sur un compte, rien n'est appelé tant que le droit « logistique.depart.voir »
 * n'existe pas (la proposition le crée). Sur un téléphone accepté, une seule sonde : absente, plus rien n'est demandé.
 */
import { supabase } from "@/integrations/supabase/client";
import { useCapability } from "@/hooks/use-capability";

export const useDepartEnPlace = () => useCapability("logistique.depart.voir");

type Retour = { data: unknown; error: { message: string; code?: string } | null; status?: number };
export const appelEtape = (n: string, a: Record<string, unknown>) =>
  (supabase.rpc as unknown as (n: string, a: Record<string, unknown>) => PromiseLike<Retour>).call(supabase, n, a);

export async function rpcEtape<T>(n: string, a: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await appelEtape(n, a);
  if (error) throw new Error(error.message);
  return data as T;
}

let absente = false;
const enCours = new Map<string, Promise<unknown>>();
/** null : pas encore en place sur cette base (et on ne le redemande plus tant que la page reste ouverte). */
export function sondeEtape<T>(n: string, a: Record<string, unknown>): Promise<T | null> {
  if (absente) return Promise.resolve(null);
  // Deux lectures au même moment (la page qui s'ouvre) partagent la même demande.
  const cle = `${n}|${JSON.stringify(a)}`;
  let p = enCours.get(cle) as Promise<T | null> | undefined;
  if (!p) enCours.set(cle, (p = sonder<T>(n, a).finally(() => enCours.delete(cle))));
  return p;
}
async function sonder<T>(n: string, a: Record<string, unknown>): Promise<T | null> {
  const { data, error } = await appelEtape(n, a);
  if (error) {
    if (error.code === "PGRST202") {
      absente = true;
      return null;
    }
    throw new Error(error.message);
  }
  return data as T;
}
/** Le fichier d'un voyage, servi par l'application à la personne qui part. */
export async function fichierEtape(jeton: string | null, document: string): Promise<Blob> {
  let entetes: Record<string, string>;
  if (jeton) entetes = { "x-chantier-jeton": jeton };
  else {
    const { data } = await supabase.auth.getSession();
    if (!data.session) throw new Error("Reconnectez-vous.");
    entetes = { Authorization: `Bearer ${data.session.access_token}` };
  }
  const r = await fetch(`/api/public/etape/document?document=${encodeURIComponent(document)}`, { headers: entetes, cache: "no-store" });
  if (r.status === 404) throw new Error("Ce document n'est plus visible.");
  if (!r.ok) throw new Error("Lecture impossible. Réessayez.");
  return r.blob();
}
