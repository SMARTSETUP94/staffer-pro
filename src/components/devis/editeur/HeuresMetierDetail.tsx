import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { formatHeures } from "@/lib/devis/heures-detail";
import { couperObjets, type ZoneMetier } from "@/lib/devis/heures-tableau";

const pctTxt = (n: number) => `${n.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
const basculer = (s: Set<string>, id: string) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; };

/** Détail d'un métier déplié : onglets « Par objet » (zones repliables, objets sans répéter la zone) et « Par niveau ». */
export function HeuresMetierDetail({ zones, niveaux }: { zones: ZoneMetier[]; niveaux: { libelle: string; heures: number }[] }) {
  const [vue, setVue] = useState<"objet" | "niveau">("objet");
  // Zones repliées par défaut, sauf s'il n'y en a qu'une.
  const [ouvertes, setOuvertes] = useState<Set<string>>(() => new Set(zones.length === 1 && zones[0] ? [zones[0].id] : []));
  const [entieres, setEntieres] = useState<Set<string>>(new Set());
  const onglet = (v: "objet" | "niveau", texte: string) => (
    <button type="button" role="tab" aria-selected={vue === v} onClick={() => setVue(v)}
      className={`rounded px-2 py-0.5 text-[11px] font-medium ${vue === v ? "bg-background text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"}`}>{texte}</button>
  );
  return (
    <div className="space-y-1.5 border-t bg-muted/30 px-1.5 py-1.5 text-xs" data-testid="heures-metier-detail">
      <div role="tablist" className="inline-flex gap-0.5 rounded-md bg-muted p-0.5">{onglet("objet", "Par objet")}{onglet("niveau", "Par niveau")}</div>
      {vue === "objet" && (
        <ul className="space-y-1">
          {zones.length === 0 && <li className="text-muted-foreground">Aucun objet.</li>}
          {zones.map((z) => {
            const ouverte = ouvertes.has(z.id);
            const { visibles, reste } = entieres.has(z.id) ? { visibles: z.objets, reste: null } : couperObjets(z.objets);
            return (
              <li key={z.id} className="rounded border border-border/60 bg-background" data-testid="heures-zone">
                <button type="button" aria-expanded={ouverte} onClick={() => setOuvertes((s) => basculer(s, z.id))}
                  className="grid w-full grid-cols-[minmax(0,1fr)_3.75rem_2.75rem] items-center gap-x-1.5 rounded px-1 py-1 text-left hover:bg-muted">
                  <span className="flex min-w-0 items-center gap-1">
                    <ChevronRight className={`h-3 w-3 shrink-0 text-muted-foreground transition-transform ${ouverte ? "rotate-90" : ""}`} />
                    <span className="truncate font-medium" title={z.titre}>{z.libelle}</span>
                  </span>
                  <span className="text-right font-medium tabular-nums">{formatHeures(z.heures)}</span>
                  <span className="text-right text-[11px] tabular-nums text-muted-foreground">{pctTxt(z.pct)}</span>
                </button>
                {ouverte && (
                  <ul className="space-y-1 border-t px-1 py-1 pl-5">
                    {visibles.map((o) => (
                      <li key={o.id} className="grid grid-cols-[minmax(0,1fr)_3.75rem] items-start gap-x-1.5" data-testid="heures-objet">
                        <span className="line-clamp-2 min-w-0 wrap-anywhere" title={o.libelle}>{o.libelle}</span>
                        <span className="text-right tabular-nums">{formatHeures(o.heures)}</span>
                        <span className="col-span-2 mt-0.5 h-0.5 overflow-hidden rounded-full bg-muted"><span className="block h-0.5 rounded-full bg-primary/50" style={{ width: `${Math.min(100, o.pct)}%` }} /></span>
                      </li>
                    ))}
                    {reste && (
                      <li><button type="button" className="font-medium text-primary underline" onClick={() => setEntieres((s) => basculer(s, z.id))}>
                        + {reste.n} autres · {formatHeures(reste.heures)}
                      </button></li>
                    )}
                    {entieres.has(z.id) && (
                      <li><button type="button" className="font-medium text-primary underline" onClick={() => setEntieres((s) => basculer(s, z.id))}>Réduire</button></li>
                    )}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {vue === "niveau" && (
        <ul className="space-y-0.5">
          {niveaux.map((n) => (
            <li key={n.libelle} className="grid grid-cols-[minmax(0,1fr)_3.75rem] items-start gap-x-1.5">
              <span className="line-clamp-2 min-w-0 wrap-anywhere" title={n.libelle}>{n.libelle}</span>
              <span className="text-right tabular-nums">{formatHeures(n.heures)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
