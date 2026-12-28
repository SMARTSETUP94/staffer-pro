import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Ban, Info } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { libelleStatut } from "@/lib/devis/statuts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  MOTIFS_REFUS_SIGNE, MOTIF_REFUS_SIGNE_LABEL, MOTIF_TEXTE_MAX, consequencesAffichees, erreurMotif, refusPossible,
  type ConsequencesRefus, type LigneHistoriqueStatut, type MotifRefusSigne,
} from "@/lib/devis/refus-signe";

// Ces fonctions arrivent avec la migration « signé → refusé » ; le client typé ne les connaît pas avant.
type Rpc = <T>(fn: string, args: Record<string, unknown>) => Promise<{ data: T | null; error: { message: string; code?: string } | null }>;
const rpc = (supabase as unknown as { rpc: Rpc }).rpc.bind(supabase) as Rpc;
const INDISPONIBLE = "Cette action n’est pas encore disponible (mise à jour de la base en attente).";
const message = (e: { message: string; code?: string }) => (e.code === "PGRST202" ? INDISPONIBLE : e.message);

function useConsequencesRefusSigne(devisId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["devis-refus-signe-consequences", devisId], enabled, retry: false, staleTime: 0, gcTime: 0,
    queryFn: async () => {
      const { data, error } = await rpc<ConsequencesRefus>("devis_refus_signe_consequences", { _devis_id: devisId });
      if (error || !data) throw new Error(error ? message(error) : "Lecture impossible");
      return data;
    },
  });
}

/** La migration livre la lecture et l'écriture ensemble : tant que la lecture est absente, ne proposer aucune action. */
export function useRefusSigneDisponible(devisId: string, enabled: boolean) {
  return useConsequencesRefusSigne(devisId, enabled).data != null;
}

/** Fenêtre de confirmation « signé → refusé » : motif obligatoire, conséquences détectées, raccourci nouvelle version. */
export function RefuserDevisSigneDialog({ devisId, numero, open, onOpenChange, onDone }: {
  devisId: string; numero: string; open: boolean; onOpenChange: (o: boolean) => void;
  onDone: (r: { nouvelleVersionId: string | null }) => void | Promise<void>;
}) {
  const [motif, setMotif] = useState<MotifRefusSigne | "">("");
  const [texte, setTexte] = useState("");
  const [busy, setBusy] = useState<"refus" | "version" | null>(null);
  useEffect(() => { if (open) { setMotif(""); setTexte(""); setBusy(null); } }, [open, devisId]);
  const cons = useConsequencesRefusSigne(devisId, open);
  const lignes = cons.data ? consequencesAffichees(cons.data) : [];
  const possible = !!cons.data && refusPossible(cons.data);
  const erreur = erreurMotif(motif, texte);
  const confirmer = async (nouvelleVersion: boolean) => {
    const m: MotifRefusSigne | "" = nouvelleVersion ? "renegociation" : motif;
    if (busy || !possible || erreurMotif(m, texte)) return;
    setBusy(nouvelleVersion ? "version" : "refus");
    const { data, error } = await rpc<{ nouvelle_version_id: string | null }>("devis_signe_refuser", {
      _devis_id: devisId, _motif: m, _motif_texte: texte.trim() || null, _nouvelle_version: nouvelleVersion,
    });
    setBusy(null);
    if (error) { toast.error(message(error)); void cons.refetch(); return; }
    toast.success(nouvelleVersion ? "Devis refusé · nouvelle version en brouillon créée" : "Devis passé en « Refusé »");
    onOpenChange(false);
    await onDone({ nouvelleVersionId: data?.nouvelle_version_id ?? null });
  };
  const versionPossible = possible && !busy && (motif === "" || motif === "renegociation") && texte.trim().length <= MOTIF_TEXTE_MAX;
  return <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
    <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
      <DialogHeader>
        <DialogTitle>Passer le devis signé en « Refusé » · {numero}</DialogTitle>
        <DialogDescription>À utiliser en cas d’erreur ou de renégociation après signature. Le motif, votre nom et la date sont gardés dans l’historique du devis.</DialogDescription>
      </DialogHeader>
      <section aria-label="Conséquences détectées" className="space-y-2">
        <p className="text-xs font-semibold uppercase text-muted-foreground">Conséquences détectées</p>
        {cons.isLoading ? <p className="text-sm text-muted-foreground">Vérification en cours…</p>
          : cons.error ? <p role="alert" className="text-sm text-destructive">{cons.error.message}</p>
          : <ul className="space-y-2">{lignes.map((l) => <li key={l.cle} data-niveau={l.niveau}
              className={`grid grid-cols-[auto_minmax(0,1fr)] gap-2 rounded-md border p-2 text-sm ${l.niveau === "bloquant" ? "border-destructive/40 bg-destructive/10 text-destructive" : l.niveau === "alerte" ? "border-warning/40 bg-warning/10 text-foreground" : "border-border text-muted-foreground"}`}>
              {l.niveau === "bloquant" ? <Ban className="mt-0.5 h-4 w-4 shrink-0" /> : l.niveau === "alerte" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" /> : <Info className="mt-0.5 h-4 w-4 shrink-0" />}
              <span>{l.texte}{l.cle === "pennylane" && cons.data?.pennylane.lien && <> <a className="underline" href={cons.data.pennylane.lien} target="_blank" rel="noreferrer">Ouvrir dans Pennylane</a></>}</span>
            </li>)}</ul>}
        {cons.data && cons.data.devis.statut !== "signe" && <p role="alert" className="text-sm text-destructive">Ce devis n’est plus signé.</p>}
      </section>
      <div className="space-y-2">
        <Label htmlFor="motif-refus-signe">Motif (obligatoire)</Label>
        <Select value={motif} onValueChange={(v) => setMotif(v as MotifRefusSigne)}>
          <SelectTrigger id="motif-refus-signe" aria-label="Motif du refus"><SelectValue placeholder="Choisir un motif" /></SelectTrigger>
          <SelectContent>{MOTIFS_REFUS_SIGNE.map((m) => <SelectItem key={m} value={m}>{MOTIF_REFUS_SIGNE_LABEL[m]}</SelectItem>)}</SelectContent>
        </Select>
        <Label htmlFor="motif-refus-texte">{motif === "autre" ? "Précision (obligatoire)" : "Précision (facultative)"}</Label>
        <Textarea id="motif-refus-texte" rows={2} maxLength={MOTIF_TEXTE_MAX} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Ex. : le client revoit les quantités" />
        {motif !== "" && erreur && <p role="alert" className="text-sm text-destructive">{erreur}</p>}
      </div>
      <p className="text-xs text-muted-foreground">Aucune pièce ni validation de fabrication n’est supprimée. Rien n’est envoyé au client ni à Pennylane.</p>
      <DialogFooter className="sticky bottom-0 -mx-6 -mb-6 flex-col gap-2 border-t border-border bg-background px-6 py-3 sm:flex-row sm:flex-wrap sm:justify-end">
        <Button variant="outline" disabled={!!busy} onClick={() => onOpenChange(false)}>Annuler</Button>
        <Button variant="outline" disabled={!versionPossible} onClick={() => void confirmer(true)} title="Motif « Renégociation après signature »">
          {busy === "version" ? "Création…" : "Refuser et créer une nouvelle version"}</Button>
        <Button variant="destructive" disabled={!possible || !!busy || !!erreur} onClick={() => void confirmer(false)}>
          {busy === "refus" ? "Enregistrement…" : "Passer en refusé"}</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}

/** Historique des changements de statut tracés (motif, auteur, date). N'affiche rien s'il n'y en a pas. */
export function HistoriqueStatutsDevis({ devisId, statut }: { devisId: string; statut: string }) {
  const q = useQuery({
    queryKey: ["devis-statuts-historique", devisId, statut], retry: false,
    queryFn: async () => {
      const { data, error } = await rpc<LigneHistoriqueStatut[]>("devis_statuts_historique", { _devis_id: devisId });
      if (error) { if (error.code === "PGRST202") return []; throw new Error(error.message); }
      return data ?? [];
    },
  });
  if (!q.data?.length) return null;
  return <ul aria-label="Historique du statut" className="space-y-1 rounded-md border border-border bg-muted/40 p-3 text-sm">
    {q.data.map((h) => <li key={h.id}>
      <strong>{h.de === "a_valider" ? "À valider" : libelleStatut(h.de)} → {libelleStatut(h.vers)}</strong> le {new Date(h.cree_le).toLocaleDateString("fr-FR")} à {new Date(h.cree_le).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })} par {h.auteur_nom}
      {" · "}motif : {h.vers === "refuse" ? `${MOTIF_REFUS_SIGNE_LABEL[h.motif_code as MotifRefusSigne] ?? h.motif_code}${h.motif_texte ? ` — ${h.motif_texte}` : ""}` : h.motif_texte ?? "—"}
      {h.nouvelle_version_id ? " · nouvelle version créée" : ""}
    </li>)}
  </ul>;
}
