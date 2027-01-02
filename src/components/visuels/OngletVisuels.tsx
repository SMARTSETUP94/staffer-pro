/** L'onglet « Visuels » d'un chantier : la liste, où en est chaque visuel, ce qui manque. */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertTriangle, ClipboardPaste, Copy, History, Layers, MoreHorizontal, Minus, Pencil, Plus, RotateCcw, Scissors, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { enregistrerVisuels, etatVisuel, historiqueVisuels, retirerVisuel } from "@/lib/visuels/visuels.functions";
import {
  aujourdhuiParis, ETATS, etatAffiche, format, jourCourt, matiereFinition, NOM_ETAT, nomImprimeur, phraseEvenement, phraseManques,
  texteRelance, type ListeVisuels, type Visuel,
} from "@/lib/visuels/regles";
import { calculerLes, deborde } from "@/lib/visuels/les";
import type { Piece, Etat as EtatMetier } from "@/lib/fabrication/contracts";
import { AccordVisuel, useAccords } from "./AccordVisuel";
import { phraseLes } from "./DessinLes";
import { DialogueCollage, DialoguePieces } from "./DialoguesAjout";
import { DialogueLes } from "./DialogueLes";
import { DialogueLigne } from "./DialogueLigne";
import { FichierVisuel } from "./FichierVisuel";
import { dire, useApresGeste } from "./outils";

const METIER_IMPRESSION = 9;
const TEINTE: Record<Visuel["etat"], string> = {
  attendu: "border-warning text-warning", recu: "border-border text-foreground", bon: "border-primary text-primary",
  imprime: "border-success text-success", pose: "border-success bg-success/10 text-success",
};

type Ouvert = { genre: "ligne"; visuel?: Visuel } | { genre: "collage" | "pieces" | "relance" | "historique" } | { genre: "les" | "retirer" | "motif"; visuel: Visuel } | null;

export function OngletVisuels({ affaireId, liste, pieces, metiers }: { affaireId: string; liste: ListeVisuels; pieces: readonly Piece[]; metiers: readonly EtatMetier[] }) {
  const [ouvert, setOuvert] = useState<Ouvert>(null);
  const [occupe, setOccupe] = useState(false);
  const [mot, setMot] = useState("");
  const etatFn = useServerFn(etatVisuel), retirer = useServerFn(retirerVisuel), ecrire = useServerFn(enregistrerVisuels);
  const { appliquer, recharger } = useApresGeste(affaireId);
  const accords = useAccords(affaireId, liste.lignes.some((v) => v.lien_demande));
  const modifiable = liste.modifier;
  const lignes = liste.lignes;
  const auj = aujourdhuiParis();
  const fermer = () => setOuvert(null);
  const impression = new Set(metiers.filter((m) => m.metier_id === METIER_IMPRESSION).map((m) => m.piece_id));
  const prises = new Set(lignes.map((v) => v.piece_id));
  const sansVisuel = pieces.filter((p) => !p.est_groupe && impression.has(p.id) && !prises.has(p.id));
  const relance = texteRelance(liste.affaire, lignes);
  const nbVisuels = (documentId: string) => Math.max(1, lignes.filter((v) => v.fichier?.id === documentId).length);

  async function geste(v: Visuel, cible: "bon" | "imprime" | "pose" | "retour", extra: { mot?: string; imprimes?: number } = {}) {
    setOccupe(true);
    try { appliquer(await etatFn({ data: { id: v.id, version: v.version, cible, ...extra } })); }
    catch (e) { dire(e); void recharger(); } finally { setOccupe(false); }
  }
  async function doubler(v: Visuel) {
    setOccupe(true);
    try {
      await ecrire({ data: { affaireId, lignes: [{ nom: `${v.nom} (copie)`.slice(0, 200), piece_id: v.piece_id, largeur_mm: v.largeur_mm, hauteur_mm: v.hauteur_mm, exemplaires: v.exemplaires, matiere: v.matiere, finition: v.finition, attendu_le: v.attendu_le, imprimeur: v.imprimeur, imprimeur_nom: v.imprimeur_nom, promis_le: v.promis_le, mot: v.mot, a_verifier: v.a_verifier }] } });
      await recharger();
    } catch (e) { dire(e); } finally { setOccupe(false); }
  }
  const revenir = (v: Visuel) => { if (v.etat === "bon") { setMot(""); setOuvert({ genre: "motif", visuel: v }); } else void geste(v, "retour"); };
  async function copier() {
    try { await navigator.clipboard.writeText(relance); toast.success("Texte copié"); }
    catch { toast.error("Copie impossible : sélectionnez le texte."); }
  }

  return (
    <section aria-label="Visuels du chantier" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-base font-semibold" role="status">{phraseManques(lignes, liste.affaire.date_montage, auj)}</p>
        <div className="flex flex-wrap gap-2">
          {relance && <Button variant="outline" size="sm" onClick={() => setOuvert({ genre: "relance" })}><Copy />Préparer la relance</Button>}
          {modifiable && <Button size="sm" onClick={() => setOuvert({ genre: "ligne" })}><Plus />Ajouter une ligne</Button>}
          {modifiable && <Button variant="outline" size="sm" onClick={() => setOuvert({ genre: "collage" })}><ClipboardPaste />Coller plusieurs lignes</Button>}
          {modifiable && sansVisuel.length > 0 && <Button variant="outline" size="sm" onClick={() => setOuvert({ genre: "pieces" })}><Layers />Une ligne par pièce ({sansVisuel.length})</Button>}
          <Button variant="ghost" size="sm" onClick={() => setOuvert({ genre: "historique" })}><History />Historique</Button>
        </div>
      </div>

      {!lignes.length && <p className="border-y border-border py-10 text-center text-sm text-muted-foreground">Aucun visuel pour ce chantier.</p>}
      <ul className="space-y-3">
        {lignes.map((v) => {
          const les = v.les && deborde(v.largeur_mm, v.hauteur_mm, v.les) ? calculerLes(v.largeur_mm!, v.hauteur_mm!, v.les) : null;
          return (
            <li key={v.id} className="rounded-md border border-border bg-card p-3 sm:p-4">
              <article aria-label={v.nom} className="grid min-w-0 gap-3 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,0.8fr)]">
                <div className="min-w-0 space-y-1 text-sm">
                  <h3 className="break-words text-base font-semibold">{v.nom}</h3>
                  <p>{format(v)} · {v.exemplaires} ex.{matiereFinition(v) ? ` · ${matiereFinition(v)}` : ""}{v.a_verifier && <span className="ml-2 rounded border border-warning px-1.5 text-xs text-warning">à vérifier</span>}</p>
                  <p className="text-muted-foreground">
                    {[v.piece_nom && `Pièce ${v.piece_code ? `${v.piece_code} · ` : ""}${v.piece_nom}`, v.attendu_le && `attendu le ${jourCourt(v.attendu_le)}`,
                      `imprimé par ${nomImprimeur(v)}`, v.promis_le && `promis le ${jourCourt(v.promis_le)}`].filter(Boolean).join(" · ")}
                  </p>
                  {v.mot && <p className="break-words">« {v.mot} »</p>}
                  {les && <p className="text-muted-foreground">{phraseLes(les)}</p>}
                </div>
                <div className="min-w-0 space-y-2">
                  <FichierVisuel affaireId={affaireId} visuel={v} nbVisuels={nbVisuels} modifiable={modifiable} />
                  <AccordVisuel affaireId={affaireId} visuel={v} demande={accords.demandes.find((d) => d.id === v.lien_demande)} permis={accords.permis} modifiable={modifiable} onCree={() => void accords.recharger()} />
                </div>
                <div className="min-w-0 space-y-2 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <span className={`inline-block rounded border px-2 py-0.5 font-semibold ${TEINTE[v.etat]}`}>{etatAffiche(v)}</span>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Actions ${v.nom}`}><MoreHorizontal /></Button></DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {modifiable && <DropdownMenuItem onSelect={() => setOuvert({ genre: "ligne", visuel: v })}><Pencil />Modifier</DropdownMenuItem>}
                        {modifiable && <DropdownMenuItem onSelect={() => void doubler(v)}><Copy />Doubler</DropdownMenuItem>}
                        {v.largeur_mm && v.hauteur_mm && <DropdownMenuItem onSelect={() => setOuvert({ genre: "les", visuel: v })}><Scissors />Calculer les lés</DropdownMenuItem>}
                        {modifiable && v.etat !== "attendu" && <DropdownMenuItem onSelect={() => revenir(v)}><RotateCcw />Revenir d’un pas</DropdownMenuItem>}
                        {modifiable && <DropdownMenuItem onSelect={() => setOuvert({ genre: "retirer", visuel: v })}><Trash2 />Retirer</DropdownMenuItem>}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                  {v.alerte && <p role="alert" className="flex items-start gap-1.5 font-semibold text-warning"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{v.alerte}</p>}
                  <ol className="text-xs text-muted-foreground">
                    {ETATS.flatMap((e) => (e === "attendu" || !v.jalons[e] ? [] : [<li key={e}>{NOM_ETAT[e]} : {v.jalons[e]!.par}, le {jourCourt(v.jalons[e]!.le)}</li>]))}
                  </ol>
                  {modifiable && v.etat === "recu" && <Button size="sm" disabled={occupe || !v.fichier} onClick={() => void geste(v, "bon")}>Bon à imprimer</Button>}
                  {modifiable && (v.etat === "bon" || v.etat === "imprime") && (
                    <div className="flex items-center gap-2" role="group" aria-label={`Exemplaires imprimés de ${v.nom}`}>
                      <Button variant="outline" size="icon" className="h-9 w-9" aria-label="Un exemplaire de moins" disabled={occupe || v.imprimes === 0} onClick={() => void geste(v, "imprime", { imprimes: v.imprimes - 1 })}><Minus /></Button>
                      <span className="tabular-nums">{v.imprimes} sur {v.exemplaires}</span>
                      <Button variant="outline" size="icon" className="h-9 w-9" aria-label="Un exemplaire imprimé de plus" disabled={occupe || v.imprimes >= v.exemplaires} onClick={() => void geste(v, "imprime", { imprimes: v.imprimes + 1 })}><Plus /></Button>
                    </div>
                  )}
                  {modifiable && v.etat === "imprime" && v.imprimes >= v.exemplaires && <Button size="sm" disabled={occupe} onClick={() => void geste(v, "pose")}>Posé</Button>}
                </div>
              </article>
            </li>
          );
        })}
      </ul>

      {ouvert?.genre === "ligne" && <DialogueLigne key={ouvert.visuel?.id ?? "nouveau"} affaireId={affaireId} visuel={ouvert.visuel} pieces={pieces} onFermer={fermer} />}
      {ouvert?.genre === "collage" && <DialogueCollage affaireId={affaireId} onFermer={fermer} />}
      {ouvert?.genre === "pieces" && <DialoguePieces affaireId={affaireId} pieces={sansVisuel} onFermer={fermer} />}
      {ouvert?.genre === "les" && <DialogueLes affaireId={affaireId} visuel={ouvert.visuel} modifiable={modifiable} onFermer={fermer} />}
      {ouvert?.genre === "historique" && <DialogueHistorique affaireId={affaireId} onFermer={fermer} />}
      {ouvert?.genre === "relance" && (
        <Dialog open onOpenChange={(o) => !o && fermer()}>
          <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
            <DialogHeader><DialogTitle>Relance à copier</DialogTitle><DialogDescription>Staffing n’envoie rien : collez ce texte dans votre mail.</DialogDescription></DialogHeader>
            <Textarea aria-label="Texte de la relance" readOnly rows={12} value={relance} onFocus={(e) => e.currentTarget.select()} />
            <div className="flex justify-end gap-2"><Button variant="outline" onClick={fermer}>Fermer</Button><Button onClick={() => void copier()}><Copy />Copier</Button></div>
          </DialogContent>
        </Dialog>
      )}
      <AlertDialog open={ouvert?.genre === "retirer" || ouvert?.genre === "motif"} onOpenChange={(o) => !o && fermer()}>
        <AlertDialogContent>
          {ouvert?.genre === "retirer" && (
            <>
              <AlertDialogHeader><AlertDialogTitle>Retirer « {ouvert.visuel.nom} » ?</AlertDialogTitle><AlertDialogDescription>La ligne sort de la liste et des tablettes. Elle reste dans l’historique.</AlertDialogDescription></AlertDialogHeader>
              <AlertDialogFooter><AlertDialogCancel>Annuler</AlertDialogCancel><Button disabled={occupe} onClick={() => {
                const v = ouvert.visuel; setOccupe(true);
                void retirer({ data: { id: v.id, version: v.version } }).then((r) => { appliquer(r); fermer(); return recharger(); }).catch(dire).finally(() => setOccupe(false));
              }}>Retirer</Button></AlertDialogFooter>
            </>
          )}
          {ouvert?.genre === "motif" && (
            <>
              <AlertDialogHeader><AlertDialogTitle>Revenir depuis « Bon à imprimer »</AlertDialogTitle><AlertDialogDescription>Un mot est obligatoire.</AlertDialogDescription></AlertDialogHeader>
              <Input aria-label="Pourquoi revenir" value={mot} maxLength={500} onChange={(e) => setMot(e.target.value)} />
              <AlertDialogFooter><AlertDialogCancel>Annuler</AlertDialogCancel><Button disabled={occupe || mot.trim().length < 3} onClick={() => { const v = ouvert.visuel; fermer(); void geste(v, "retour", { mot: mot.trim() }); }}>Revenir à « Reçu »</Button></AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function DialogueHistorique({ affaireId, onFermer }: { affaireId: string; onFermer: () => void }) {
  const lire = useServerFn(historiqueVisuels);
  const q = useQuery({ queryKey: ["visuels-historique", affaireId], gcTime: 0, queryFn: () => lire({ data: { affaireId } }) });
  return (
    <Dialog open onOpenChange={(o) => !o && onFermer()}>
      <DialogContent className="max-h-[85dvh] max-w-xl overflow-y-auto">
        <DialogHeader><DialogTitle>Historique des visuels</DialogTitle><DialogDescription>Les lignes retirées y restent.</DialogDescription></DialogHeader>
        {q.isPending && <p className="text-sm text-muted-foreground">Chargement…</p>}
        {q.isError && <p role="alert" className="text-sm text-destructive">Historique indisponible.</p>}
        <ul className="divide-y divide-border text-sm">
          {q.data?.map((e) => <li key={e.id} className="py-2"><span className="break-words">{phraseEvenement(e)}</span><span className="block text-xs text-muted-foreground">{e.par}, le {jourCourt(e.le)}</span></li>)}
        </ul>
        {q.data && !q.data.length && <p className="text-sm text-muted-foreground">Rien pour le moment.</p>}
      </DialogContent>
    </Dialog>
  );
}
