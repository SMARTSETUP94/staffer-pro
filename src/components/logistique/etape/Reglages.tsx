/** Par type d'étape : le matériel du modèle et ce qui compte comme manquant. Vide au départ. */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { rpcEtape } from "@/lib/etape/client";
import { CRITERES } from "@/lib/etape/regles";
import { ETAPE_LABELS, ETAPE_TYPES, type EtapeType } from "@/lib/logistique/etapes";
import { CLE_DEPART } from "./Manque";

type Reglage = { materiel: { nom: string; quantite: number }[]; criteres: string[] };
type Ligne = { nom: string; quantite: string };

export function Reglages({ onFermer }: { onFermer: () => void }) {
  const qc = useQueryClient();
  const { data, error } = useQuery({ queryKey: ["etape-reglages"], gcTime: 0, queryFn: () => rpcEtape<Record<string, Reglage>>("etape_reglages_lire") });
  const [type, setType] = useState<EtapeType>(ETAPE_TYPES[0]!);
  const [criteres, setCriteres] = useState<string[]>([]);
  const [lignes, setLignes] = useState<Ligne[]>([]);
  const [occupe, setOccupe] = useState(false);
  const [tous, setTous] = useState<Record<string, Reglage> | null>(null);
  useEffect(() => { if (data) setTous(data); }, [data]);
  useEffect(() => {
    const r = tous?.[type];
    setCriteres(r?.criteres ?? []);
    setLignes((r?.materiel ?? []).map((m) => ({ nom: m.nom, quantite: String(m.quantite) })));
  }, [tous, type]);
  const enregistrer = async () => {
    setOccupe(true);
    try {
      const r = await rpcEtape<Record<string, Reglage>>("etape_reglages_ecrire", {
        _type: type,
        _materiel: lignes.filter((l) => l.nom.trim()).map((l) => ({ nom: l.nom.trim(), quantite: l.quantite.replace(",", ".") || "1" })),
        _criteres: criteres,
      });
      setTous(r);
      void qc.invalidateQueries({ queryKey: [CLE_DEPART] });
      toast.success(`Réglage enregistré : ${ETAPE_LABELS[type]}`);
    } catch (e) {
      toast.error("Enregistrement impossible", { description: (e as Error).message });
    } finally {
      setOccupe(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onFermer()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Matériel et manques</DialogTitle>
          <DialogDescription>Réglé par type d'étape. Le matériel s'ajoute aux nouvelles listes « À emporter ».</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">{(error as Error).message}</p>}
        <div>
          <label className="text-sm" htmlFor="reglage-type">Type d'étape</label>
          <select id="reglage-type" className="mt-1 h-10 w-full rounded-md border border-input bg-background px-2 text-sm" value={type} onChange={(e) => setType(e.target.value as EtapeType)}>
            {ETAPE_TYPES.map((t) => <option key={t} value={t}>{ETAPE_LABELS[t]}</option>)}
          </select>
        </div>
        <fieldset className="space-y-1">
          <legend className="text-sm font-semibold">Dire « Il manque » quand manque…</legend>
          {CRITERES.map((c) => (
            <label key={c.id} className="flex min-h-[36px] items-center gap-2 text-sm">
              <input type="checkbox" className="h-5 w-5" checked={criteres.includes(c.id)} onChange={(e) => setCriteres((p) => (e.target.checked ? [...p, c.id] : p.filter((x) => x !== c.id)))} />
              {c.nom}
            </label>
          ))}
        </fieldset>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Matériel à emporter</legend>
          {!lignes.length && <p className="text-sm text-muted-foreground">Aucun matériel réglé pour ce type.</p>}
          {lignes.map((l, i) => (
            <div key={i} className="flex items-end gap-2">
              <label className="min-w-0 flex-1 text-sm">Matériel<Input value={l.nom} maxLength={200} onChange={(e) => setLignes((p) => p.map((x, j) => (j === i ? { ...x, nom: e.target.value } : x)))} /></label>
              <label className="w-20 text-sm">Quantité<Input inputMode="decimal" value={l.quantite} onChange={(e) => setLignes((p) => p.map((x, j) => (j === i ? { ...x, quantite: e.target.value } : x)))} /></label>
              <Button type="button" variant="ghost" aria-label={`Retirer la ligne ${i + 1}`} onClick={() => setLignes((p) => p.filter((_, j) => j !== i))}>Retirer</Button>
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => setLignes((p) => [...p, { nom: "", quantite: "1" }])}>Ajouter du matériel</Button>
        </fieldset>
        <DialogFooter>
          <Button variant="outline" onClick={onFermer}>Fermer</Button>
          <Button disabled={occupe || !tous} onClick={() => void enregistrer()}>Enregistrer ce type</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
