/** Appels et petites pièces des pages RH. Tous les droits sont en base (fonctions rh_*). */
import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { rpcHeures } from "@/components/heures-equipe/commun";
import { NOM_STATUT, TON_STATUT, type EtatJour } from "@/lib/rh";

export const rpcRh = rpcHeures;
export const useRh = <T,>(cle: readonly unknown[], nom: string, args?: Record<string, unknown>, actif = true) =>
  useQuery({ queryKey: ["rh", ...cle], queryFn: () => rpcRh<T>(nom, args), enabled: actif, staleTime: 15_000, retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false });
/** Une action, son message, puis une relecture de tout ce qui est affiché. Un refus de la base s'affiche tel quel. */
export function useActionRh() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ faire }: { faire: () => Promise<unknown>; ok?: string; apres?: (r: never) => void }) => faire(),
    onSuccess: async (r, v) => { if (v.ok) toast.success(v.ok); v.apres?.(r as never); await qc.invalidateQueries({ queryKey: ["rh"] }); },
    onError: (e: Error) => toast.error(e.message, { duration: 9000 }),
  });
}
const TONS = { ok: "bg-emerald-500/15 text-emerald-800", attente: "bg-sky-500/15 text-sky-900", alerte: "bg-red-500/15 text-red-800", neutre: "bg-muted text-muted-foreground", orange: "bg-amber-500/20 text-amber-900" } as const;
export const Pastille = ({ ton, children }: { ton: keyof typeof TONS; children: ReactNode }) => <span className={`inline-block rounded-full px-2.5 py-1 text-xs font-medium ${TONS[ton]}`}>{children}</span>;
export const PastilleStatut = ({ statut }: { statut: EtatJour }) => <Pastille ton={TON_STATUT[statut]}>{NOM_STATUT[statut]}</Pastille>;
export const Carte = ({ titre, children, actions, id }: { titre?: string; children: ReactNode; actions?: ReactNode; id?: string }) => (
  <section id={id} aria-label={titre} className="space-y-3 rounded-xl border border-border bg-card p-4">
    {(titre || actions) && <div className="flex flex-wrap items-center justify-between gap-2">{titre && <h2 className="text-lg font-semibold">{titre}</h2>}{actions && <div className="flex flex-wrap gap-2">{actions}</div>}</div>}
    {children}
  </section>
);
export const CHAMP = "h-11 w-full rounded-lg border border-input bg-card px-3 text-[15px] focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-60";
export const Champ = ({ label, children, large }: { label: string; children: ReactNode; large?: boolean }) => (
  <label className={`block space-y-1 text-sm ${large ? "sm:col-span-2" : ""}`}><span className="block font-medium">{label}</span>{children}</label>
);
export function telecharger(nom: string, contenu: BlobPart, type = "text/csv;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([contenu], { type })), a = document.createElement("a");
  a.href = url; a.download = nom; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
export async function copier(texte: string, ok = "Copié.") { try { await navigator.clipboard.writeText(texte); toast.success(ok); } catch { toast.error("La copie est bloquée : sélectionnez le texte à la main."); } }
export const decalerMois = (iso: string, n: number) => { const d = new Date(`${iso.slice(0, 7)}-01T12:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
export const finMois = (iso: string) => { const d = new Date(`${decalerMois(iso, 1)}T12:00:00Z`); d.setUTCDate(0); return d.toISOString().slice(0, 10); };
export const nomMoisAnnee = (iso: string) => new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${iso.slice(0, 7)}-01T12:00:00Z`)).replace(/^./, (c) => c.toUpperCase());
