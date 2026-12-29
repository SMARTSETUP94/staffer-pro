/** Appels et petites pièces de « Mon atelier ». Tous les droits sont en base (fonctions atelier_*). */
import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { rpcHeures } from "@/components/heures-equipe/commun";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CHAMP } from "@/components/rh/commun";
import { METIERS, insec, parUrgence, point, titreChantier, type Chantier, type EtatMetier, type Geste, type Retour } from "@/lib/mon-atelier";

export const useAtelier = <T,>(cle: readonly unknown[], nom: string, args?: Record<string, unknown>, actif = true) =>
  useQuery({ queryKey: ["mon-atelier", ...cle], queryFn: () => rpcHeures<T>(nom, args), enabled: actif, staleTime: 15_000, retry: false });
/** Tout ou rien : un refus n'enregistre rien, et la phrase de la base s'affiche telle quelle. « retour » ajoute un bouton au message (Annuler). */
export function useGestes(apres?: (r: Retour) => void, retour?: (gestes: Geste[]) => { label: string; onClick: () => void }) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (gestes: Geste[]) => { if (!gestes.length) throw new Error("Rien à enregistrer."); return rpcHeures<Retour>("atelier_enregistrer", { _actions: gestes }); },
    onSuccess: async (r, gestes) => {
      if (r.phrases.length) toast.success(insec(r.phrases.slice(0, 3).map(point).join(" ") + (r.phrases.length > 3 ? ` Et ${r.phrases.length - 3} de plus.` : "")), retour ? { duration: 8000, action: retour(gestes) } : undefined);
      for (const a of r.alertes.slice(0, 3)) toast.warning(insec(point(a)), { duration: 9000 });
      apres?.(r); await Promise.all([qc.invalidateQueries({ queryKey: ["mon-atelier"] }), qc.invalidateQueries({ queryKey: ["atelier-compte"] })]);
    },
    onError: (e: Error) => toast.error(insec(e.message), { duration: 9000 }),
  });
}
/** Une feuille qui monte du bas sur un téléphone, une fenêtre au milieu sur un écran large. */
export function Feuille({ titre, aide, onFermer, children }: { titre: string; aide?: string; onFermer: () => void; children: ReactNode }) {
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFermer(); }}>
      <DialogContent className="bottom-0 top-auto flex max-h-[90dvh] max-w-xl translate-y-0 flex-col gap-3 overflow-y-auto rounded-t-2xl p-4 sm:bottom-auto sm:top-[50%] sm:translate-y-[-50%] sm:p-6">
        <DialogHeader className="pr-8 text-left"><DialogTitle className="text-xl leading-snug">{titre}</DialogTitle><DialogDescription className={aide ? "text-sm" : "sr-only"}>{aide ?? titre}</DialogDescription></DialogHeader>
        {children}
      </DialogContent>
    </Dialog>
  );
}
export const Valider = ({ onClick, enCours, disabled, children = "Enregistrer" }: { onClick: () => void; enCours: boolean; disabled?: boolean; children?: ReactNode }) => (
  <Button className="h-12 w-full text-base" disabled={enCours || disabled} onClick={onClick}>{enCours ? "Enregistrement…" : children}</Button>
);
/** Un choix entre deux à cinq réponses, en gros boutons. */
export function Choix<T extends string>({ label, valeur, options, onChange }: { label: string; valeur: T | null; options: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  const longs = options.some(([, n]) => n.length > 13);
  return (
    <div role="group" aria-label={label} className="space-y-1"><span className="block text-sm font-medium">{label}</span>
      <div className="flex flex-wrap gap-2">{options.map(([v, n]) => <Button key={v} type="button" variant={valeur === v ? "default" : "outline"} aria-pressed={valeur === v} className={`h-auto min-h-11 flex-1 whitespace-normal px-3 py-2 leading-tight ${longs ? "basis-[45%]" : "basis-0"}`} onClick={() => onChange(v)}>{n}</Button>)}</div>
    </div>
  );
}
export const ChoixMetier = ({ valeur, onChange, tous, label = "Métier" }: { valeur: number | null; onChange: (m: number | null) => void; tous?: string; label?: string }) => (
  <select aria-label={label} className={CHAMP} value={valeur ?? ""} onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}>{tous !== undefined && <option value="">{tous}</option>}{METIERS.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}</select>
);
export const ChoixChantier = ({ valeur, chantiers, onChange, vide }: { valeur: string | null; chantiers: Pick<Chantier, "id" | "numero" | "nom">[]; onChange: (id: string | null) => void; vide?: string }) => (
  <select aria-label="Chantier" className={CHAMP} value={valeur ?? ""} onChange={(e) => onChange(e.target.value || null)}>{(vide !== undefined || !valeur) && <option value="">{vide ?? "Choisir un chantier"}</option>}{chantiers.map((c) => <option key={c.id} value={c.id}>{titreChantier(c)}</option>)}</select>
);
export const trier = (c: Chantier[]) => [...c].sort(parUrgence);
export const TONS_URGENCE = { rouge: "border-l-red-600", orange: "border-l-amber-500", calme: "border-l-emerald-600", sans_date: "border-l-slate-400", passe: "border-l-slate-400", info: "border-l-sky-600" } as const;
/** L'avancement d'un métier : pièces finies sur pièces totales. */
export function Barre({ m, mien }: { m: EtatMetier; mien: boolean }) {
  const nom = METIERS.find((x) => x.id === m.metier_id)?.nom ?? "", t = m.pieces ?? 0, f = m.finies ?? 0, p = t ? Math.round((100 * f) / t) : 0;
  return (
    <li className={`flex items-center gap-2 text-sm ${mien ? "font-semibold" : "text-muted-foreground"}`}>
      <span className="w-[104px] flex-none truncate">{nom}</span>
      <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden="true"><span className={`block h-full rounded-full ${p === 100 ? "bg-emerald-600" : mien ? "bg-primary" : "bg-slate-400"}`} style={{ width: `${p}%` }} /></span>
      <span className="w-[62px] flex-none text-right tabular-nums">{m.source === "devis" ? "à créer" : `${f} / ${t}`}</span>
    </li>
  );
}
