import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Copy, Table2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { useCapabilityScope } from "@/hooks/use-capability";
import {
  agregerRealise, detaillerHeures, ecartHeures, formatEcart, formatHeures, HEURES_PAR_JOUR, PHASE_LABEL,
  texteSelection, titreSelection, type DetailHeure, type DetailLibre, type HeureSaisie, type SelectionHeures,
} from "@/lib/devis/heures-detail";
import { construireTableau, zonesDuMetier, type LigneTableau } from "@/lib/devis/heures-tableau";
import { HeuresMetierDetail } from "./HeuresMetierDetail";
import { HeuresTableauDialog } from "./HeuresTableauDialog";

const eur = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
const pctTxt = (n: number) => `${n.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;
const clePref = (userId: string | undefined) => `devis-heures-plus-detail:${userId ?? "anonyme"}`;

/** Onglet « Heures » de l'éditeur : total, détail par métier à la demande, coûts (droit coûts) et réalisé (devis signé). */
export function HeuresBloc({ devisId, affaireId, signe, lignes, heures, libres, avecCouts, numero, selection, effacerSelection, coches }: {
  numero: string;
  /** Récapitulatif des objets cochés dans l'arborescence (null si rien n'est coché). */
  selection: SelectionHeures | null; effacerSelection: () => void;
  /** Lignes cochées dans l'arborescence : reprises dans le tableau complet. */
  coches: ReadonlySet<string>;
  devisId: string; affaireId: string | null; signe: boolean;
  lignes: LigneTableau[]; heures: DetailHeure[]; libres: DetailLibre[];
  /** Droit devis.couts : sans lui, aucun coût ni montant de vente n'est calculé ni affiché. */
  avecCouts: boolean;
}) {
  const { user } = useAuth();
  const metiers = useQuery({ queryKey: ["metiers-min"], queryFn: async () => (await supabase.from("metiers").select("id,libelle").order("ordre")).data ?? [] });
  const detail = useMemo(() => detaillerHeures(lignes, heures, libres, { avecCouts }), [lignes, heures, libres, avecCouts]);
  // Même liste d'heures que le détail : zones du métier déplié et tableau complet ont donc les mêmes totaux.
  const tableau = useMemo(() => construireTableau(lignes, heures, libres), [lignes, heures, libres]);
  const couts = useMemo(() => (avecCouts ? detail.metiers.map((m) => ({ cle: m.cle, heures: m.heures, cout: m.cout, vente: m.vente, coutIncomplet: m.coutIncomplet })) : null), [avecCouts, detail]);
  const [tableauOuvert, setTableauOuvert] = useState(false);
  const [tout, setTout] = useState(false);
  const [ouverts, setOuverts] = useState<Set<string>>(new Set());
  // Choix « Plus de détail » mémorisé par utilisateur dans ce navigateur.
  const [plus, setPlus] = useState(false);
  useEffect(() => { try { setPlus(localStorage.getItem(clePref(user?.id)) === "1"); } catch { /* stockage indisponible */ } }, [user?.id]);
  const basculerPlus = () => setPlus((p) => { try { localStorage.setItem(clePref(user?.id), p ? "0" : "1"); } catch { /* stockage indisponible */ } return !p; });

  // Réalisé : même droit et même source que l'outil heures_affaire (heures saisies de l'affaire, toutes personnes).
  const voitHeures = useCapabilityScope("heures.audit") === "all";
  const saisies = useQuery({
    queryKey: ["devis-heures-realisees", affaireId],
    enabled: signe && !!affaireId && voitHeures,
    staleTime: 60_000,
    queryFn: async () => {
      const rows: HeureSaisie[] = [];
      for (let de = 0; ; de += 1000) {
        const { data, error } = await supabase.from("heures_saisies").select("id,metier_id,heures_reelles,statut,devis_id")
          .eq("affaire_id", affaireId!).in("statut", ["soumis", "valide"]).order("id").range(de, de + 999);
        if (error) throw error;
        rows.push(...(data ?? []));
        if ((data ?? []).length < 1000) break;
      }
      return rows;
    },
  });
  const realise = useMemo(() => (saisies.data ? agregerRealise(saisies.data, devisId) : null), [saisies.data, devisId]);
  const avecRealise = !!realise && realise.total > 0;

  const listeMetiers = metiers.data;
  const nom = useCallback((cle: string) => listeMetiers?.find((m) => String(m.id) === cle)?.libelle ?? "Sans métier", [listeMetiers]);
  const prevus = new Map(detail.metiers.map((m) => [m.cle, m] as const));
  // Métiers affichés : ceux du devis (heures décroissantes), puis ceux qui n'ont que du réalisé, puis les métiers à 0 h si demandé.
  const cles = [
    ...detail.metiers.map((m) => m.cle),
    ...(avecRealise ? Object.keys(realise.parMetier).filter((k) => !prevus.has(k)) : []),
  ];
  if (tout) for (const m of metiers.data ?? []) if (!cles.includes(String(m.id))) cles.push(String(m.id));
  const grille = avecRealise ? "grid-cols-[minmax(0,1fr)_3rem_3rem_3rem] text-xs" : "grid-cols-[minmax(0,1fr)_4.5rem]";
  const totalCout = detail.metiers.reduce((s, m) => s + (m.cout ?? 0), 0);
  const totalVente = detail.metiers.reduce((s, m) => s + (m.vente ?? 0), 0);

  const copier = async () => {
    if (!selection) return;
    try { await navigator.clipboard.writeText(texteSelection(selection, numero, nom)); toast.success("Récapitulatif copié"); }
    catch { toast.error("Copie impossible dans ce navigateur"); }
  };

  return (
    <div className="space-y-2" data-testid="heures-bloc">
      <div className="flex justify-end">
        <button type="button" className="inline-flex items-center gap-1 rounded border bg-background px-2 py-1 text-xs font-medium hover:bg-muted" onClick={() => setTableauOuvert(true)}>
          <Table2 className="h-3.5 w-3.5" />Tableau complet
        </button>
      </div>
      <HeuresTableauDialog open={tableauOuvert} onOpenChange={setTableauOuvert} tableau={tableau} numero={numero} nomMetier={nom} couts={couts}
        coches={coches} nbSelection={selection?.nbObjets ?? 0} />
      {selection ? (
        <div className="space-y-1 rounded-md border border-primary/40 bg-primary/5 p-2 text-xs" data-testid="heures-selection">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-foreground">{titreSelection(selection.nbObjets)}</span>
            <span className="flex shrink-0 items-center gap-1">
              <button type="button" className="inline-flex items-center gap-1 rounded border bg-background px-1.5 py-0.5 font-medium hover:bg-muted" onClick={() => void copier()}><Copy className="h-3 w-3" />Copier</button>
              <button type="button" aria-label="Effacer la sélection" title="Effacer la sélection" className="rounded p-0.5 hover:bg-muted" onClick={effacerSelection}><X className="h-3.5 w-3.5" /></button>
            </span>
          </div>
          <p className="tabular-nums" data-testid="heures-selection-total">
            <span className="text-base font-bold text-foreground">{formatHeures(selection.detail.total)}</span>{" "}
            <span className="text-muted-foreground">({selection.detail.jours.toLocaleString("fr-FR")} j à {HEURES_PAR_JOUR} h){selection.detail.options > 0 && <> · dont {formatHeures(selection.detail.options)} en option</>}</span>
          </p>
          {selection.detail.metiers.length === 0 && <p className="text-muted-foreground">Aucune heure sur ces objets.</p>}
          {selection.detail.metiers.map((m) => (
            <div key={m.cle} className="flex justify-between gap-2"><span className="min-w-0 truncate">{nom(m.cle)}</span><span className="shrink-0 tabular-nums">{formatHeures(m.heures)} <span className="text-muted-foreground">· {pctTxt(m.pct)}</span></span></div>
          ))}
          {avecCouts && selection.cout != null && selection.vente != null && selection.ecart != null && (
            <div className="space-y-0.5 border-t pt-1 tabular-nums" data-testid="heures-selection-couts">
              <div className="flex justify-between gap-2"><span>Coût main-d'œuvre{selection.coutIncomplet && <span className="text-warning" title="Coût de revient manquant sur au moins un poste"> (incomplet)</span>}</span><span>{eur(selection.cout)}</span></div>
              <div className="flex justify-between gap-2"><span>Vente des heures</span><span>{eur(selection.vente)}</span></div>
              <div className="flex justify-between gap-2 font-semibold"><span>Écart vente − coût</span><span className={selection.ecart < 0 ? "text-destructive" : ""}>{eur(selection.ecart)}</span></div>
            </div>
          )}
        </div>
      ) : <p className="text-[11px] text-muted-foreground">Cochez des objets dans l'onglet Structure pour obtenir le total d'une sélection.</p>}
      <div className="rounded-md border bg-muted/40 p-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-xs font-medium text-foreground/80">Total des heures</span>
          <span className="text-base font-bold tabular-nums text-foreground" data-testid="heures-total">
            {formatHeures(detail.total)} <span className="text-xs font-normal text-muted-foreground">({detail.jours.toLocaleString("fr-FR")} j à {HEURES_PAR_JOUR} h)</span>
          </span>
        </div>
        {detail.options > 0 && <p className="text-right text-xs text-muted-foreground" data-testid="heures-options">+ {formatHeures(detail.options)} en options</p>}
        {avecRealise && (() => { const e = ecartHeures(detail.total, realise.total); return (
          <p className="mt-1 flex justify-between gap-2 border-t pt-1 text-xs" data-testid="heures-realise-total">
            <span>Réalisé sur l'affaire</span>
            <span className="tabular-nums">{formatHeures(realise.total)} · écart <span className={e > 0 ? "font-semibold text-destructive" : "font-semibold text-success"}>{formatEcart(e)}</span></span>
          </p>
        ); })()}
      </div>

      {cles.length === 0 && <p className="text-xs text-muted-foreground">Aucune heure.</p>}
      {cles.length > 0 && (
        <div className={`grid ${grille} gap-x-2 px-1 text-[11px] text-muted-foreground`}>
          <span>Métier</span><span className="text-right">{avecRealise ? "Prévu" : "Heures"}</span>
          {avecRealise && <><span className="text-right">Réalisé</span><span className="text-right">Écart</span></>}
        </div>
      )}
      <ul className="space-y-1">
        {cles.map((cle) => {
          const m = prevus.get(cle);
          const h = m?.heures ?? 0;
          const r = avecRealise ? realise.parMetier[cle] : undefined;
          const ouvert = ouverts.has(cle);
          const depliable = !!m && (m.objets.length > 0 || m.niveaux.length > 0);
          const ecart = ecartHeures(h, r?.realise ?? 0);
          return (
            <li key={cle} className="rounded border border-border/70">
              <button type="button" disabled={!depliable} aria-expanded={depliable ? ouvert : undefined}
                className={`grid w-full ${grille} items-center gap-x-2 rounded px-1 py-1 text-left enabled:hover:bg-muted`}
                onClick={() => setOuverts((s) => { const n = new Set(s); if (n.has(cle)) n.delete(cle); else n.add(cle); return n; })}>
                <span className="flex min-w-0 items-center gap-1">
                  <ChevronRight className={`h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform ${ouvert ? "rotate-90" : ""} ${depliable ? "" : "opacity-0"}`} />
                  <span className="truncate font-medium" title={nom(cle)}>{nom(cle)}</span>
                </span>
                <span className="text-right tabular-nums">{formatHeures(h)}</span>
                {avecRealise && <>
                  <span className="text-right tabular-nums" title={r ? `dont ${formatHeures(r.valide)} validées` : undefined}>{r ? formatHeures(r.realise) : "—"}</span>
                  <span className={`text-right tabular-nums ${ecart > 0 ? "font-semibold text-destructive" : ""}`}>{r || h > 0 ? formatEcart(ecart) : "—"}</span>
                </>}
              </button>
              <div className="flex items-center gap-2 px-1 pb-1 pl-5" title={`${pctTxt(m?.pct ?? 0)} du total`}>
                <div className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-1 rounded-full bg-primary/50" style={{ width: `${Math.min(100, m?.pct ?? 0)}%` }} /></div>
                <span className="w-12 shrink-0 text-right text-[11px] tabular-nums text-muted-foreground">{pctTxt(m?.pct ?? 0)}</span>
              </div>
              {plus && avecCouts && m && m.cout != null && m.vente != null && (
                <p className="flex flex-wrap justify-between gap-x-3 px-1 pb-1 pl-5 text-[11px] tabular-nums text-foreground/80">
                  <span>Coût {eur(m.cout)}{m.coutIncomplet && <span className="text-warning" title="Coût de revient manquant sur au moins un poste"> (incomplet)</span>}</span>
                  <span>Vente {eur(m.vente)}</span>
                </p>
              )}
              {ouvert && m && <HeuresMetierDetail zones={zonesDuMetier(tableau, cle)} niveaux={m.niveaux} />}
            </li>
          );
        })}
      </ul>

      {plus && (
        <div className="space-y-2 rounded-md border p-2 text-xs" data-testid="heures-plus">
          {avecCouts && detail.metiers.length > 0 && (
            <div className="flex flex-wrap justify-between gap-x-3 font-medium tabular-nums">
              <span>Main d'œuvre</span><span>Coût {eur(totalCout)} · Vente {eur(totalVente)}</span>
            </div>
          )}
          <div>
            <p className="text-[11px] font-medium text-muted-foreground">Par phase</p>
            {detail.phases.length === 0 && <p className="text-muted-foreground">Aucune heure.</p>}
            {detail.phases.map((p) => (
              <div key={p.phase} className="flex justify-between gap-2"><span>{PHASE_LABEL[p.phase]}</span><span className="tabular-nums">{formatHeures(p.heures)} <span className="text-muted-foreground">· {pctTxt(p.pct)}</span></span></div>
            ))}
            <p className="mt-1 text-[11px] text-muted-foreground">Suivi et plans → bureau d'étude ; pose et dépose → logistique / montage ; sinon selon le métier du poste.</p>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <button type="button" className="text-xs font-medium text-primary underline" aria-pressed={plus} onClick={basculerPlus}>{plus ? "Moins de détail" : "Plus de détail"}</button>
        <button type="button" className="text-xs font-medium text-primary underline" onClick={() => setTout((t) => !t)}>{tout ? "Masquer les métiers à 0 h" : "Afficher les métiers à 0 h"}</button>
      </div>
    </div>
  );
}
