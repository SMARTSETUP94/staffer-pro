import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ClipboardList, ExternalLink, Plus } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useCapability } from "@/hooks/use-capability";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { aujourdhuiParis, tableAbsente } from "@/lib/bons-commande";

type Bon = { id: string; numero: string; date_reception: string; mentions_facture: string | null; devis_id: string | null; document_id: string | null;
  note: string | null; created_by: string; annule_le: string | null; motif_annulation: string | null };
type Devis = { id: string; numero: string; version: number };
type Doc = { id: string; filename: string; nom_lisible: string | null; storage_path: string };
const AUCUN = "aucun";
const jour = (d: string) => new Date(d.length === 10 ? `${d}T12:00:00` : d).toLocaleDateString("fr-FR");
// La table arrive avec une migration : les types générés ne la connaissent pas encore.
const db = supabase as unknown as { from: (t: string) => any; rpc: (f: string, a: Record<string, unknown>) => PromiseLike<{ error: { message: string } | null }> };

/** Bons de commande reçus du client, sur la fiche opportunité et à côté des devis. Rien ne s'affiche tant que la table n'existe pas. */
export function BonsCommandeCard({ affaireId }: { affaireId: string }) {
  const sectionAffaires = useCapability("section.affaires");
  const redigeDevis = useCapability("devis.rediger");
  const canWrite = sectionAffaires || redigeDevis;
  const [ajout, setAjout] = useState(false);
  const [annulation, setAnnulation] = useState<Bon | null>(null);

  const bons = useQuery({
    queryKey: ["bons-commande", affaireId],
    retry: false,
    queryFn: async () => {
      const { data, error } = await db.from("affaire_bons_commande")
        .select("id,numero,date_reception,mentions_facture,devis_id,document_id,note,created_by,annule_le,motif_annulation")
        .eq("affaire_id", affaireId).order("date_reception", { ascending: false }).order("id").limit(200);
      if (error) { if (tableAbsente(error)) return null; throw error; }
      return data as Bon[];
    },
  });
  const disponible = Array.isArray(bons.data);
  const lies = useQuery({
    queryKey: ["bons-commande-liens", affaireId, (bons.data ?? []).map((b) => b.id).join("|"), ajout],
    enabled: disponible && (ajout || (bons.data?.length ?? 0) > 0),
    queryFn: async () => {
      const auteurs = [...new Set((bons.data ?? []).map((b) => b.created_by))];
      const [devis, docs, profils] = await Promise.all([
        supabase.rpc("devis_lister", { _affaire_id: affaireId }),
        supabase.from("affaire_documents").select("id,filename,nom_lisible,storage_path").eq("affaire_id", affaireId).is("deleted_at", null).order("uploaded_at", { ascending: false }).limit(200),
        auteurs.length ? supabase.from("profiles").select("id,full_name").in("id", auteurs) : Promise.resolve({ data: [] as { id: string; full_name: string | null }[] }),
      ]);
      const documents = (docs.data ?? []) as Doc[];
      const utiles = documents.filter((d) => (bons.data ?? []).some((b) => b.document_id === d.id));
      const signes = utiles.length ? (await supabase.storage.from("affaires-photos").createSignedUrls(utiles.map((d) => d.storage_path), 3600)).data ?? [] : [];
      return {
        devis: (devis.data ?? []) as Devis[],
        documents,
        liens: new Map(utiles.map((d, i) => [d.id, signes[i]?.signedUrl ?? null])),
        auteurs: new Map((profils.data ?? []).map((p) => [p.id, p.full_name])),
      };
    },
  });

  if (bons.isError) return <p className="text-sm text-muted-foreground">Bons de commande indisponibles pour le moment.</p>;
  if (!disponible) return null;
  const lignes = bons.data ?? [];
  const actifs = lignes.filter((b) => !b.annule_le).length;

  return (
    <section data-testid="bons-commande">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <p className="overline flex items-center gap-2"><ClipboardList className="h-3 w-3" />— Bons de commande ({actifs})</p>
        {canWrite && <Button size="sm" variant="outline" onClick={() => setAjout(true)}><Plus className="mr-1 h-3.5 w-3.5" />Ajouter</Button>}
      </div>
      <div className="rounded-xl border border-border bg-card p-3">
        {lignes.length === 0 ? (
          <p className="text-sm italic text-muted-foreground">Aucun bon de commande enregistré.</p>
        ) : (
          <ul className="divide-y divide-border">
            {lignes.map((b) => {
              const devis = lies.data?.devis.find((d) => d.id === b.devis_id);
              const doc = lies.data?.documents.find((d) => d.id === b.document_id);
              const lien = b.document_id ? lies.data?.liens.get(b.document_id) : null;
              const auteur = lies.data?.auteurs.get(b.created_by);
              return (
                <li key={b.id} className={`flex flex-col gap-2 py-2.5 text-sm sm:flex-row sm:items-start sm:justify-between ${b.annule_le ? "text-muted-foreground" : ""}`}>
                  <div className="min-w-0 space-y-1">
                    <p className="break-words">
                      <span className={`font-mono font-semibold ${b.annule_le ? "line-through" : ""}`}>{b.numero}</span>
                      <span className="ml-2 text-xs text-muted-foreground">reçu le {jour(b.date_reception)}{devis ? ` · devis ${devis.numero} (R${devis.version})` : ""}{auteur ? ` · saisi par ${auteur}` : ""}</span>
                    </p>
                    {b.mentions_facture && <p className="whitespace-pre-wrap break-words"><span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">À reporter sur la facture : </span>{b.mentions_facture}</p>}
                    {b.note && <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">{b.note}</p>}
                    {doc && lien && (
                      <a href={lien} target="_blank" rel="noreferrer" className="inline-flex max-w-full items-center gap-1 text-xs font-semibold text-primary hover:underline">
                        <ExternalLink className="h-3 w-3 shrink-0" /><span className="truncate">{doc.nom_lisible ?? doc.filename}</span>
                      </a>
                    )}
                    {b.annule_le && <p className="break-words text-xs">Annulé le {jour(b.annule_le)} : {b.motif_annulation}</p>}
                  </div>
                  {canWrite && !b.annule_le && <Button size="sm" variant="ghost" className="shrink-0 self-start" onClick={() => setAnnulation(b)}>Annuler</Button>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
      {ajout && <AjoutDialog affaireId={affaireId} devis={lies.data?.devis ?? []} documents={lies.data?.documents ?? []} onFermer={() => setAjout(false)} onFait={() => { void bons.refetch(); }} />}
      {annulation && <AnnulationDialog bon={annulation} onFermer={() => setAnnulation(null)} onFait={() => { void bons.refetch(); }} />}
    </section>
  );
}

function AjoutDialog({ affaireId, devis, documents, onFermer, onFait }: { affaireId: string; devis: Devis[]; documents: Doc[]; onFermer: () => void; onFait: () => void }) {
  const [numero, setNumero] = useState("");
  const [date, setDate] = useState(aujourdhuiParis);
  const [mentions, setMentions] = useState("");
  const [devisId, setDevisId] = useState(AUCUN);
  const [documentId, setDocumentId] = useState(AUCUN);
  const [note, setNote] = useState("");
  const [envoi, setEnvoi] = useState(false);

  async function enregistrer() {
    setEnvoi(true);
    const { error } = await db.rpc("bon_commande_enregistrer", {
      _affaire_id: affaireId, _numero: numero.trim(), _date_reception: date, _devis_id: devisId === AUCUN ? null : devisId,
      _mentions_facture: mentions.trim() || null, _document_id: documentId === AUCUN ? null : documentId, _note: note.trim() || null,
    });
    setEnvoi(false);
    if (error) { toast.error("Enregistrement impossible", { description: error.message }); return; }
    toast.success("Bon de commande enregistré");
    onFait();
    onFermer();
  }

  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFermer(); }}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nouveau bon de commande</DialogTitle>
          <DialogDescription>Le document doit déjà être dans les documents de l’affaire.</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-3">
          <div className="grid gap-1.5"><Label htmlFor="bc-numero">Numéro</Label><Input id="bc-numero" value={numero} maxLength={80} onChange={(e) => setNumero(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label htmlFor="bc-date">Reçu le</Label><Input id="bc-date" type="date" value={date} max={aujourdhuiParis()} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label htmlFor="bc-mentions">Mentions à reporter sur la facture</Label><Textarea id="bc-mentions" value={mentions} maxLength={500} rows={3} onChange={(e) => setMentions(e.target.value)} /></div>
          <div className="grid min-w-0 gap-1.5">
            <Label>Devis concerné</Label>
            <Select value={devisId} onValueChange={setDevisId}>
              <SelectTrigger aria-label="Devis concerné"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={AUCUN}>Aucun</SelectItem>
                {devis.map((d) => <SelectItem key={d.id} value={d.id}>{d.numero} (R{d.version})</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid min-w-0 gap-1.5">
            <Label>Document</Label>
            <Select value={documentId} onValueChange={setDocumentId}>
              <SelectTrigger aria-label="Document" className="min-w-0 [&>span]:truncate"><SelectValue /></SelectTrigger>
              <SelectContent className="max-w-[calc(100vw-3rem)]">
                <SelectItem value={AUCUN}>Aucun</SelectItem>
                {documents.map((d) => <SelectItem key={d.id} value={d.id}>{d.nom_lisible ?? d.filename}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5"><Label htmlFor="bc-note">Note (facultative)</Label><Textarea id="bc-note" value={note} maxLength={500} rows={2} onChange={(e) => setNote(e.target.value)} /></div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onFermer}>Fermer</Button>
          <Button onClick={enregistrer} disabled={envoi || !numero.trim() || !date}>Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AnnulationDialog({ bon, onFermer, onFait }: { bon: Bon; onFermer: () => void; onFait: () => void }) {
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  async function annuler() {
    setEnvoi(true);
    const { error } = await db.rpc("bon_commande_annuler", { _id: bon.id, _motif: motif.trim() });
    setEnvoi(false);
    if (error) { toast.error("Annulation impossible", { description: error.message }); return; }
    toast.success("Bon de commande annulé");
    onFait();
    onFermer();
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFermer(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Annuler le bon de commande {bon.numero}</DialogTitle>
          <DialogDescription>Il reste visible dans l’historique, avec le motif.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5"><Label htmlFor="bc-motif">Motif</Label><Textarea id="bc-motif" value={motif} maxLength={500} rows={3} onChange={(e) => setMotif(e.target.value)} /></div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onFermer}>Fermer</Button>
          <Button variant="destructive" onClick={annuler} disabled={envoi || !motif.trim()}>Annuler le bon</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
