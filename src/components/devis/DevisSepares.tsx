import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import {
  INTITULE_MAX, TYPES_DEVIS_SEPARES, TYPE_DEVIS_AIDE, TYPE_DEVIS_LABEL, erreurCreationSepare, mentionComplete, resumeTotaux,
  type InfoFamilleDevis, type TotauxAffaireDevis, type TypeDevis, type TypeDevisSepare,
} from "@/lib/devis/separes";
import { mentionAncienNumero } from "@/lib/devis/numero";

// Les fonctions des devis séparés arrivent avec leur migration ; le client typé ne les connaît pas avant,
// et tout ce qui en dépend reste masqué tant qu'elles sont absentes (publier avant la migration est sans effet).
type Rpc = <T>(fn: string, args: Record<string, unknown>) => Promise<{ data: T | null; error: { message: string; code?: string } | null }>;
const rpc = (supabase as unknown as { rpc: Rpc }).rpc.bind(supabase) as Rpc;
const lots = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/** Type, intitulé, référence et révision des devis donnés. `null` tant que la base ne fournit pas la fonction. */
export function useFamillesDevis(ids: string[], etat = "") {
  const key = [...ids].sort().join(",");
  return useQuery({
    queryKey: ["devis-familles", key, etat], enabled: ids.length > 0, retry: false, placeholderData: (avant) => avant,
    queryFn: async () => {
      const out = new Map<string, InfoFamilleDevis>();
      for (const lot of lots(ids, 200)) {
        const { data, error } = await rpc<InfoFamilleDevis[]>("devis_familles_infos", { _devis_ids: lot });
        if (error) return null;
        for (const i of data ?? []) out.set(i.devis_id, i);
      }
      return out;
    },
  });
}
/** Vrai une fois la migration des devis séparés appliquée. */
export function useDevisSeparesDisponibles(enabled = true) {
  return useQuery({
    queryKey: ["devis-separes-disponibles"], enabled, retry: false, staleTime: 10 * 60_000,
    queryFn: async () => !(await rpc("devis_familles_infos", { _devis_ids: [] })).error,
  }).data === true;
}
export type InfoNumeroDevis = { devis_id: string; rang: number | null; anciens_numeros: string[] };
/** Rang et anciens numéros des devis donnés. Carte vide tant que la base ne fournit pas la fonction (numérotation XXXX-YY-RN). */
export function useNumerosDevis(ids: string[], etat = "") {
  const key = [...ids].sort().join(",");
  return useQuery({
    queryKey: ["devis-numeros", key, etat], enabled: ids.length > 0, retry: false, placeholderData: (avant) => avant,
    queryFn: async () => {
      const out = new Map<string, InfoNumeroDevis>();
      for (const lot of lots(ids, 200)) {
        const { data, error } = await rpc<InfoNumeroDevis[]>("devis_numeros_infos", { _devis_ids: lot });
        if (error) return out;
        for (const i of data ?? []) out.set(i.devis_id, { ...i, anciens_numeros: i.anciens_numeros ?? [] });
      }
      return out;
    },
  });
}
/** Vrai une fois la migration de numérotation XXXX-YY-RN appliquée. */
export function useNumerotationDevisDisponible(enabled = true) {
  return useQuery({
    queryKey: ["devis-numerotation-disponible"], enabled, retry: false, staleTime: 10 * 60_000,
    queryFn: async () => !(await rpc("devis_numeros_infos", { _devis_ids: [] })).error,
  }).data === true;
}
/** « anciennement 9610-R2 », en petit, à côté du numéro. Rien si le devis n'a jamais changé de numéro. */
export function AncienNumeroDevis({ anciens, className }: { anciens: readonly string[] | null | undefined; className?: string }) {
  const m = mentionAncienNumero(anciens);
  if (!m) return null;
  return <span className={cn("ml-1 whitespace-nowrap text-xs font-normal text-muted-foreground", className)} title={anciens && anciens.length > 1 ? `Numéros précédents : ${anciens.join(", ")}` : undefined}>({m})</span>;
}
export function useTotauxAffaireDevis(affaireId: string, etat: string, enabled: boolean) {
  return useQuery({
    queryKey: ["devis-affaire-totaux", affaireId, etat], enabled, retry: false, placeholderData: (avant) => avant,
    queryFn: async () => { const { data, error } = await rpc<TotauxAffaireDevis>("devis_affaire_totaux", { _affaire_id: affaireId }); return error ? null : data; },
  });
}

const CLASSES_TYPE: Record<TypeDevis, string> = {
  principal: "border-border bg-muted text-foreground",
  avenant: "border-transparent bg-statut-envoye text-statut-envoye-foreground",
  option: "border-transparent bg-statut-valide text-statut-valide-foreground",
  lot: "border-transparent bg-statut-brouillon text-statut-brouillon-foreground",
};
export function BadgeTypeDevis({ type, className }: { type: TypeDevis; className?: string }) {
  return <Badge variant="outline" className={cn("text-[10px] font-semibold uppercase tracking-wide", CLASSES_TYPE[type], className)}>{TYPE_DEVIS_LABEL[type]}</Badge>;
}
/** Mention d'un devis séparé (« Avenant au devis 9570 — Estrade supplémentaire ») pour l'éditeur et les listes ; rien pour un principal. */
export function MentionDevisSepare({ devisId, className }: { devisId: string; className?: string }) {
  const q = useFamillesDevis([devisId]);
  const i = q.data?.get(devisId);
  const m = mentionComplete(i);
  if (!i || !m) return null;
  return <span className={cn("inline-flex min-w-0 flex-wrap items-center gap-1 text-xs text-muted-foreground", className)}><BadgeTypeDevis type={i.type} /><span className="min-w-0">{m}</span></span>;
}

/** Bandeau des totaux de l'affaire : signé, en cours (fourchette des options concurrentes). Aucun coût ni marge. */
export function TotauxAffaireDevis({ affaireId, etat }: { affaireId: string; etat: string }) {
  const dispo = useDevisSeparesDisponibles();
  const q = useTotauxAffaireDevis(affaireId, etat, dispo);
  if (!q.data || q.data.nb_signes + q.data.nb_ouverts === 0) return null;
  const r = resumeTotaux(q.data);
  return (
    <div aria-label="Totaux des devis de l’affaire" className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm">
      <p className="flex flex-wrap gap-x-4 gap-y-1 font-medium tabular-nums">{r.signe && <span>{r.signe}</span>}{r.ouvert && <span>{r.ouvert}</span>}</p>
      {r.aide && <p className="mt-1 text-xs text-muted-foreground">{r.aide}</p>}
    </div>
  );
}

type LigneListe = { id: string; numero: string; version: number; statut_redaction: string };
type ModeleListe = { id: string; modele_nom: string | null };
/** Fenêtre « Nouveau devis séparé… » : type, devis de référence, intitulé court. Toujours un brouillon ; la base reste l'arbitre. */
export function NouveauDevisSepareDialog({ affaireId, referenceDevisId, open, onOpenChange, onCreated }: {
  affaireId: string; referenceDevisId?: string | null; open: boolean; onOpenChange: (o: boolean) => void; onCreated: (devisId: string) => void;
}) {
  const [type, setType] = useState<TypeDevisSepare | null>(null);
  const [intitule, setIntitule] = useState("");
  const [refFamille, setRefFamille] = useState<string>("");
  const [dansGroupe, setDansGroupe] = useState(false);
  const [modele, setModele] = useState("");
  const [busy, setBusy] = useState(false);
  const numerotation = useNumerotationDevisDisponible(open);
  const liste = useQuery({
    queryKey: ["devis-separe-references", affaireId], enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("devis_lister", { _affaire_id: affaireId });
      if (error) throw error;
      const lignes = (data ?? []) as LigneListe[];
      const infos = await rpc<InfoFamilleDevis[]>("devis_familles_infos", { _devis_ids: lignes.map((l) => l.id) });
      if (infos.error) throw new Error(infos.error.message);
      return { lignes, infos: infos.data ?? [] };
    },
  });
  const modeles = useQuery({
    queryKey: ["devis-modeles-actifs"], enabled: open,
    queryFn: async () => { const { data, error } = await supabase.rpc("devis_modeles_lister", { _actifs_seulement: true }); if (error) throw error; return (data ?? []) as ModeleListe[]; },
  });
  // Références possibles : devis principaux et lots de l'affaire (une ligne par famille), avec leur dernière version et l'état « signé ».
  const references = useMemo(() => {
    const parDevis = new Map((liste.data?.lignes ?? []).map((l) => [l.id, l]));
    const fam = new Map<string, { famille_id: string; type: TypeDevis; numero_base: string; intitule: string | null; signe: boolean; devis_id: string; version: number }>();
    for (const i of liste.data?.infos ?? []) {
      const l = parDevis.get(i.devis_id);
      if (!l || (i.type !== "principal" && i.type !== "lot")) continue;
      const f = fam.get(i.famille_id) ?? { famille_id: i.famille_id, type: i.type, numero_base: i.numero_base, intitule: i.intitule, signe: false, devis_id: l.id, version: -1 };
      if (l.statut_redaction === "signe") f.signe = true;
      if (l.version > f.version && l.statut_redaction !== "refuse") { f.version = l.version; f.devis_id = l.id; }
      fam.set(i.famille_id, f);
    }
    return [...fam.values()].sort((a, b) => a.numero_base.localeCompare(b.numero_base));
  }, [liste.data]);
  useEffect(() => {
    if (!open) return;
    setType(null); setIntitule(""); setDansGroupe(false); setModele("");
  }, [open]);
  useEffect(() => {
    if (!open || refFamille || references.length === 0 || type === "lot") return;
    const voulue = referenceDevisId ? liste.data?.infos.find((i) => i.devis_id === referenceDevisId) : null;
    const cible = voulue ? references.find((r) => r.famille_id === (voulue.type === "principal" || voulue.type === "lot" ? voulue.famille_id : voulue.reference_famille_id)) : null;
    setRefFamille((cible ?? references.find((r) => r.type === "principal") ?? references[0]!).famille_id);
  }, [open, refFamille, references, referenceDevisId, liste.data, type]);
  useEffect(() => { if (!open) setRefFamille(""); }, [open]);

  const reference = references.find((r) => r.famille_id === refFamille) ?? null;
  const avecReference = type !== "lot" || !!refFamille;
  const erreur = erreurCreationSepare({ type, intitule, reference: avecReference ? reference : null, referenceDansGroupe: dansGroupe });
  const creer = async () => {
    if (erreur || !type || busy) return;
    setBusy(true);
    try {
      const { data, error } = await rpc<string>("devis_creer_separe", {
        _affaire_id: affaireId, _type: type, _reference_devis_id: avecReference && reference ? reference.devis_id : null, _intitule: intitule.trim(),
        _reference_dans_groupe: type === "option" && dansGroupe, _modele_id: modele || null,
      });
      if (error || !data) throw new Error(error?.message ?? "Création impossible");
      toast.success("Devis séparé créé en brouillon");
      onOpenChange(false); onCreated(data);
    } catch (e) { toast.error(e instanceof Error ? e.message : "Création impossible"); }
    finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader><DialogTitle>Nouveau devis séparé</DialogTitle>
          <DialogDescription>{numerotation ? "Un devis séparé garde le numéro de l’affaire, suivi de son rang (02, 03…) et de ses propres révisions. Les devis existants de l’affaire ne sont pas modifiés." : "Un devis séparé reçoit son propre numéro et ses propres révisions. Les devis existants de l’affaire ne sont pas modifiés."}</DialogDescription></DialogHeader>
        {liste.isLoading ? <p className="text-sm text-muted-foreground">Chargement…</p> : liste.error ? <p role="alert" className="text-sm text-destructive">Devis de l’affaire indisponibles.</p> : <div className="space-y-4">
          <fieldset className="space-y-2"><legend className="text-sm font-medium">Type</legend>
            {TYPES_DEVIS_SEPARES.map((t) => <label key={t} className={cn("flex cursor-pointer items-start gap-2 rounded-md border p-3 text-sm", type === t ? "border-primary bg-primary/5" : "border-border")}>
              <input type="radio" name="type-devis" className="mt-1" checked={type === t} onChange={() => {
                setType(t); if (t !== "option") setDansGroupe(false);
                // Un lot n'a pas de référence par défaut ; un avenant ou une option en exige une.
                if (t === "lot") setRefFamille(""); else if (!refFamille) setRefFamille((references.find((r) => r.type === "principal") ?? references[0])?.famille_id ?? "");
              }} />
              <span><span className="font-medium">{TYPE_DEVIS_LABEL[t]}</span><span className="block text-xs text-muted-foreground">{TYPE_DEVIS_AIDE[t]}</span></span>
            </label>)}
          </fieldset>
          <div className="space-y-1"><Label htmlFor="devis-separe-reference">Devis de référence{type === "lot" ? " (facultatif)" : ""}</Label>
            <select id="devis-separe-reference" className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm" value={refFamille} onChange={(e) => setRefFamille(e.target.value)}>
              {type === "lot" && <option value="">Aucun</option>}
              {references.map((r) => <option key={r.famille_id} value={r.famille_id}>{r.numero_base} — {TYPE_DEVIS_LABEL[r.type]}{r.intitule ? ` « ${r.intitule} »` : ""}{r.signe ? " (signé)" : ""}</option>)}
            </select>
          </div>
          {type === "option" && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={dansGroupe} disabled={!!reference?.signe} onChange={(e) => setDansGroupe(e.target.checked)} />
            <span>Le devis de référence fait partie du choix<span className="block text-xs text-muted-foreground">Si cette option est signée, le devis {reference?.numero_base ?? "de référence"} passera en « Non retenue », et inversement.</span></span></label>}
          <div className="space-y-1"><Label htmlFor="devis-separe-intitule">Intitulé court</Label>
            <Input id="devis-separe-intitule" value={intitule} maxLength={INTITULE_MAX} placeholder="Ex. Estrade supplémentaire" onChange={(e) => setIntitule(e.target.value)} />
            <p className="text-xs text-muted-foreground">Affiché dans la liste, l’éditeur et le PDF client · {intitule.trim().length}/{INTITULE_MAX}</p></div>
          <div className="space-y-1"><Label htmlFor="devis-separe-modele">Modèle</Label>
            <select id="devis-separe-modele" className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm" value={modele} onChange={(e) => setModele(e.target.value)}>
              <option value="">Devis vierge</option>
              {(modeles.data ?? []).map((m) => <option key={m.id} value={m.id}>{m.modele_nom ?? "Modèle"}</option>)}
            </select></div>
          {type && erreur && <p role="status" className="text-sm text-muted-foreground">{erreur}</p>}
        </div>}
        <DialogFooter><Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>Annuler</Button>
          <Button disabled={busy || !!erreur || liste.isLoading} onClick={() => void creer()}>{busy ? "Création…" : "Créer le brouillon"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
