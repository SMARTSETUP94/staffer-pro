import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth-context";
import { useCapability } from "@/hooks/use-capability";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { csv, libelleNature, montantDemande, NATURES_FACTURATION, refusDemande } from "@/lib/suivi-commercial";
import { aujourdhuiParis } from "@/lib/bons-commande";
import { dbSuivi, euros, jourFr, useSuiviDisponible } from "./suivi-client";

export type OngletFacturation = "a_demander" | "demandees" | "facturees";
type Demande = { id: string; nature: string; pourcentage: number | null; periode: string | null; libelle: string | null; note: string | null; bon_numero: string | null;
  demandee_le: string; demandee_par: string | null; facture_numero: string | null; facturee_le: string | null };
type Ligne = {
  affaire_id: string; numero: string | null; nom: string | null; client: string | null; statut_affaire: string; date_montage: string | null;
  devis_id: string; devis_numero: string | null; devis_libelle: string | null; date_signature: string | null; livre_le: string | null; montant_ht: number | null; numero_progbat: string | null;
  bons: { id: string; numero: string; mentions_facture: string | null }[]; demandes: Demande[]; pourcentage_demande: number;
  facturation: { emails: string[]; destinataire: string | null; plateforme: string | null; conditions_paiement: string | null; siren_present: boolean };
};
type SansDevis = Demande & { affaire_id: string; numero: string | null; nom: string | null; client: string | null };
type Lecture = { total: number; rows: Ligne[]; sans_devis: SansDevis[] };

async function lire(etat: OngletFacturation, limit: number, offset: number) {
  const { data, error } = await dbSuivi.rpc("facturation_suivi_lire", { _etat: etat, _limit: limit, _offset: offset });
  if (error) throw new Error(error.message);
  return data as Lecture;
}
const demandesDe = (etat: OngletFacturation, l: Ligne) => l.demandes.filter((d) => (etat === "demandees" ? !d.facturee_le : etat === "facturees" ? !!d.facturee_le : true));

function lignesCsv(etat: OngletFacturation, r: Lecture) {
  const entetes = ["Affaire", "Nom", "Client", "Devis", "Signé le", "Montant HT", "Nature", "Part %", "Montant demandé HT", "Demandée le", "N° facture", "Facturée le", "Bons de commande", "E-mails facturation"];
  const demande = (d: Demande, l: Ligne) => [l.numero, l.nom, l.client, l.devis_numero, l.date_signature, l.montant_ht, libelleNature(d.nature), d.pourcentage,
    montantDemande(l.montant_ht, d.nature, d.pourcentage, l.demandes.filter((x) => x.id !== d.id)), d.demandee_le.slice(0, 10), d.facture_numero, d.facturee_le,
    d.bon_numero ?? l.bons.map((b) => b.numero).join(", "), l.facturation.emails.join(", ")];
  const lignes = etat === "a_demander"
    ? r.rows.map((l) => [l.numero, l.nom, l.client, l.devis_numero, l.date_signature, l.montant_ht, null, l.pourcentage_demande, null, null, null, null, l.bons.map((b) => b.numero).join(", "), l.facturation.emails.join(", ")])
    : [...r.rows.flatMap((l) => demandesDe(etat, l).map((d) => demande(d, l))),
       ...r.sans_devis.map((d) => [d.numero, d.nom, d.client, null, null, null, libelleNature(d.nature), d.pourcentage, null, d.demandee_le.slice(0, 10), d.facture_numero, d.facturee_le, d.bon_numero, null])];
  return csv(entetes, lignes);
}

export function PageFacturation({ onglet, onOnglet }: { onglet: OngletFacturation; onOnglet: (o: OngletFacturation) => void }) {
  const disponible = useSuiviDisponible();
  const { roles } = useAuth();
  const admin = roles.includes("admin");
  const redige = useCapability("devis.rediger");
  const [limite, setLimite] = useState(100);
  const [facturer, setFacturer] = useState<Demande | null>(null);
  const [annuler, setAnnuler] = useState<Demande | null>(null);
  const [demander, setDemander] = useState<Ligne | null>(null);
  const q = useQuery({ queryKey: ["facturation", onglet, limite], enabled: disponible, queryFn: () => lire(onglet, limite, 0) });
  const rafraichir = () => { void q.refetch(); };

  async function exporter() {
    try {
      const tout: Lecture = { total: 0, rows: [], sans_devis: [] };
      for (let offset = 0; offset < 20000; offset += 2000) {
        const page = await lire(onglet, 2000, offset);
        tout.rows.push(...page.rows); if (offset === 0) tout.sans_devis = page.sans_devis;
        if (tout.rows.length >= page.total || !page.rows.length) break;
      }
      const url = URL.createObjectURL(new Blob([lignesCsv(onglet, tout)], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url; a.download = `facturation-${onglet}-${aujourdhuiParis()}.csv`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { toast.error("Export impossible", { description: e instanceof Error ? e.message : undefined }); }
  }

  const actionsDemande = (d: Demande) => (
    <div className="flex shrink-0 gap-1">
      {admin && !d.facturee_le && <Button size="sm" onClick={() => setFacturer(d)}>Noter la facture</Button>}
      {(admin || (redige && !d.facturee_le)) && <Button size="sm" variant="ghost" onClick={() => setAnnuler(d)}>Annuler</Button>}
    </div>
  );
  const texteDemande = (d: Demande, l?: Ligne) => {
    const montant = l ? montantDemande(l.montant_ht, d.nature, d.pourcentage, l.demandes.filter((x) => x.id !== d.id)) : null;
    return (
      <div className="min-w-0">
        <p className="break-words"><span className="font-medium">{libelleNature(d.nature)}</span>{d.pourcentage != null ? ` ${Number(d.pourcentage)} %` : ""}{montant != null ? ` — ${euros(montant)} HT` : ""}{d.periode ? ` · ${d.periode}` : ""}</p>
        <p className="break-words text-xs text-muted-foreground">
          {d.libelle ? `${d.libelle} · ` : ""}demandée le {jourFr(d.demandee_le)}{d.demandee_par ? ` par ${d.demandee_par}` : ""}{d.bon_numero ? ` · BC ${d.bon_numero}` : ""}
          {d.facturee_le ? ` · facture ${d.facture_numero} du ${jourFr(d.facturee_le)}` : ""}{d.note ? ` · ${d.note}` : ""}
        </p>
      </div>
    );
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 p-4 md:p-6">
      <PageHeader title="À facturer" />
      {!disponible ? <p className="text-sm italic text-muted-foreground">Cette page n’est pas encore disponible.</p> : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Tabs value={onglet} onValueChange={(v) => onOnglet(v as OngletFacturation)}>
              <TabsList><TabsTrigger value="a_demander">À demander</TabsTrigger><TabsTrigger value="demandees">Demandées</TabsTrigger><TabsTrigger value="facturees">Facturées</TabsTrigger></TabsList>
            </Tabs>
            <Button variant="outline" size="sm" onClick={() => void exporter()} disabled={!q.data}><Download className="mr-1 h-3.5 w-3.5" />Exporter (CSV)</Button>
          </div>
          {q.isLoading ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            : q.isError ? <p className="text-sm text-muted-foreground">Facturation indisponible : {(q.error as Error).message}</p>
            : (
              <div className="space-y-3">
                {q.data!.rows.length + q.data!.sans_devis.length === 0 && <p className="text-sm italic text-muted-foreground">Rien à afficher.</p>}
                {q.data!.rows.map((l) => (
                  <article key={l.devis_id} className="rounded-xl border border-border bg-card p-3 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link to="/affaires/$affaireId" params={{ affaireId: l.affaire_id }} className="break-words font-semibold hover:underline">{l.numero} · {l.client ?? l.nom}</Link>
                        <p className="break-words text-xs text-muted-foreground">{l.nom} · devis {l.devis_numero}{l.numero_progbat ? ` (ProGBat ${l.numero_progbat})` : ""} signé le {jourFr(l.date_signature)}{l.livre_le ? ` · livré le ${jourFr(l.livre_le)}` : l.date_montage ? ` · montage le ${jourFr(l.date_montage)}` : ""}</p>
                      </div>
                      <div className="sm:text-right">
                        <p className="font-semibold">{euros(l.montant_ht)} HT</p>
                        <p className="text-xs text-muted-foreground">demandé : {Number(l.pourcentage_demande)} %</p>
                      </div>
                    </div>
                    {l.bons.map((b) => <p key={b.id} className="mt-1 break-words text-xs">Bon de commande <span className="font-mono">{b.numero}</span>{b.mentions_facture ? ` — à reporter : ${b.mentions_facture}` : ""}</p>)}
                    <p className="mt-1 break-words text-xs text-muted-foreground">
                      {l.facturation.emails.length ? l.facturation.emails.join(", ") : <span className="text-destructive">Pas d’e-mail de facturation</span>}
                      {l.facturation.plateforme ? ` · ${l.facturation.plateforme}` : ""}{l.facturation.conditions_paiement ? ` · ${l.facturation.conditions_paiement}` : ""}
                      {!l.facturation.siren_present && <span className="text-destructive"> · SIREN manquant</span>}
                    </p>
                    {onglet !== "a_demander" && (
                      <ul className="mt-2 divide-y divide-border border-t border-border">
                        {demandesDe(onglet, l).map((d) => <li key={d.id} className="flex flex-col gap-2 py-2 sm:flex-row sm:items-start sm:justify-between">{texteDemande(d, l)}{actionsDemande(d)}</li>)}
                      </ul>
                    )}
                    {onglet === "a_demander" && redige && <div className="mt-2 flex justify-end"><Button size="sm" variant="outline" onClick={() => setDemander(l)}>Demander la facturation</Button></div>}
                  </article>
                ))}
                {q.data!.sans_devis.map((d) => (
                  <article key={d.id} className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3 text-sm sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <Link to="/affaires/$affaireId" params={{ affaireId: d.affaire_id }} className="break-words font-semibold hover:underline">{d.numero} · {d.client ?? d.nom}</Link>
                      {texteDemande(d)}
                    </div>
                    {actionsDemande(d)}
                  </article>
                ))}
                {q.data!.rows.length < q.data!.total && <Button variant="outline" size="sm" onClick={() => setLimite((n) => n + 100)}>Voir plus ({q.data!.rows.length} / {q.data!.total})</Button>}
              </div>
            )}
        </>
      )}
      {facturer && <FactureDialog demande={facturer} onFermer={() => setFacturer(null)} onFait={rafraichir} />}
      {annuler && <AnnulationDialog demande={annuler} onFermer={() => setAnnuler(null)} onFait={rafraichir} />}
      {demander && <DemandeDialog ligne={demander} onFermer={() => setDemander(null)} onFait={rafraichir} />}
    </div>
  );
}

async function ecrire(fonction: string, args: Record<string, unknown>, succes: string, apres: () => void) {
  const { error } = await dbSuivi.rpc(fonction, args);
  if (error) { toast.error("Enregistrement impossible", { description: error.message }); return; }
  toast.success(succes);
  apres();
}

function FactureDialog({ demande, onFermer, onFait }: { demande: Demande; onFermer: () => void; onFait: () => void }) {
  const [numero, setNumero] = useState("");
  const [date, setDate] = useState(aujourdhuiParis);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFermer(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Noter la facture</DialogTitle><DialogDescription>La facture est déjà émise : on note seulement son numéro et sa date.</DialogDescription></DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5"><Label htmlFor="f-numero">Numéro de facture</Label><Input id="f-numero" maxLength={60} value={numero} onChange={(e) => setNumero(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label htmlFor="f-date">Date</Label><Input id="f-date" type="date" max={aujourdhuiParis()} value={date} onChange={(e) => setDate(e.target.value)} /></div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onFermer}>Fermer</Button>
          <Button disabled={!numero.trim() || !date} onClick={() => ecrire("facturation_demande_facturer", { _id: demande.id, _numero: numero.trim(), _date: date }, "Facture notée", () => { onFait(); onFermer(); })}>Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AnnulationDialog({ demande, onFermer, onFait }: { demande: Demande; onFermer: () => void; onFait: () => void }) {
  const [motif, setMotif] = useState("");
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFermer(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Annuler la demande ({libelleNature(demande.nature)})</DialogTitle></DialogHeader>
        <div className="grid gap-1.5"><Label htmlFor="f-motif">Motif</Label><Textarea id="f-motif" rows={3} maxLength={500} value={motif} onChange={(e) => setMotif(e.target.value)} /></div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onFermer}>Fermer</Button>
          <Button variant="destructive" disabled={!motif.trim()} onClick={() => ecrire("facturation_demande_annuler", { _id: demande.id, _motif: motif.trim() }, "Demande annulée", () => { onFait(); onFermer(); })}>Annuler la demande</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DemandeDialog({ ligne, onFermer, onFait }: { ligne: Ligne; onFermer: () => void; onFait: () => void }) {
  const [nature, setNature] = useState("acompte");
  const [part, setPart] = useState("");
  const [periode, setPeriode] = useState("");
  const [libelle, setLibelle] = useState("");
  const [bon, setBon] = useState(ligne.bons[0]?.id ?? "aucun");
  const [note, setNote] = useState("");
  const pct = part.trim() ? Number(part.replace(",", ".")) : null;
  const refus = pct != null && !(pct > 0 && pct <= 100) ? "La part doit être entre 0 et 100 %" : refusDemande(ligne.demandes, nature, pct);
  const montant = montantDemande(ligne.montant_ht, nature, pct, ligne.demandes);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFermer(); }}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>Demander la facturation</DialogTitle><DialogDescription>{ligne.numero} · devis {ligne.devis_numero} · {euros(ligne.montant_ht)} HT</DialogDescription></DialogHeader>
        <div className="grid min-w-0 gap-3">
          <div className="grid gap-1.5"><Label>Nature</Label>
            <Select value={nature} onValueChange={setNature}>
              <SelectTrigger aria-label="Nature"><SelectValue /></SelectTrigger>
              <SelectContent>{NATURES_FACTURATION.map((n) => <SelectItem key={n.value} value={n.value}>{n.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5"><Label htmlFor="d-part">Part (%) — facultative</Label><Input id="d-part" inputMode="decimal" value={part} onChange={(e) => setPart(e.target.value)} />
            {montant != null && <p className="text-xs text-muted-foreground">Soit {euros(montant)} HT</p>}
          </div>
          {nature === "periode" && <div className="grid gap-1.5"><Label htmlFor="d-periode">Période</Label><Input id="d-periode" maxLength={120} value={periode} onChange={(e) => setPeriode(e.target.value)} /></div>}
          <div className="grid gap-1.5"><Label htmlFor="d-libelle">Libellé (facultatif)</Label><Input id="d-libelle" maxLength={300} value={libelle} onChange={(e) => setLibelle(e.target.value)} /></div>
          {ligne.bons.length > 0 && <div className="grid gap-1.5"><Label>Bon de commande</Label>
            <Select value={bon} onValueChange={setBon}>
              <SelectTrigger aria-label="Bon de commande"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="aucun">Aucun</SelectItem>{ligne.bons.map((b) => <SelectItem key={b.id} value={b.id}>{b.numero}</SelectItem>)}</SelectContent>
            </Select>
          </div>}
          <div className="grid gap-1.5"><Label htmlFor="d-note">Note (facultative)</Label><Textarea id="d-note" rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          {refus && <p className="text-sm text-destructive">{refus}</p>}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onFermer}>Fermer</Button>
          <Button disabled={!!refus} onClick={() => ecrire("facturation_demande_creer", { _affaire_id: ligne.affaire_id, _devis_id: ligne.devis_id, _nature: nature, _pourcentage: pct,
            _periode: periode.trim() || null, _libelle: libelle.trim() || null, _bon_commande_id: bon === "aucun" ? null : bon, _note: note.trim() || null }, "Demande envoyée à la comptabilité", () => { onFait(); onFermer(); })}>Demander</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
