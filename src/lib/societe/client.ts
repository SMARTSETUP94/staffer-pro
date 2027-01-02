/** Les appels de l'écran. Rien n'est appelé tant que le droit « societe.dossier » n'existe pas (SQL non appliqué). */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { rpcHeures } from "@/components/heures-equipe/commun";
import { supabase } from "@/integrations/supabase/client";
import { useCapabilitiesSet } from "@/hooks/use-capability";
import type { Moi } from "./types";

export const rpcSociete = async <T,>(nom: string, args?: Record<string, unknown>): Promise<T> => {
  try { return await rpcHeures<T>(nom, args); }
  catch (e) { const m = (e as Error).message; throw new Error(/permission denied|Accès refusé/i.test(m) ? "Le dossier de la société n'est pas ouvert à ce compte." : m); }
};
export const useSociete = <T,>(cle: readonly unknown[], nom: string, args?: Record<string, unknown>, actif = true) =>
  useQuery({ queryKey: ["societe", ...cle], queryFn: () => rpcSociete<T>(nom, args), enabled: actif, staleTime: 30_000, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false });
/** Ce que ce compte voit : un seul appel par session, et aucun si le dossier n'est pas en place. */
export function useSocieteMoi() {
  const { data: caps } = useCapabilitiesSet();
  return useQuery({ queryKey: ["societe", "moi"], queryFn: () => rpcSociete<Moi>("societe_moi"), enabled: caps.has("societe.dossier"), staleTime: Infinity, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false });
}
export const useRafraichir = () => { const qc = useQueryClient(); return () => qc.invalidateQueries({ queryKey: ["societe"], predicate: (q) => q.queryKey[1] !== "moi" }); };

/** Une session refusée revient comme une réponse, pas comme une erreur : sans l'identifiant, rien n'a été enregistré. */
export function depose<T extends { id: string }>(r: T): T {
  if (typeof r?.id !== "string" || !r.id) throw new Error("L'envoi n'a pas abouti : rien n'est enregistré. Reconnectez-vous et réessayez.");
  return r;
}
export async function fichierSociete(genre: "papier" | "garantie" | "photo", id: string): Promise<Blob> {
  const { data } = await supabase.auth.getSession();
  const r = await fetch(`/api/public/societe/fichier?genre=${genre}&id=${id}`, { headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` } });
  if (!r.ok) throw new Error("Le fichier ne se télécharge pas. Réessayez.");
  return r.blob();
}
export function telecharger(blob: Blob, nom: string) {
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = nom; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
/** Un seul fichier ZIP ; les PDF et les photos sont déjà compacts, on les range tels quels. */
export async function zipper(fichiers: { nom: string; blob: Blob }[]): Promise<Blob> {
  const { zipSync } = await import("fflate");
  const dans: Record<string, Uint8Array> = {};
  for (const f of fichiers) dans[f.nom] = new Uint8Array(await f.blob.arrayBuffer());
  return new Blob([zipSync(dans, { level: 0 }) as Uint8Array<ArrayBuffer>], { type: "application/zip" });
}
