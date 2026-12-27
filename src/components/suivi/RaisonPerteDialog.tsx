import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PERTE_RAISONS } from "@/lib/suivi-commercial";

/** Demande la raison d'une perte. Rien n'est choisi d'avance : la raison vient toujours de la personne. */
export function RaisonPerteDialog({ titre, description, action = "Passer en Perdu", onValider, onFermer }: {
  titre: string; description?: string; action?: string;
  onValider: (raison: string, detail: string) => Promise<void> | void; onFermer: () => void;
}) {
  const [raison, setRaison] = useState("");
  const [detail, setDetail] = useState("");
  const [envoi, setEnvoi] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onFermer(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{titre}</DialogTitle>
          <DialogDescription>{description ?? "Choisissez la raison de la perte."}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label>Raison</Label>
            <Select value={raison} onValueChange={setRaison}>
              <SelectTrigger aria-label="Raison de la perte"><SelectValue placeholder="Choisir…" /></SelectTrigger>
              <SelectContent>{PERTE_RAISONS.map((r) => <SelectItem key={r.value} value={r.value}>{r.label}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="perte-detail">Détail (facultatif)</Label>
            <Textarea id="perte-detail" rows={3} maxLength={1000} value={detail} onChange={(e) => setDetail(e.target.value)} />
          </div>
        </div>
        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={onFermer}>Annuler</Button>
          <Button disabled={!raison || envoi} onClick={async () => { setEnvoi(true); await onValider(raison, detail); setEnvoi(false); }}>{action}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
