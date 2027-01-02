/** Coller plusieurs lignes (relues avant d'ajouter) et « Une ligne par pièce ». Rien n'est ajouté tout seul. */
import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { enregistrerVisuels } from "@/lib/visuels/visuels.functions";
import { dimensionsPiece, lireCollage, resumeLigne } from "@/lib/visuels/collage";
import { format, type LigneVisuel } from "@/lib/visuels/regles";
import type { Piece } from "@/lib/fabrication/contracts";
import { dire, useApresGeste } from "./outils";

function useAjouter(affaireId: string, onFermer: () => void) {
  const ecrire = useServerFn(enregistrerVisuels);
  const { recharger } = useApresGeste(affaireId);
  const [occupe, setOccupe] = useState(false);
  return {
    occupe,
    async ajouter(lignes: LigneVisuel[]) {
      setOccupe(true);
      try {
        const r = await ecrire({ data: { affaireId, lignes } });
        await recharger();
        toast.success(`${r.ajoutes.length} visuel${r.ajoutes.length > 1 ? "s" : ""} ajouté${r.ajoutes.length > 1 ? "s" : ""}`);
        onFermer();
      } catch (e) { dire(e); } finally { setOccupe(false); }
    },
  };
}

export function DialogueCollage({ affaireId, onFermer }: { affaireId: string; onFermer: () => void }) {
  const [texte, setTexte] = useState("");
  const [relu, setRelu] = useState(false);
  const { occupe, ajouter } = useAjouter(affaireId, onFermer);
  const lectures = useMemo(() => (relu ? lireCollage(texte) : []), [relu, texte]);
  const bonnes = lectures.flatMap((l) => (l.ligne ? [l.ligne] : []));
  const ratees = lectures.filter((l) => !l.ligne);
  return (
    <Dialog open onOpenChange={(o) => !o && !occupe && onFermer()}>
      <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Coller plusieurs lignes</DialogTitle>
          <DialogDescription>Depuis un mail ou un tableur, une ligne par visuel. Exemple : « Panneau A 2400x1200 x2 mat ».</DialogDescription>
        </DialogHeader>
        <Textarea aria-label="Lignes à coller" rows={7} value={texte} onChange={(e) => { setTexte(e.target.value); setRelu(false); }} />
        {relu && (
          <div className="space-y-3 text-sm" role="status">
            <p className="font-semibold">{bonnes.length} comprise{bonnes.length > 1 ? "s" : ""}, {ratees.length} à reprendre.</p>
            <ul className="space-y-1">{bonnes.map((l, i) => <li key={i}>✓ {resumeLigne(l)}</li>)}</ul>
            {ratees.length > 0 && (
              <div className="border-l-4 border-warning bg-warning/10 p-3">
                <p className="font-semibold">Non ajoutées (corrigez le texte puis relisez) :</p>
                <ul className="mt-1 space-y-1">{ratees.map((l, i) => <li key={i} className="break-words">« {l.texte} » : {l.raison}</li>)}</ul>
              </div>
            )}
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" disabled={occupe} onClick={onFermer}>Annuler</Button>
          {!relu ? <Button disabled={!texte.trim()} onClick={() => setRelu(true)}>Relire</Button>
            : <Button disabled={occupe || !bonnes.length} onClick={() => void ajouter(bonnes)}>Ajouter {bonnes.length} ligne{bonnes.length > 1 ? "s" : ""}</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function DialoguePieces({ affaireId, pieces, onFermer }: { affaireId: string; pieces: readonly Piece[]; onFermer: () => void }) {
  const { occupe, ajouter } = useAjouter(affaireId, onFermer);
  const [choisies, setChoisies] = useState(() => new Set(pieces.map((p) => p.id)));
  const lignes = pieces.map((p) => ({ piece: p, dim: dimensionsPiece(p.dimensions) }));
  const retenues = lignes.filter((l) => choisies.has(l.piece.id));
  return (
    <Dialog open onOpenChange={(o) => !o && !occupe && onFermer()}>
      <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Une ligne par pièce</DialogTitle>
          <DialogDescription>Les pièces où l’Impression est active et sans visuel. La dimension proposée sera marquée « à vérifier ».</DialogDescription>
        </DialogHeader>
        <ul className="space-y-1">
          {lignes.map(({ piece: p, dim }) => (
            <li key={p.id}>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={choisies.has(p.id)}
                  onChange={(e) => setChoisies((s) => { const n = new Set(s); if (e.target.checked) n.add(p.id); else n.delete(p.id); return n; })} />
                <span className="min-w-0 break-words">{p.code ? `${p.code} · ` : ""}{p.nom} : {dim ? format(dim) : "format à préciser"}</span>
              </label>
            </li>
          ))}
        </ul>
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={occupe} onClick={onFermer}>Annuler</Button>
          <Button disabled={occupe || !retenues.length} onClick={() => void ajouter(retenues.map(({ piece: p, dim }) => ({
            nom: (p.code ? `${p.code} · ${p.nom}` : p.nom).slice(0, 200), piece_id: p.id, largeur_mm: dim?.largeur_mm ?? null, hauteur_mm: dim?.hauteur_mm ?? null,
            exemplaires: Math.min(999, Math.max(1, Math.round(p.quantite))), a_verifier: Boolean(dim),
          })))}>Ajouter {retenues.length} ligne{retenues.length > 1 ? "s" : ""}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
