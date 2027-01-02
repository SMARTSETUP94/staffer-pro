/** Au bureau, sur une fiche ouverte : ses anciennes versions, retirer une photo ou la fiche. */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { History, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { lireFiche, retirerFiche, retirerPhotoCarnet } from "@/lib/carnet/carnet.functions";
import { referenceLisible, type Fiche } from "@/lib/carnet/regles";
import { jour } from "./VueFiche";

const dire = (e: unknown) => toast.error(e instanceof Error ? e.message : "Action impossible");

export function ActionsFiche({ fiche, ecrire, cle, onRetiree }: { fiche: Fiche; ecrire: boolean; cle: readonly unknown[]; onRetiree: () => void }) {
  const qc = useQueryClient();
  const retirer = useServerFn(retirerFiche), oterPhoto = useServerFn(retirerPhotoCarnet), lire = useServerFn(lireFiche);
  const [versions, setVersions] = useState(false); const [confirmer, setConfirmer] = useState(false); const [occupe, setOccupe] = useState(false);
  const detail = useQuery({ queryKey: [...cle, "fiche", fiche.id, fiche.version], enabled: versions, retry: false, queryFn: () => lire({ data: { id: fiche.id } }) });
  const derniere = fiche.photos[fiche.photos.length - 1];
  return (
    <div className="w-full space-y-3">
      <div className="flex flex-wrap gap-2">
        {fiche.version > 1 && <Button variant="ghost" size="sm" aria-expanded={versions} onClick={() => setVersions((v) => !v)}><History />Anciennes versions</Button>}
        {ecrire && derniere && <Button variant="ghost" size="sm" disabled={occupe} onClick={() => { setOccupe(true); void oterPhoto({ data: { id: derniere.id } }).then(() => qc.invalidateQueries({ queryKey: cle })).catch(dire).finally(() => setOccupe(false)); }}><Trash2 />Retirer la dernière photo</Button>}
        {ecrire && !fiche.retiree && <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setConfirmer(true)}><Trash2 />Retirer la fiche</Button>}
      </div>
      {versions && (
        <ul className="space-y-2 text-sm" aria-label="Anciennes versions">
          {detail.isPending && <li>Chargement…</li>}
          {detail.data?.versions.map((v) => (
            <li key={v.version} className="rounded-md border border-border p-2">
              <p className="font-semibold">Version {v.version} · {v.par}, le {jour(v.le)}</p>
              <p className="text-muted-foreground break-words">{[v.fiche.nom, referenceLisible(v.fiche), v.fiche.produit, v.fiche.brillance].filter(Boolean).join(" · ")}</p>
              {v.fiche.recette.length > 0 && <p className="break-words">{v.fiche.recette.map((r) => [r.nom, r.quantite, r.unite].filter(Boolean).join(" ")).join(" ; ")}</p>}
            </li>
          ))}
        </ul>
      )}
      <AlertDialog open={confirmer} onOpenChange={setConfirmer}>
        <AlertDialogContent>
          <AlertDialogHeader><AlertDialogTitle>Retirer « {fiche.nom} » du carnet ?</AlertDialogTitle>
            <AlertDialogDescription>La fiche ne sera plus proposée ni modifiable. Rien n’est effacé.</AlertDialogDescription></AlertDialogHeader>
          <AlertDialogFooter><AlertDialogCancel disabled={occupe}>Annuler</AlertDialogCancel>
            <Button variant="destructive" disabled={occupe} onClick={() => {
              setOccupe(true);
              void retirer({ data: { id: fiche.id, version: fiche.version } }).then(async (r) => {
                await qc.invalidateQueries({ queryKey: cle });
                if (r.conflit) toast.error("La fiche vient d’être corrigée : relisez-la avant de la retirer.");
                else { toast.success("Fiche retirée"); onRetiree(); }
                setConfirmer(false);
              }).catch(dire).finally(() => setOccupe(false));
            }}>Retirer</Button></AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
