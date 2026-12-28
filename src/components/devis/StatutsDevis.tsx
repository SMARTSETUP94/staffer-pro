import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Ban, Eye, Info } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  blocageRetourBrouillon, erreurMotifRetourBrouillon, estARelire, MOTIF_RETOUR_BROUILLON_MAX, referencesDevis, type ReferenceDevis,
} from "@/lib/devis/statuts";

// La colonne « À relire » et la fonction de retour en brouillon arrivent avec la migration des statuts ;
// le client typé ne les connaît pas avant, et tout ce qui en dépend reste masqué tant qu'elles sont absentes.
type Rpc = <T>(fn: string, args: Record<string, unknown>) => Promise<{ data: T | null; error: { message: string; code?: string } | null }>;
const rpc = (supabase as unknown as { rpc: Rpc }).rpc.bind(supabase) as Rpc;
type Lecture = { select: (c: string) => { in: (c: string, v: string[]) => { not: (c: string, o: string, v: null) => Promise<{ data: { id: string }[] | null; error: unknown }> }; limit: (n: number) => Promise<{ error: unknown }> } };
const devisLibre = () => supabase.from("devis") as unknown as Lecture;
const INDISPONIBLE = "Cette action n’est pas encore disponible (mise à jour de la base en attente).";

export type InfoStatutDevis = { aRelire: boolean; references: ReferenceDevis[] };
const lots = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

/** Mention « À relire » et numéros ProGBat / Pennylane des devis donnés (deux lectures par liste, la seconde tolérante). */
export function useInfosStatutDevis(ids: string[], etat = "") {
  const key = [...ids].sort().join(",");
  return useQuery({
    // « etat » (statuts et numéros connus de l'appelant) relance la lecture dès qu'un devis change de statut.
    queryKey: ["devis-infos-statut", key, etat], enabled: ids.length > 0, placeholderData: (avant) => avant,
    queryFn: async () => {
      const out = new Map<string, InfoStatutDevis>();
      for (const lot of lots(ids, 80)) {
        const [base, relire] = await Promise.all([
          supabase.from("devis").select("id,cree_par_mcp,statut_redaction,numero_progbat,pennylane_numero,pennylane_lien,pennylane_quote_id").in("id", lot),
          devisLibre().select("id,a_relire_le").in("id", lot).not("a_relire_le", "is", null),
        ]);
        if (base.error) throw base.error;
        const marques = new Set(relire.error ? [] : (relire.data ?? []).map((r) => r.id));
        for (const d of base.data ?? []) out.set(d.id, {
          aRelire: estARelire({ cree_par_mcp: d.cree_par_mcp, statut_redaction: d.statut_redaction, a_relire_le: marques.has(d.id) ? "oui" : null }),
          references: referencesDevis(d),
        });
      }
      return out;
    },
  });
}

/** Vrai une fois la migration des statuts appliquée (la colonne « À relire » et la fonction arrivent ensemble). */
export function useRetourBrouillonDisponible(enabled: boolean) {
  return useQuery({
    queryKey: ["devis-statuts-simplifies"], enabled, retry: false, staleTime: 10 * 60_000,
    queryFn: async () => !(await devisLibre().select("a_relire_le").limit(1)).error,
  }).data === true;
}

export function BadgeARelire() {
  return <Badge variant="outline" className="ml-1 gap-1 border-statut-envoye bg-background align-middle text-[10px] font-semibold text-foreground"><Eye className="h-3 w-3" />À relire</Badge>;
}

/** Numéros ProGBat / Pennylane, à côté du statut : une information, plus un statut. */
export function BadgesReferencesDevis({ references, className = "" }: { references: ReferenceDevis[]; className?: string }) {
  if (!references.length) return null;
  return <span className={`inline-flex flex-wrap items-center gap-1 ${className}`}>
    {references.map((r) => {
      const badge = <Badge variant="outline" className="whitespace-nowrap border-border bg-background text-[10px] font-medium text-muted-foreground">{r.texte}</Badge>;
      return r.lien
        ? <a key={r.cle} href={r.lien} target="_blank" rel="noreferrer" className="rounded-md underline-offset-2 hover:underline" aria-label={`${r.texte} — ouvrir`} onClick={(e) => e.stopPropagation()}>{badge}</a>
        : <span key={r.cle}>{badge}</span>;
    })}
  </span>;
}

/** Fenêtre « Repasser en brouillon… » : motif obligatoire inscrit au journal ; refus clair si le devis est déjà parti chez le client. */
export function RepasserBrouillonDialog({ devisId, numero, statut, dateEnvoi, numeroProgbat, pennylaneNumero = null, open, onOpenChange, onDone, onNouvelleVersion }: {
  devisId: string; numero: string; statut: string; dateEnvoi: string | null; numeroProgbat: string | null; pennylaneNumero?: string | null;
  open: boolean; onOpenChange: (o: boolean) => void; onDone: () => void | Promise<void>; onNouvelleVersion?: () => void;
}) {
  const [motif, setMotif] = useState("");
  const [busy, setBusy] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  useEffect(() => { if (open) { setMotif(""); setBusy(false); setRefus(null); } }, [open, devisId]);
  const blocage = refus ?? blocageRetourBrouillon({ statut_redaction: statut, date_envoi: dateEnvoi, numero_progbat: numeroProgbat, pennylane_numero: pennylaneNumero });
  const erreur = erreurMotifRetourBrouillon(motif);
  const confirmer = async () => {
    if (busy || blocage || erreur) return;
    setBusy(true);
    const { error } = await rpc("devis_repasser_brouillon", { _devis_id: devisId, _motif: motif.trim() });
    setBusy(false);
    if (error) {
      const m = error.code === "PGRST202" ? INDISPONIBLE : error.message;
      if (/nouvelle version/i.test(m)) setRefus(m); else toast.error(m);
      return;
    }
    toast.success(`Devis ${numero} repassé en brouillon`);
    onOpenChange(false);
    await onDone();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!busy) onOpenChange(o); }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Repasser en brouillon · {numero}</DialogTitle>
          <DialogDescription>Le devis finalisé redevient modifiable. Le motif est inscrit à l’historique des statuts.</DialogDescription>
        </DialogHeader>
        {blocage ? (
          <p role="alert" className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-foreground"><Ban className="mt-0.5 h-4 w-4 shrink-0 text-destructive" /><span>{blocage}</span></p>
        ) : (<>
          <p className="flex items-start gap-2 rounded-md border bg-muted/40 p-3 text-sm text-foreground"><Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <span>À la prochaine finalisation, les contrôles « Avant de valider » sont rejoués et les montants sont figés de nouveau : le PDF exporté ensuite repart de cette finalisation. Les montants figés actuels sont retirés.</span></p>
          <div className="space-y-1.5">
            <Label htmlFor="motif-retour-brouillon">Motif (obligatoire)</Label>
            <Textarea id="motif-retour-brouillon" rows={3} maxLength={MOTIF_RETOUR_BROUILLON_MAX} value={motif} onChange={(e) => setMotif(e.target.value)} placeholder="Ex. : erreur de quantité repérée avant l’envoi" />
            {motif.length > 0 && erreur && <p className="text-xs text-destructive">{erreur}</p>}
          </div>
        </>)}
        <DialogFooter className="gap-2">
          <Button variant="outline" disabled={busy} onClick={() => onOpenChange(false)}>{blocage ? "Fermer" : "Annuler"}</Button>
          {blocage
            ? onNouvelleVersion && /nouvelle version/i.test(blocage) && <Button onClick={() => { onOpenChange(false); onNouvelleVersion(); }}>Créer une nouvelle version</Button>
            : <Button disabled={busy || !!erreur} onClick={() => void confirmer()}>{busy ? "Enregistrement…" : "Repasser en brouillon"}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
