import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BellRing, Plus } from "lucide-react";
import { toast } from "sonner";
import { useCapability } from "@/hooks/use-capability";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ResponsableCombobox } from "@/components/affaire/ResponsableCombobox";
import { libelleResultat, libelleType, RAPPEL_RESULTATS, RAPPEL_TYPES } from "@/lib/suivi-commercial";
import { aujourdhuiParis } from "@/lib/bons-commande";
import { dbSuivi, jourFr, useSuiviDisponible } from "./suivi-client";

type Rappel = {
  id: string; type: string; objet: string; note: string | null; echeance: string | null; resultat: string | null; fait_le: string | null; satisfaction: number | null;
  affaire: { numero: string | null; nom: string | null } | null; responsable: { nom: string | null } | null;
};

/** Sur la fiche client : rappels à venir puis passés. */
export function RappelsCard({ clientId }: { clientId: string }) {
  const disponible = useSuiviDisponible();
  const voit = useCapability("clients.view");
  const ecrit = useCapability("clients.update");
  const [ajout, setAjout] = useState(false);
  const [report, setReport] = useState<Rappel | null>(null);
  const [fin, setFin] = useState<Rappel | null>(null);
  const rappels = useQuery({
    queryKey: ["rappels-client", clientId], enabled: disponible && voit,
    queryFn: async () => {
      const { data, error } = await dbSuivi.rpc("rappels_commerciaux_lire", { _etat: "tous", _client_id: clientId, _limit: 200 });
      if (error) throw new Error(error.message);
      return (data?.rows ?? []) as Rappel[];
    },
  });
  if (!disponible || !voit) return null;
  const tous = rappels.data ?? [];
  const aVenir = tous.filter((r) => !r.fait_le), passes = tous.filter((r) => r.fait_le);
  const jour = aujourdhuiParis();
  const rafraichir = () => { void rappels.refetch(); };

  const ligne = (r: Rappel) => (
    <li key={r.id} className="flex flex-col gap-2 py-2.5 text-sm sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 space-y-0.5">
        <p className="break-words font-medium">{r.objet}</p>
        <p className="text-xs text-muted-foreground">
          {libelleType(r.type)}
          {r.echeance && <span className={!r.fait_le && r.echeance <= jour ? "font-semibold text-destructive" : ""}> · pour le {jourFr(r.echeance)}</span>}
          {r.affaire ? ` · ${r.affaire.numero} ${r.affaire.nom ?? ""}` : ""}{r.responsable?.nom ? ` · ${r.responsable.nom}` : ""}
          {r.fait_le ? ` · ${libelleResultat(r.resultat)} le ${jourFr(r.fait_le)}` : ""}{r.satisfaction ? ` · ${r.satisfaction}/5` : ""}
        </p>
        {r.note && <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">{r.note}</p>}
      </div>
      {ecrit && !r.fait_le && (
        <div className="flex shrink-0 gap-1">
          <Button size="sm" variant="ghost" onClick={() => setReport(r)}>Reporter</Button>
          <Button size="sm" variant="outline" onClick={() => setFin(r)}>Terminer</Button>
        </div>
      )}
    </li>
  );

  return (
    <section data-testid="rappels-client">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
        <p className="overline flex items-center gap-2"><BellRing className="h-3 w-3" />— Rappels ({aVenir.length} à venir)</p>
        {ecrit && <Button size="sm" variant="outline" onClick={() => setAjout(true)}><Plus className="mr-1 h-3.5 w-3.5" />Ajouter</Button>}
      </div>
      <div className="rounded-xl border border-border bg-card p-3">
        {rappels.isError ? <p className="text-sm text-muted-foreground">Rappels indisponibles pour le moment.</p>
          : tous.length === 0 ? <p className="text-sm italic text-muted-foreground">Aucun rappel.</p>
          : <>
              {aVenir.length > 0 && <ul className="divide-y divide-border">{aVenir.map(ligne)}</ul>}
              {passes.length > 0 && <details className="mt-2"><summary className="cursor-pointer text-xs font-semibold text-muted-foreground">Passés ({passes.length})</summary><ul className="divide-y divide-border">{passes.map(ligne)}</ul></details>}
            </>}
      </div>
      {ajout && <AjoutRappel clientId={clientId} onFermer={() => setAjout(false)} onFait={rafraichir} />}
      {report && <ReportRappel rappel={report} onFermer={() => setReport(null)} onFait={rafraichir} />}
      {fin && <TerminerRappel rappel={fin} onFermer={() => setFin(null)} onFait={rafraichir} />}
    </section>
  );
}

async function envoyer(fonction: string, args: Record<string, unknown>, succes: string, apres: () => void) {
  const { error } = await dbSuivi.rpc(fonction, args);
  if (error) { toast.error("Enregistrement impossible", { description: error.message }); return; }
  toast.success(succes);
  apres();
}

function AjoutRappel({ clientId, onFermer, onFait }: { clientId: string; onFermer: () => void; onFait: () => void }) {
  const [type, setType] = useState("prospect");
  const [objet, setObjet] = useState("");
  const [note, setNote] = useState("");
  const [echeance, setEcheance] = useState("");
  const [responsable, setResponsable] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFermer(); }}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>Nouveau rappel</DialogTitle></DialogHeader>
        <div className="grid min-w-0 gap-3">
          <div className="grid gap-1.5"><Label>Type</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger aria-label="Type de rappel"><SelectValue /></SelectTrigger>
              <SelectContent>{RAPPEL_TYPES.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5"><Label htmlFor="r-objet">Objet</Label><Input id="r-objet" maxLength={200} value={objet} onChange={(e) => setObjet(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label htmlFor="r-echeance">Échéance</Label><Input id="r-echeance" type="date" value={echeance} onChange={(e) => setEcheance(e.target.value)} /></div>
          <div className="grid min-w-0 gap-1.5"><Label>Responsable</Label><ResponsableCombobox label="Responsable" value={responsable} onChange={setResponsable} /></div>
          <div className="grid gap-1.5"><Label htmlFor="r-note">Note</Label><Textarea id="r-note" maxLength={2000} rows={3} value={note} onChange={(e) => setNote(e.target.value)} /></div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onFermer}>Fermer</Button>
          <Button disabled={envoi || !objet.trim()} onClick={async () => {
            setEnvoi(true);
            await envoyer("rappel_commercial_creer", { _client_id: clientId, _type: type, _objet: objet.trim(), _note: note.trim() || null, _echeance: echeance || null, _responsable_id: responsable }, "Rappel ajouté", () => { onFait(); onFermer(); });
            setEnvoi(false);
          }}>Enregistrer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReportRappel({ rappel, onFermer, onFait }: { rappel: Rappel; onFermer: () => void; onFait: () => void }) {
  const [echeance, setEcheance] = useState(rappel.echeance ?? "");
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFermer(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Reporter : {rappel.objet}</DialogTitle></DialogHeader>
        <div className="grid gap-1.5"><Label htmlFor="r-report">Nouvelle échéance</Label><Input id="r-report" type="date" value={echeance} onChange={(e) => setEcheance(e.target.value)} /></div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onFermer}>Fermer</Button>
          <Button disabled={!echeance} onClick={() => envoyer("rappel_commercial_modifier", { _id: rappel.id, _echeance: echeance }, "Rappel reporté", () => { onFait(); onFermer(); })}>Reporter</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TerminerRappel({ rappel, onFermer, onFait }: { rappel: Rappel; onFermer: () => void; onFait: () => void }) {
  const [resultat, setResultat] = useState("");
  const [note, setNote] = useState("");
  const [satisfaction, setSatisfaction] = useState("aucune");
  const [suite, setSuite] = useState("");
  const [suiteLe, setSuiteLe] = useState("");
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFermer(); }}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>Terminer : {rappel.objet}</DialogTitle></DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5"><Label>Résultat</Label>
            <Select value={resultat} onValueChange={setResultat}>
              <SelectTrigger aria-label="Résultat"><SelectValue placeholder="Choisir…" /></SelectTrigger>
              <SelectContent>{RAPPEL_RESULTATS.map((t) => <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5"><Label htmlFor="r-fait-note">Note (ajoutée à la note existante)</Label><Textarea id="r-fait-note" rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Satisfaction (facultative)</Label>
            <Select value={satisfaction} onValueChange={setSatisfaction}>
              <SelectTrigger aria-label="Satisfaction"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="aucune">Non notée</SelectItem>{[1, 2, 3, 4, 5].map((n) => <SelectItem key={n} value={String(n)}>{n} / 5</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5"><Label htmlFor="r-suite">Suite (facultative)</Label><Input id="r-suite" maxLength={200} value={suite} onChange={(e) => setSuite(e.target.value)} /></div>
          {suite.trim() && <div className="grid gap-1.5"><Label htmlFor="r-suite-le">Échéance de la suite</Label><Input id="r-suite-le" type="date" value={suiteLe} onChange={(e) => setSuiteLe(e.target.value)} /></div>}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onFermer}>Fermer</Button>
          <Button disabled={!resultat || (!!suite.trim() && !suiteLe)} onClick={() => envoyer("rappel_commercial_terminer", {
            _id: rappel.id, _resultat: resultat, _note: note.trim() || null, _satisfaction: satisfaction === "aucune" ? null : Number(satisfaction),
            _suite_objet: suite.trim() || null, _suite_echeance: suite.trim() ? suiteLe : null,
          }, "Rappel terminé", () => { onFait(); onFermer(); })}>Terminer</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
