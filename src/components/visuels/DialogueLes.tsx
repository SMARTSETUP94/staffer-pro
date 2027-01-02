/** « Calculer les lés » : bobine, recouvrement, sens ; le dessin, la page A4 à imprimer, et l'envoi aux tablettes. */
import { useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { reglerLes } from "@/lib/visuels/visuels.functions";
import { calculerLes } from "@/lib/visuels/les";
import { format, lesSchema, mm, type ReglageLes, type Visuel } from "@/lib/visuels/regles";
import { REGLAGES_VISUELS } from "@/lib/visuels/reglages";
import { DessinLes, ListeLes } from "./DessinLes";
import { dire, useApresGeste } from "./outils";

const echappe = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function DialogueLes({ affaireId, visuel, modifiable, onFermer }: { affaireId: string; visuel: Visuel; modifiable: boolean; onFermer: () => void }) {
  const enregistrer = useServerFn(reglerLes);
  const { appliquer } = useApresGeste(affaireId);
  const [bobine, setBobine] = useState(visuel.les?.bobine.toString() ?? "");
  const [recouvrement, setRecouvrement] = useState(String(visuel.les?.recouvrement ?? REGLAGES_VISUELS.recouvrementMm));
  const [sens, setSens] = useState<ReglageLes["sens"]>(visuel.les?.sens ?? "vertical");
  const [occupe, setOccupe] = useState(false);
  const dessin = useRef<HTMLDivElement>(null);
  const lu = lesSchema.safeParse({ bobine: Number(bobine), recouvrement: Number(recouvrement || Number.NaN), sens });
  const L = visuel.largeur_mm!, H = visuel.hauteur_mm!;
  const d = lu.success ? calculerLes(L, H, lu.data) : null;

  /** Une page A4 : le dessin et la liste, imprimés depuis un cadre caché. */
  function imprimer() {
    if (!d || !dessin.current) return;
    const svg = dessin.current.querySelector("svg")?.outerHTML ?? "";
    const liste = dessin.current.querySelector("ol")?.outerHTML ?? "";
    const cadre = document.createElement("iframe");
    cadre.style.cssText = "position:fixed;width:0;height:0;border:0";
    cadre.setAttribute("aria-hidden", "true");
    cadre.srcdoc = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Lés — ${echappe(visuel.nom)}</title><style>@page{size:A4;margin:14mm}body{font-family:system-ui,sans-serif;color:#000}h1{font-size:18px}svg{width:100%;height:auto;max-height:170mm}ol{font-size:13px}</style></head><body><h1>${echappe(visuel.nom)} · ${echappe(format(visuel))} · bobine ${mm(lu.success ? lu.data.bobine : 0)} mm</h1>${svg}${liste}</body></html>`;
    cadre.onload = () => { cadre.contentWindow?.focus(); cadre.contentWindow?.print(); setTimeout(() => cadre.remove(), 60_000); };
    document.body.appendChild(cadre);
  }
  async function garder(les: ReglageLes | null) {
    setOccupe(true);
    try {
      if (appliquer(await enregistrer({ data: { id: visuel.id, version: visuel.version, les } }))) { toast.success(les ? "Lés visibles sur la tablette" : "Lés retirés"); onFermer(); }
    } catch (e) { dire(e); } finally { setOccupe(false); }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && !occupe && onFermer()}>
      <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Lés · {visuel.nom}</DialogTitle>
          <DialogDescription>{format(visuel)}</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <label className="text-sm">Largeur de la bobine (mm)<Input type="number" inputMode="numeric" min={100} max={10000} value={bobine} onChange={(e) => setBobine(e.target.value)} autoFocus /></label>
          <label className="text-sm">Recouvrement (mm)<Input type="number" inputMode="numeric" min={0} max={500} value={recouvrement} onChange={(e) => setRecouvrement(e.target.value)} /></label>
          <label className="col-span-2 text-sm sm:col-span-1">Sens des lés
            <select className="mt-1 block h-10 w-full rounded-md border border-input bg-background px-2 text-sm" value={sens} onChange={(e) => setSens(e.target.value as ReglageLes["sens"])}>
              <option value="vertical">Verticaux (côte à côte)</option><option value="horizontal">Horizontaux (l’un sur l’autre)</option>
            </select>
          </label>
        </div>
        {d ? <div ref={dessin} className="space-y-3"><DessinLes d={d} largeur={L} hauteur={H} titre={visuel.nom} /><ListeLes d={d} /></div>
          : <p className="text-sm text-muted-foreground">Indiquez la largeur de la bobine (100 mm au moins, plus large que le recouvrement).</p>}
        <div className="flex flex-wrap justify-end gap-2">
          {modifiable && visuel.les && <Button variant="ghost" disabled={occupe} onClick={() => void garder(null)}>Retirer les lés</Button>}
          <Button variant="outline" disabled={!d} onClick={imprimer}><Printer />Imprimer (A4)</Button>
          {modifiable && <Button disabled={occupe || !lu.success} onClick={() => lu.success && void garder(lu.data)}>Garder pour la tablette</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
