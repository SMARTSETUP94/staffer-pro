import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Plus, Warehouse } from "lucide-react";
import { toast } from "sonner";
import { useCapability } from "@/hooks/use-capability";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { joursRestants, PERIODICITES } from "@/lib/suivi-commercial";
import { aujourdhuiParis } from "@/lib/bons-commande";
import { dbSuivi, jourFr, useSuiviDisponible } from "./suivi-client";

type Periode = { id: string; debut: string; fin: string; surface_m2: number | null; emplacement: string | null; periodicite: string | null; note: string | null;
  annule_le: string | null; motif_annulation: string | null };
const reste = (n: number) => (n < 0 ? `terminée depuis ${-n} j` : n === 0 ? "se termine aujourd’hui" : `${n} j restants`);

/** Sur une affaire de stockage : période en cours, historique, ajout et annulation. */
export function StockageCard({ affaireId }: { affaireId: string }) {
  const disponible = useSuiviDisponible();
  const sectionAffaires = useCapability("section.affaires");
  const redige = useCapability("devis.rediger");
  const canWrite = sectionAffaires || redige;
  const [ajout, setAjout] = useState(false);
  const [annulation, setAnnulation] = useState<Periode | null>(null);
  const q = useQuery({
    queryKey: ["stockage-periodes", affaireId], enabled: disponible,
    queryFn: async () => {
      const a = await dbSuivi.from("affaires").select("typologie").eq("id", affaireId).maybeSingle();
      if (a.error) throw a.error;
      if (a.data?.typologie !== "stockage") return null;
      const p = await dbSuivi.from("stockage_periodes").select("id,debut,fin,surface_m2,emplacement,periodicite,note,annule_le,motif_annulation")
        .eq("affaire_id", affaireId).order("debut", { ascending: false }).order("id").limit(100);
      if (p.error) throw p.error;
      return (p.data ?? []) as Periode[];
    },
  });
  if (!disponible || !q.data) return null;
  const jour = aujourdhuiParis();
  const actives = q.data.filter((p) => !p.annule_le);
  const courante = actives.find((p) => p.debut <= jour && p.fin >= jour) ?? actives.slice().sort((a, b) => b.fin.localeCompare(a.fin))[0] ?? null;

  return (
    <section data-testid="stockage-periodes">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <p className="overline flex items-center gap-2"><Warehouse className="h-3 w-3" />— Période de stockage</p>
        {canWrite && <Button size="sm" variant="outline" onClick={() => setAjout(true)}><Plus className="mr-1 h-3.5 w-3.5" />Ajouter</Button>}
      </div>
      <div className="rounded-xl border border-border bg-card p-3 text-sm">
        {courante ? (
          <p><span className="font-semibold">Jusqu’au {jourFr(courante.fin)}</span> <span className={joursRestants(courante.fin, jour) <= 30 ? "font-semibold text-destructive" : "text-muted-foreground"}>· {reste(joursRestants(courante.fin, jour))}</span></p>
        ) : <p className="italic text-muted-foreground">Aucune période enregistrée.</p>}
        {q.data.length > 0 && (
          <ul className="mt-2 divide-y divide-border">
            {q.data.map((p) => (
              <li key={p.id} className={`flex flex-col gap-1 py-2 sm:flex-row sm:items-start sm:justify-between ${p.annule_le ? "text-muted-foreground" : ""}`}>
                <div className="min-w-0">
                  <p className={p.annule_le ? "line-through" : ""}>{jourFr(p.debut)} → {jourFr(p.fin)}</p>
                  <p className="break-words text-xs text-muted-foreground">
                    {[p.surface_m2 ? `${Number(p.surface_m2).toLocaleString("fr-FR")} m²` : null, p.emplacement, PERIODICITES.find((x) => x.value === p.periodicite)?.label, p.note].filter(Boolean).join(" · ")}
                    {p.annule_le ? ` · annulée : ${p.motif_annulation}` : ""}
                  </p>
                </div>
                {canWrite && !p.annule_le && <Button size="sm" variant="ghost" className="shrink-0 self-start" onClick={() => setAnnulation(p)}>Annuler</Button>}
              </li>
            ))}
          </ul>
        )}
      </div>
      {ajout && <AjoutPeriode affaireId={affaireId} onFermer={() => setAjout(false)} onFait={() => { void q.refetch(); }} />}
      {annulation && <AnnulationPeriode periode={annulation} onFermer={() => setAnnulation(null)} onFait={() => { void q.refetch(); }} />}
    </section>
  );
}

function AjoutPeriode({ affaireId, onFermer, onFait }: { affaireId: string; onFermer: () => void; onFait: () => void }) {
  const [debut, setDebut] = useState("");
  const [fin, setFin] = useState("");
  const [surface, setSurface] = useState("");
  const [emplacement, setEmplacement] = useState("");
  const [periodicite, setPeriodicite] = useState("aucune");
  const [note, setNote] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const s = surface.trim() ? Number(surface.replace(",", ".")) : null;
  async function enregistrer() {
    setEnvoi(true);
    const { error } = await dbSuivi.rpc("stockage_periode_enregistrer", { _affaire_id: affaireId, _debut: debut, _fin: fin, _surface_m2: s,
      _emplacement: emplacement.trim() || null, _periodicite: periodicite === "aucune" ? null : periodicite, _note: note.trim() || null });
    setEnvoi(false);
    if (error) { toast.error("Enregistrement impossible", { description: error.message }); return; }
    toast.success("Période enregistrée");
    onFait(); onFermer();
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFermer(); }}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>Nouvelle période de stockage</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="grid min-w-0 gap-1.5"><Label htmlFor="st-debut">Début</Label><Input id="st-debut" type="date" value={debut} onChange={(e) => setDebut(e.target.value)} /></div>
            <div className="grid min-w-0 gap-1.5"><Label htmlFor="st-fin">Fin</Label><Input id="st-fin" type="date" min={debut} value={fin} onChange={(e) => setFin(e.target.value)} /></div>
          </div>
          <div className="grid gap-1.5"><Label htmlFor="st-surface">Surface (m²)</Label><Input id="st-surface" inputMode="decimal" value={surface} onChange={(e) => setSurface(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label htmlFor="st-emplacement">Emplacement</Label><Input id="st-emplacement" maxLength={120} value={emplacement} onChange={(e) => setEmplacement(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Périodicité</Label>
            <Select value={periodicite} onValueChange={setPeriodicite}>
              <SelectTrigger aria-label="Périodicité"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="aucune">Non précisée</SelectItem>{PERIODICITES.map((p) => <SelectItem key={p.value} value={p.value}>{p.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5"><Label htmlFor="st-note">Note</Label><Textarea id="st-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onFermer}>Fermer</Button>
          <Button onClick={enregistrer} disabled={envoi || !debut || !fin || fin < debut || (s != null && !(s > 0))}>Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AnnulationPeriode({ periode, onFermer, onFait }: { periode: Periode; onFermer: () => void; onFait: () => void }) {
  const [motif, setMotif] = useState("");
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFermer(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Annuler la période du {jourFr(periode.debut)}</DialogTitle></DialogHeader>
        <div className="grid gap-1.5"><Label htmlFor="st-motif">Motif</Label><Textarea id="st-motif" rows={2} maxLength={500} value={motif} onChange={(e) => setMotif(e.target.value)} /></div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onFermer}>Fermer</Button>
          <Button variant="destructive" disabled={!motif.trim()} onClick={async () => {
            const { error } = await dbSuivi.rpc("stockage_periode_annuler", { _id: periode.id, _motif: motif.trim() });
            if (error) { toast.error("Annulation impossible", { description: error.message }); return; }
            toast.success("Période annulée"); onFait(); onFermer();
          }}>Annuler la période</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Dans « Échéances » : fins de stockage des 92 prochains jours. */
export function FinsDeStockage() {
  const disponible = useSuiviDisponible();
  const jour = aujourdhuiParis();
  const limite = new Date(Date.parse(jour) + 92 * 86400000).toISOString().slice(0, 10);
  const q = useQuery({
    queryKey: ["fins-stockage", jour], enabled: disponible,
    queryFn: async () => {
      const { data, error } = await dbSuivi.from("stockage_periodes").select("id,fin,emplacement,affaire_id,affaires(numero,nom,client,archived_at,statut)")
        .is("annule_le", null).gte("fin", jour).lte("fin", limite).order("fin").order("id").limit(500);
      if (error) throw error;
      return ((data ?? []) as { id: string; fin: string; emplacement: string | null; affaire_id: string; affaires: { numero: string | null; nom: string | null; client: string | null; archived_at: string | null; statut: string | null } | null }[])
        .filter((p) => p.affaires && !p.affaires.archived_at && p.affaires.statut !== "annule");
    },
  });
  if (!disponible || !q.data) return null;
  return (
    <section data-testid="fins-stockage" className="mt-6">
      <p className="overline mb-1.5 flex items-center gap-2"><Warehouse className="h-3 w-3" />— Fins de stockage sur 3 mois ({q.data.length})</p>
      <div className="rounded-xl border border-border bg-card p-3">
        {q.data.length === 0 ? <p className="text-sm italic text-muted-foreground">Aucune fin de stockage à venir.</p> : (
          <ul className="divide-y divide-border">
            {q.data.map((p) => (
              <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
                <Link to="/affaires/$affaireId" params={{ affaireId: p.affaire_id }} className="min-w-0 break-words font-medium hover:underline">
                  {p.affaires?.numero} · {p.affaires?.client ?? p.affaires?.nom}{p.emplacement ? ` · ${p.emplacement}` : ""}
                </Link>
                <span className="text-xs text-muted-foreground">{jourFr(p.fin)} · {reste(joursRestants(p.fin, jour))}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
