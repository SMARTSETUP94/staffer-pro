import { Fragment, useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatHeures, HEURES_PAR_JOUR, titreSelection } from "@/lib/devis/heures-detail";
import { feuillesTableau, nomFichierHeures, totalSelection, type BlocTableau, type CoutMetier, type TableauHeures } from "@/lib/devis/heures-tableau";

const nb = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
const COL_OBJET = "sticky left-0 z-10 w-36 min-w-36 max-w-36 border-r px-1.5 py-1 text-left sm:w-80 sm:min-w-80 sm:max-w-80";
const COL_H = "w-[5.5rem] min-w-[5.5rem] border-l border-border/50 px-1.5 py-1 text-right";

function telecharger(blob: Blob, nom: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nom;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** « Tableau complet » : objets groupés par zone × métiers, totaux en bas et à droite, export Excel. Heures seulement à l'écran. */
export function HeuresTableauDialog({ open, onOpenChange, tableau, numero, nomMetier, couts, coches, nbSelection }: {
  open: boolean; onOpenChange: (o: boolean) => void;
  tableau: TableauHeures; numero: string; nomMetier: (cle: string) => string;
  /** Coût et vente par métier pour la feuille Excel supplémentaire : null sans le droit coûts. */
  couts: CoutMetier[] | null;
  /** Objets cochés dans l'arborescence, et leur nombre tel qu'affiché dans le bandeau « Sélection ». */
  coches: ReadonlySet<string>; nbSelection: number;
}) {
  const avecSel = nbSelection > 0;
  const [filtre, setFiltre] = useState(false);
  const seulement = avecSel && filtre;
  const sel = useMemo(() => (avecSel ? totalSelection(tableau, coches) : null), [avecSel, tableau, coches]);

  // Le fichier est préparé à l'ouverture : le clic « Exporter Excel » télécharge sans attente (téléphone compris).
  const [fichier, setFichier] = useState<Blob | null>(null);
  useEffect(() => {
    if (!open) return;
    let actif = true;
    setFichier(null);
    void (async () => {
      try {
        const { classeurHeures } = await import("@/lib/devis/heures-tableau-io");
        const blob = await classeurHeures(feuillesTableau(tableau, nomMetier, { couts, coches }));
        if (actif) setFichier(blob);
      } catch { if (actif) toast.error("Préparation du fichier Excel impossible"); }
    })();
    return () => { actif = false; };
  }, [open, tableau, couts, coches, nomMetier]);

  const cellules = (pm: Record<string, number>, total: number, fond: string) => (<>
    {tableau.metiers.map((m) => {
      const v = pm[m] ?? 0;
      return <td key={m} className={`${COL_H} ${v ? fond : "bg-muted/60"}`}>{v ? nb(v) : ""}</td>;
    })}
    <td className={`${COL_H} border-l-border font-semibold ${fond}`}>{nb(total)}</td>
  </>);

  const bloc = (b: BlocTableau, option: boolean) => b.zones.map((z) => {
    const objets = seulement ? z.objets.filter((o) => coches.has(o.id)) : z.objets;
    if (!objets.length) return null;
    return (
      <Fragment key={`${option ? "o" : "r"}-${z.id}`}>
        <tr className="font-semibold" data-testid="tableau-zone">
          <th scope="row" className={`${COL_OBJET} bg-muted`}><span className="line-clamp-2 wrap-anywhere" title={z.titre}>{z.libelle}</span></th>
          {cellules(z.parMetier, z.heures, "bg-muted")}
        </tr>
        {objets.map((o) => {
          const coche = avecSel && coches.has(o.id);
          return (
            <tr key={o.id} className={option ? "italic text-muted-foreground" : ""} data-testid="tableau-objet" data-selection={coche ? "oui" : undefined}>
              <th scope="row" className={`${COL_OBJET} bg-background font-normal ${coche ? "border-l-4 border-l-primary font-medium text-foreground" : ""}`}>
                <span className="line-clamp-2 wrap-anywhere pl-2" title={o.libelle}>{o.libelle}</span>
              </th>
              {cellules(o.parMetier, o.heures, coche ? "bg-primary/10" : "bg-background")}
            </tr>
          );
        })}
      </Fragment>
    );
  });

  const jours = Math.round((tableau.retenu.heures / HEURES_PAR_JOUR) * 10) / 10;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-dvh max-h-dvh w-screen max-w-none flex-col gap-2 rounded-none p-3 sm:h-[90dvh] sm:w-[96vw] sm:max-w-[1500px] sm:rounded-lg" data-testid="heures-tableau">
        <DialogHeader className="pr-8 text-left">
          <DialogTitle className="text-base">Heures du devis {numero} — tableau complet</DialogTitle>
          <DialogDescription className="text-xs">
            Total <span className="font-semibold text-foreground" data-testid="tableau-total-entete">{formatHeures(tableau.retenu.heures)}</span> ({jours.toLocaleString("fr-FR")} j à {HEURES_PAR_JOUR} h)
            {tableau.options.heures > 0 && <> · + {formatHeures(tableau.options.heures)} en options non retenues, listées à part</>}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {avecSel && sel ? (
            <label className="flex items-center gap-2 text-xs" data-testid="tableau-selection">
              <input type="checkbox" className="h-4 w-4 accent-primary" checked={filtre} onChange={(e) => setFiltre(e.target.checked)} />
              <span>N'afficher que la sélection · <span className="font-semibold">{titreSelection(nbSelection)} : {formatHeures(sel.heures)}</span></span>
            </label>
          ) : <span className="text-[11px] text-muted-foreground">Cochez des objets dans l'onglet Structure pour les repérer ici.</span>}
          <Button size="sm" variant="outline" disabled={!fichier} onClick={() => { if (fichier) telecharger(fichier, nomFichierHeures(numero)); }}>
            <Download className="mr-1 h-4 w-4" />Exporter Excel
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto rounded border">
          {tableau.metiers.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Aucune heure sur ce devis.</p> : (
            <table className="w-max min-w-full border-separate border-spacing-0 text-xs tabular-nums [&_td]:border-b [&_th]:border-b [&_td]:border-b-border/50 [&_th]:border-b-border/50">
              <thead>
                <tr>
                  <th scope="col" className={`${COL_OBJET} top-0 z-30 bg-background align-bottom`}>Zone / objet</th>
                  {tableau.metiers.map((m) => <th key={m} scope="col" className={`${COL_H} sticky top-0 z-20 bg-background align-bottom font-medium`}><span className="line-clamp-2 wrap-anywhere" title={nomMetier(m)}>{nomMetier(m)}</span></th>)}
                  <th scope="col" className={`${COL_H} sticky top-0 z-20 border-l-border bg-background align-bottom`}>Total</th>
                </tr>
              </thead>
              <tbody>
                {bloc(tableau.retenu, false)}
                {avecSel && sel && (
                  <tr className="font-semibold" data-testid="tableau-total-selection">
                    <th scope="row" className={`${COL_OBJET} border-l-4 border-l-primary bg-background`}>Total sélection{tableau.options.heures > 0 ? " (options comprises)" : ""}</th>
                    {cellules(sel.parMetier, sel.heures, "bg-primary/10")}
                  </tr>
                )}
                {tableau.options.heures > 0 && (<>
                  <tr><th scope="row" colSpan={tableau.metiers.length + 2} className="sticky left-0 bg-background px-1.5 pb-1 pt-3 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Options non retenues — hors total</th></tr>
                  {bloc(tableau.options, true)}
                  {!seulement && (
                    <tr className="font-semibold italic" data-testid="tableau-total-options">
                      <th scope="row" className={`${COL_OBJET} bg-muted`}>Total des options non retenues</th>
                      {cellules(tableau.options.parMetier, tableau.options.heures, "bg-muted")}
                    </tr>
                  )}
                </>)}
              </tbody>
              <tfoot>
                <tr className="font-bold" data-testid="tableau-total">
                  <th scope="row" className={`${COL_OBJET} bottom-0 z-30 border-t bg-secondary text-secondary-foreground`}>Total du devis</th>
                  {tableau.metiers.map((m) => <td key={m} className={`${COL_H} sticky bottom-0 z-20 border-t bg-secondary text-secondary-foreground`}>{nb(tableau.retenu.parMetier[m] ?? 0)}</td>)}
                  <td className={`${COL_H} sticky bottom-0 z-20 border-t border-l-border bg-secondary text-secondary-foreground`} data-testid="tableau-total-general">{nb(tableau.retenu.heures)}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
