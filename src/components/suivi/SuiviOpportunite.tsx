import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Wallet } from "lucide-react";
import { toast } from "sonner";
import { useCapability } from "@/hooks/use-capability";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { libelleRaison } from "@/lib/suivi-commercial";
import { aujourdhuiParis } from "@/lib/bons-commande";
import { dbSuivi, enregistrerRaison, euros, jourFr, useSuiviDisponible } from "./suivi-client";
import { RaisonPerteDialog } from "./RaisonPerteDialog";

type Budget = { montant_ht: number; annonce_le: string | null; source: string | null };

/** Sur la fiche opportunité : budget annoncé par le client (avec le droit de voir les devis) et raison de la perte. */
export function SuiviOpportunite({ affaireId, phase, statut, canEdit }: { affaireId: string; phase: string; statut: string | null; canEdit: boolean }) {
  const disponible = useSuiviDisponible();
  const voitDevis = useCapability("devis.view");
  const redige = useCapability("devis.rediger");
  const [edition, setEdition] = useState(false);
  const [raisonOuverte, setRaisonOuverte] = useState(false);
  const perdue = phase === "opportunite" && (statut === "perdu" || statut === "termine");

  const montants = useQuery({
    queryKey: ["voit-montants-clients"], enabled: disponible && voitDevis, staleTime: 5 * 60_000,
    queryFn: async () => (await dbSuivi.rpc("voit_montants_clients")).data === true,
  });
  const visible = disponible && voitDevis && montants.data === true;
  const budget = useQuery({
    queryKey: ["budget-client", affaireId], enabled: visible,
    queryFn: async () => {
      const [b, d] = await Promise.all([
        dbSuivi.from("affaire_budgets_client").select("montant_ht,annonce_le,source").eq("affaire_id", affaireId).maybeSingle(),
        dbSuivi.rpc("devis_retenu_pipeline", { _affaire_ids: [affaireId] }),
      ]);
      if (b.error) throw b.error;
      return { budget: (b.data ?? null) as Budget | null, devis: (d.data?.[0] ?? null) as { numero: string | null; net_ht: number | null } | null };
    },
  });
  const perte = useQuery({
    queryKey: ["perte-raison", affaireId], enabled: disponible,
    queryFn: async () => {
      const { data, error } = await dbSuivi.from("affaires").select("perte_raison,perte_detail").eq("id", affaireId).maybeSingle();
      if (error) throw error;
      return data as { perte_raison: string | null; perte_detail: string | null } | null;
    },
  });
  if (!disponible) return null;
  const b = budget.data?.budget ?? null, d = budget.data?.devis ?? null;
  const ecart = b && d?.net_ht != null ? Number(d.net_ht) - Number(b.montant_ht) : null;
  const raison = perte.data?.perte_raison ?? null;

  return (
    <>
      {visible && budget.data && (
        <section data-testid="budget-client">
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
            <p className="overline flex items-center gap-2"><Wallet className="h-3 w-3" />— Budget annoncé par le client</p>
            {(redige || canEdit) && <Button size="sm" variant="outline" onClick={() => setEdition(true)}><Pencil className="mr-1 h-3.5 w-3.5" />{b ? "Modifier" : "Saisir"}</Button>}
          </div>
          <div className="rounded-xl border border-border bg-card p-3 text-sm">
            {b ? (
              <>
                <p className="font-semibold">{euros(b.montant_ht)} HT</p>
                <p className="text-xs text-muted-foreground">{b.annonce_le ? `Annoncé le ${jourFr(b.annonce_le)}` : "Date non précisée"}{b.source ? ` · ${b.source}` : ""}</p>
                {ecart != null && <p className="mt-1 text-xs">Devis retenu {d?.numero} : {euros(d?.net_ht)} — écart {ecart > 0 ? "+" : ""}{euros(ecart)}</p>}
              </>
            ) : <p className="italic text-muted-foreground">Non renseigné.</p>}
          </div>
        </section>
      )}
      {perdue && perte.data !== undefined && (
        <section data-testid="perte-raison" className="rounded-xl border border-border bg-card p-3 text-sm">
          {raison ? (
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="min-w-0 break-words"><span className="font-semibold">Raison de la perte : {libelleRaison(raison)}</span>{perte.data?.perte_detail ? ` — ${perte.data.perte_detail}` : ""}</p>
              <Button size="sm" variant="ghost" onClick={() => setRaisonOuverte(true)}>Modifier</Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="italic text-muted-foreground">Raison de la perte non renseignée.</p>
              <Button size="sm" variant="outline" onClick={() => setRaisonOuverte(true)}>Donner la raison</Button>
            </div>
          )}
        </section>
      )}
      {raisonOuverte && (
        <RaisonPerteDialog titre="Raison de la perte" action="Enregistrer" onFermer={() => setRaisonOuverte(false)}
          onValider={async (r, detail) => { if (await enregistrerRaison(affaireId, r, detail)) { setRaisonOuverte(false); void perte.refetch(); toast.success("Raison enregistrée"); } }} />
      )}
      {edition && <BudgetDialog affaireId={affaireId} budget={b} onFermer={() => setEdition(false)} onFait={() => { void budget.refetch(); }} />}
    </>
  );
}

function BudgetDialog({ affaireId, budget, onFermer, onFait }: { affaireId: string; budget: Budget | null; onFermer: () => void; onFait: () => void }) {
  const [montant, setMontant] = useState(budget ? String(budget.montant_ht) : "");
  const [date, setDate] = useState(budget?.annonce_le ?? aujourdhuiParis());
  const [source, setSource] = useState(budget?.source ?? "");
  const [envoi, setEnvoi] = useState(false);
  const valeur = Number(montant.replace(/\s/g, "").replace(",", "."));
  const valide = montant.trim() !== "" && Number.isFinite(valeur) && valeur >= 0;
  async function enregistrer() {
    setEnvoi(true);
    const { error } = await dbSuivi.rpc("budget_client_enregistrer", { _affaire_id: affaireId, _montant_ht: valeur, _annonce_le: date || null, _source: source.trim() || null });
    setEnvoi(false);
    if (error) { toast.error("Enregistrement impossible", { description: error.message }); return; }
    toast.success("Budget enregistré");
    onFait(); onFermer();
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFermer(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Budget annoncé par le client</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5"><Label htmlFor="budget-montant">Montant HT (€)</Label><Input id="budget-montant" inputMode="decimal" value={montant} onChange={(e) => setMontant(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label htmlFor="budget-date">Annoncé le</Label><Input id="budget-date" type="date" max={aujourdhuiParis()} value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label htmlFor="budget-source">Source</Label><Input id="budget-source" maxLength={300} placeholder="au téléphone, par mail…" value={source} onChange={(e) => setSource(e.target.value)} /></div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onFermer}>Fermer</Button>
          <Button onClick={enregistrer} disabled={!valide || envoi}>Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
