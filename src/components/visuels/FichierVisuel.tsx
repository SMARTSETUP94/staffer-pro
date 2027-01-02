/** Le fichier d'une ligne : déposer ou choisir, ouvrir, et ce que le contrôle a vu. Le contrôle reste dans le navigateur. */
import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, Check, CircleHelp, ExternalLink, FileText, Loader2, RefreshCw, Upload, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { adresseFichierVisuel, controlerVisuel, documentsPourVisuel, relierVisuel } from "@/lib/visuels/visuels.functions";
import { ACCEPTES, controlerFichier, deposerVisuel } from "@/lib/visuels/fichier-navigateur";
import { formatControle } from "@/lib/visuels/controle";
import { NOM_NIVEAU, type Niveau } from "@/lib/visuels/controle-contrat";
import type { Visuel } from "@/lib/visuels/regles";
import { dire, useApresGeste } from "./outils";

const ICONE: Record<Niveau, React.ReactNode> = {
  ok: <Check className="h-4 w-4 text-success" />, a_verifier: <AlertTriangle className="h-4 w-4 text-warning" />,
  illisible: <XCircle className="h-4 w-4 text-destructive" />, manuel: <CircleHelp className="h-4 w-4 text-muted-foreground" />,
};

export function FichierVisuel({ affaireId, visuel, nbVisuels, modifiable }: { affaireId: string; visuel: Visuel; nbVisuels: (documentId: string) => number; modifiable: boolean }) {
  const relier = useServerFn(relierVisuel), controler = useServerFn(controlerVisuel), adresse = useServerFn(adresseFichierVisuel);
  const { appliquer, recharger } = useApresGeste(affaireId);
  const [etape, setEtape] = useState("");
  const [choisir, setChoisir] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function controle(ligne: Visuel) {
    const f = ligne.fichier;
    if (!f) return;
    setEtape("Contrôle du fichier…");
    const { url, nom } = await adresse({ data: { affaireId, documentId: f.id } });
    const r = await controlerFichier(url, nom, f.taille, ligne, nbVisuels(f.id));
    appliquer(await controler({ data: { id: ligne.id, documentId: f.id, controle: r.controle, vignette: r.vignette } }));
  }
  async function poser(documentId: string) {
    const r = await relier({ data: { id: visuel.id, version: visuel.version, documentId } });
    if (appliquer(r)) await controle(r.ligne);
  }
  async function executer(action: () => Promise<void>) {
    try { await action(); } catch (e) { dire(e); void recharger(); } finally { setEtape(""); }
  }
  const deposer = (f: File) => executer(async () => {
    setEtape("Envoi du fichier…");
    await poser(await deposerVisuel(affaireId, f));
  });
  const ouvrir = () => executer(async () => {
    const onglet = window.open("", "_blank");
    const { url } = await adresse({ data: { affaireId, documentId: visuel.fichier!.id } });
    if (onglet) { onglet.opener = null; onglet.location.href = url; } else window.location.assign(url);
  });
  const c = visuel.controle;
  const perime = Boolean(c && c.format !== formatControle(visuel));

  return (
    <div className="min-w-0 space-y-2">
      {visuel.fichier ? (
        <div className="flex min-w-0 items-start gap-3">
          {visuel.vignette
            ? <img src={visuel.vignette} alt={`Aperçu de ${visuel.fichier.nom}`} className="h-16 w-16 shrink-0 rounded border border-border bg-card object-contain" />
            : <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded border border-border"><FileText className="h-6 w-6 text-muted-foreground" aria-hidden="true" /></span>}
          <div className="min-w-0 flex-1 text-sm">
            <p className="break-all font-medium">{visuel.fichier.nom}</p>
            <div className="mt-1 flex flex-wrap gap-1">
              <Button variant="ghost" size="sm" onClick={() => void ouvrir()}><ExternalLink />Ouvrir</Button>
              {modifiable && <Button variant="ghost" size="sm" disabled={Boolean(etape)} onClick={() => input.current?.click()}><Upload />Autre fichier</Button>}
              {modifiable && <Button variant="ghost" size="sm" disabled={Boolean(etape)} onClick={() => setChoisir(true)}>Choisir</Button>}
              {modifiable && <Button variant="ghost" size="sm" disabled={Boolean(etape)} onClick={() => void executer(() => controle(visuel))}><RefreshCw />{c ? "Recontrôler" : "Contrôler"}</Button>}
            </div>
          </div>
        </div>
      ) : modifiable ? (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={Boolean(etape)} onClick={() => input.current?.click()}><Upload />Déposer un fichier</Button>
          <Button variant="ghost" size="sm" disabled={Boolean(etape)} onClick={() => setChoisir(true)}>Choisir dans les documents</Button>
        </div>
      ) : <p className="text-sm text-muted-foreground">Aucun fichier.</p>}
      {etape && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />{etape}</p>}
      {visuel.fichier && c && (
        <div className="text-sm">
          <p className="flex items-center gap-1.5 font-semibold">{ICONE[c.niveau]}{NOM_NIVEAU[c.niveau]}{perime && <span className="font-normal text-warning">(le format a changé : à recontrôler)</span>}</p>
          {c.phrases.length > 0 && <ul className="ml-6 list-disc text-muted-foreground">{c.phrases.map((p, i) => <li key={i}>{p}</li>)}</ul>}
        </div>
      )}
      <input ref={input} type="file" className="hidden" accept={ACCEPTES} aria-label={`Fichier de ${visuel.nom}`}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void deposer(f); }} />
      {choisir && <ChoixDocument affaireId={affaireId} onFermer={() => setChoisir(false)} onChoisir={(id) => { setChoisir(false); void executer(async () => { setEtape("Rattachement…"); await poser(id); }); }} />}
    </div>
  );
}

function ChoixDocument({ affaireId, onChoisir, onFermer }: { affaireId: string; onChoisir: (id: string) => void; onFermer: () => void }) {
  const lire = useServerFn(documentsPourVisuel);
  const q = useQuery({ queryKey: ["visuels-documents", affaireId], gcTime: 0, queryFn: () => lire({ data: { affaireId } }) });
  const [recherche, setRecherche] = useState("");
  const liste = (q.data ?? []).filter((d) => d.filename.toLowerCase().includes(recherche.trim().toLowerCase()));
  return (
    <Dialog open onOpenChange={(o) => !o && onFermer()}>
      <DialogContent className="max-h-[85dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Documents du chantier</DialogTitle>
          <DialogDescription>Choisir le fichier reçu pour ce visuel.</DialogDescription>
        </DialogHeader>
        <Input aria-label="Chercher un document" placeholder="Chercher par nom" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
        {q.isPending && <p className="text-sm text-muted-foreground">Chargement…</p>}
        {q.isError && <p role="alert" className="text-sm text-destructive">Documents indisponibles.</p>}
        <ul className="divide-y divide-border">
          {liste.map((d) => (
            <li key={d.id}><Button variant="ghost" className="h-auto w-full justify-start whitespace-normal break-all py-2 text-left" onClick={() => onChoisir(d.id)}><FileText />{d.filename}</Button></li>
          ))}
        </ul>
        {q.data && !liste.length && <p className="text-sm text-muted-foreground">Aucun document.</p>}
      </DialogContent>
    </Dialog>
  );
}
