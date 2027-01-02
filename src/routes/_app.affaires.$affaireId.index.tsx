import { createFileRoute } from "@tanstack/react-router";
import { requireCapability } from "@/lib/capability-guard";
import { Fragment, useEffect, useMemo, useState } from "react";
import { Loader2, TrendingUp, TrendingDown, AlertTriangle, CheckCircle2, ClipboardCheck, Clock, Send, Hammer, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useCapability } from "@/hooks/use-capability";
import { useMetiers } from "@/hooks/use-metiers";
import { MetierBadge } from "@/components/MetierBadge";
import { DualProgress } from "@/components/ui/dual-progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { consolidateByMetier, type RawConsoLine } from "@/lib/affaire-marge-consolidation";
import { AffaireInfosPoseSection } from "@/components/affaire/AffaireInfosPoseSection";
import { StockageCard } from "@/components/suivi/Stockage";
import { RecuChantier } from "@/components/chantier/RecuChantier";
import { TotauxAffaire } from "@/components/heures/TotauxAffaire";

type ConsoLine = RawConsoLine & {
  heures_restantes: number | null;
  pct_consomme: number | null;
  pct_consomme_reel: number | null;
};

export const Route = createFileRoute("/_app/affaires/$affaireId/")({
  beforeLoad: () => requireCapability("section.affaires"),
  head: () => ({ meta: [
    { title: "Synthèse chantier — Setup Paris" },
    { name: "description", content: "Synthèse des dates, heures et informations du chantier Setup Paris." },
    { property: "og:title", content: "Synthèse chantier — Setup Paris" },
    { property: "og:description", content: "Suivi des dates, heures et informations du chantier." },
    { property: "og:type", content: "website" },
    { name: "twitter:card", content: "summary" },
  ] }),
  component: AffaireSynthesePage,
});

function AffaireSynthesePage() {
  const { affaireId } = Route.useParams();
  const { byId } = useMetiers();
  const canManageAffaires = useCapability("section.affaires");
  const [lines, setLines] = useState<ConsoLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState<string | null>(null);
  const [hMontage, setHMontage] = useState<string>("0");
  const [hDemontage, setHDemontage] = useState<string>("0");
  const [savingMD, setSavingMD] = useState(false);
  // Sprint D Batch 3 — dates clés chantier
  const [dCreatedAt, setDCreatedAt] = useState<string>("");
  const [dSignedAt, setDSignedAt] = useState<string>("");
  const [dMontage, setDMontage] = useState<string>("");
  const [dEvtDebut, setDEvtDebut] = useState<string>("");
  const [dEvtFin, setDEvtFin] = useState<string>("");
  const [dDemontage, setDDemontage] = useState<string>("");
  const [savingDates, setSavingDates] = useState(false);
  // LOT 1 — Opération de montage (vue Échéances)
  const [mNbTech, setMNbTech] = useState<string>("");
  const [mNuit, setMNuit] = useState<boolean>(false);
  const [mNbSemi, setMNbSemi] = useState<string>("");
  const [mNb20m3, setMNb20m3] = useState<string>("");
  const [mNature, setMNature] = useState<string>("");
  const [mNotes, setMNotes] = useState<string>("");
  // v0.40.0e — état d'expansion par métier (drilldown devis)
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const [{ data: cons }, { data: aff }] = await Promise.all([
        supabase
          .from("v_devis_consommation")
          .select(
            "devis_id, devis_numero, metier_id, metier, couleur, heures_prevues, heures_assignees, heures_reelles_validees, heures_reelles_soumises, heures_restantes, pct_consomme, pct_consomme_reel",
          )
          .eq("affaire_id", affaireId),
        supabase
          .from("affaires")
          .select("notes, heures_prevues_montage, heures_prevues_demontage, created_at, signed_at, date_montage, date_evenement_debut, date_evenement_fin, date_demontage, montage_nb_techniciens, montage_travail_nuit, montage_nb_semi, montage_nb_20m3, montage_nature_prestation, montage_notes")
          .eq("id", affaireId)
          .maybeSingle(),
      ]);
      if (cancelled) return;
      setLines((cons ?? []) as ConsoLine[]);
      setNotes((aff?.notes as string | null) ?? null);
      setHMontage(String(aff?.heures_prevues_montage ?? 0));
      setHDemontage(String(aff?.heures_prevues_demontage ?? 0));
      setDCreatedAt(((aff?.created_at as string | null) ?? "").slice(0, 10));
      setDSignedAt(((aff?.signed_at as string | null) ?? "").slice(0, 10));
      setDMontage((aff?.date_montage as string | null) ?? "");
      setDEvtDebut((aff?.date_evenement_debut as string | null) ?? "");
      setDEvtFin((aff?.date_evenement_fin as string | null) ?? "");
      setDDemontage((aff?.date_demontage as string | null) ?? "");
      setMNbTech(aff?.montage_nb_techniciens == null ? "" : String(aff.montage_nb_techniciens));
      setMNuit(Boolean(aff?.montage_travail_nuit));
      setMNbSemi(aff?.montage_nb_semi == null ? "" : String(aff.montage_nb_semi));
      setMNb20m3(aff?.montage_nb_20m3 == null ? "" : String(aff.montage_nb_20m3));
      setMNature((aff?.montage_nature_prestation as string | null) ?? "");
      setMNotes((aff?.montage_notes as string | null) ?? "");
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [affaireId]);

  const saveMontageDemontage = async () => {
    setSavingMD(true);
    const m = Number(hMontage) || 0;
    const d = Number(hDemontage) || 0;
    const { error } = await supabase
      .from("affaires")
      .update({ heures_prevues_montage: m, heures_prevues_demontage: d })
      .eq("id", affaireId);
    setSavingMD(false);
    if (error) {
      toast.error("Enregistrement impossible", { description: error.message });
    } else {
      toast.success("Heures montage/démontage enregistrées");
    }
  };

  const saveDatesCles = async () => {
    setSavingDates(true);
    const { error } = await supabase
      .from("affaires")
      .update({
        created_at: dCreatedAt ? new Date(dCreatedAt + "T00:00:00Z").toISOString() : undefined,
        signed_at: dSignedAt ? new Date(dSignedAt + "T00:00:00Z").toISOString() : null,
        date_montage: dMontage || null,
        date_evenement_debut: dEvtDebut || null,
        date_evenement_fin: dEvtFin || null,
        date_demontage: dDemontage || null,
        montage_nb_techniciens: mNbTech === "" ? null : Number(mNbTech),
        montage_travail_nuit: mNuit,
        montage_nb_semi: mNbSemi === "" ? null : Number(mNbSemi),
        montage_nb_20m3: mNb20m3 === "" ? null : Number(mNb20m3),
        montage_nature_prestation: mNature.trim() || null,
        montage_notes: mNotes.trim() || null,
      })
      .eq("id", affaireId);
    setSavingDates(false);
    if (error) {
      toast.error("Enregistrement impossible", { description: error.message });
    } else {
      toast.success("Dates clés enregistrées");
    }
  };

  const datesWarning = (() => {
    const dates = [dMontage, dEvtDebut, dEvtFin, dDemontage].filter(Boolean);
    for (let i = 1; i < dates.length; i++) {
      if (dates[i] < dates[i - 1]) return "L'ordre chronologique n'est pas respecté (montage ≤ événement ≤ démontage).";
    }
    return null;
  })();


  // v0.40.0e — Consolidation par métier (1 ligne par métier, drilldown par devis).
  const groups = useMemo(() => consolidateByMetier(lines), [lines]);

  const totals = groups.reduce(
    (acc, g) => {
      acc.prevues += g.prevues;
      acc.staffees += g.staffees;
      acc.validees += g.validees;
      acc.soumises += g.soumises;
      return acc;
    },
    { prevues: 0, staffees: 0, validees: 0, soumises: 0 },
  );
  const totalRealisees = totals.validees + totals.soumises;
  const pctStaffTotal = totals.prevues > 0 ? (totals.staffees / totals.prevues) * 100 : 0;
  const pctRealTotal = totals.prevues > 0 ? (totalRealisees / totals.prevues) * 100 : 0;
  const pctValideTotal = totals.prevues > 0 ? (totals.validees / totals.prevues) * 100 : 0;
  const ecartTotal = totals.prevues - totals.validees;

  if (loading) {
    return (
      <div className="flex justify-center p-8">
        <Loader2 className="h-5 w-5 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <StockageCard affaireId={affaireId} />
      <RecuChantier affaireId={affaireId} />
      {/* Légende rapide des 3 niveaux */}
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className="font-semibold uppercase tracking-wider">Lecture :</span>
        <LevelChip tone="staff" icon={<ClipboardCheck className="h-3 w-3" />} label="Staffé = planning" />
        <LevelChip tone="real" icon={<Send className="h-3 w-3" />} label="Réalisé = soumis par employé" />
        <LevelChip tone="valide" icon={<CheckCircle2 className="h-3 w-3" />} label="Validé = officiel marge" />
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Prévues" value={`${totals.prevues.toFixed(0)} h`} icon={<Clock className="h-4 w-4" />} />
        <Stat
          label="Staffé"
          value={`${totals.staffees.toFixed(0)} h`}
          sub={`${pctStaffTotal.toFixed(0)}%`}
          tone={pctStaffTotal > 100 ? "danger" : pctStaffTotal >= 85 ? "warn" : "ok"}
          icon={<ClipboardCheck className="h-4 w-4" />}
        />
        <Stat
          label="Réalisé"
          value={`${totalRealisees.toFixed(0)} h`}
          sub={totals.soumises > 0 ? `dont ${totals.soumises.toFixed(0)}h en attente` : `${pctRealTotal.toFixed(0)}%`}
          tone={pctRealTotal > 100 ? "danger" : pctRealTotal >= 85 ? "warn" : "ok"}
          icon={<Send className="h-4 w-4" />}
        />
        <Stat
          label="Validé"
          value={`${totals.validees.toFixed(0)} h`}
          sub={`${pctValideTotal.toFixed(0)}%`}
          tone={pctValideTotal > 100 ? "danger" : pctValideTotal >= 85 ? "warn" : "ok"}
          icon={<CheckCircle2 className="h-4 w-4" />}
        />
        <Stat
          label="Marge restante"
          value={`${ecartTotal.toFixed(0)} h`}
          tone={ecartTotal < 0 ? "danger" : ecartTotal < totals.prevues * 0.15 ? "warn" : "ok"}
          icon={ecartTotal < 0 ? <TrendingDown className="h-4 w-4" /> : <TrendingUp className="h-4 w-4" />}
        />
      </div>

      <section>
        <p className="overline mb-1.5">— Suivi marge par métier (Staffé / Réalisé / Validé)</p>
        {groups.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Aucun poste de devis renseigné. Ajoutez un devis dans l'onglet Devis pour suivre la consommation.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-xs uppercase tracking-wider text-muted-foreground">
                <tr>
                  <th className="p-3 text-left font-semibold">Métier</th>
                  <th className="p-3 text-right font-semibold">Prévues</th>
                  <th className="p-3 text-right font-semibold">
                    <span title="Heures du planning">Staffé</span>
                  </th>
                  <th className="p-3 text-right font-semibold">
                    <span title="Heures soumises (validées + en attente)">Réalisé</span>
                  </th>
                  <th className="p-3 text-right font-semibold">
                    <span title="Heures officiellement validées par chef/admin — base de la marge">Validé ✓</span>
                  </th>
                  <th className="p-3 text-right font-semibold">Marge</th>
                  <th className="p-3 text-center font-semibold">Statut</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => {
                  const m = g.metier_id ? byId(g.metier_id) : undefined;
                  const key = `m-${g.metier_id ?? g.metier ?? "?"}`;
                  const isOpen = expanded[key] ?? false;
                  const hasMultipleDevis = g.devis.length > 1;
                  return (
                    <Fragment key={key}>
                      <tr
                        data-testid={`marge-row-${g.metier_id ?? "null"}`}
                        className={cn(
                          "border-t hover:bg-muted/20",
                          hasMultipleDevis && "cursor-pointer",
                        )}
                        onClick={
                          hasMultipleDevis
                            ? () => setExpanded((s) => ({ ...s, [key]: !isOpen }))
                            : undefined
                        }
                      >
                        <td className="p-3">
                          <div className="flex items-center gap-2">
                            {hasMultipleDevis ? (
                              <ChevronRight
                                className={cn(
                                  "h-3.5 w-3.5 text-muted-foreground transition-transform",
                                  isOpen && "rotate-90",
                                )}
                                aria-label={isOpen ? "Replier" : "Déplier"}
                              />
                            ) : (
                              <span className="inline-block w-3.5" />
                            )}
                            {m && <MetierBadge libelle={m.libelle} couleur={m.couleur} />}
                            {hasMultipleDevis && (
                              <span className="rounded-full bg-muted px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                                {g.devis.length} devis
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-3 text-right font-mono font-semibold">{g.prevues.toFixed(1)}</td>
                        <td className="p-3 text-right font-mono">
                          {g.staffees.toFixed(1)}
                          <div className="text-[10px] text-muted-foreground">({g.pctStaff.toFixed(0)}%)</div>
                        </td>
                        <td className="p-3 text-right font-mono">
                          {g.realisees.toFixed(1)}
                          <div className="text-[10px] text-muted-foreground">
                            {g.soumises > 0 ? `+${g.soumises.toFixed(1)}h en attente` : `(${g.pctReal.toFixed(0)}%)`}
                          </div>
                        </td>
                        <td className="p-3 text-right font-mono">
                          <span className="font-semibold">{g.validees.toFixed(1)}</span>
                          <div className="text-[10px] text-muted-foreground">({g.pctValide.toFixed(0)}%)</div>
                        </td>
                        <td
                          className={cn(
                            "p-3 text-right font-mono font-semibold",
                            g.ecart < 0
                              ? "text-destructive"
                              : g.ecart < g.prevues * 0.15
                                ? "text-warning"
                                : "text-success",
                          )}
                        >
                          {g.ecart >= 0 ? "+" : ""}
                          {g.ecart.toFixed(1)} h
                        </td>
                        <td className="p-3 text-center">
                          <MargeBadge tone={g.tone} />
                          <DualProgress
                            staffees={g.staffees}
                            realisees={g.validees}
                            budget={g.prevues}
                            size="sm"
                            showLabel={false}
                            className="mt-1.5"
                          />
                        </td>
                      </tr>
                      {isOpen &&
                        hasMultipleDevis &&
                        g.devis.map((d, i) => (
                          <tr
                            key={`${key}-${d.devis_id ?? i}`}
                            data-testid={`marge-detail-${g.metier_id ?? "null"}-${i}`}
                            className="border-t border-dashed bg-muted/10 text-xs"
                          >
                            <td className="py-2 pl-10 pr-3">
                              <span className="font-mono text-[11px] text-muted-foreground">
                                ↳ {d.devis_numero ?? "(sans devis)"}
                              </span>
                            </td>
                            <td className="py-2 pr-3 text-right font-mono">{d.prevues.toFixed(1)}</td>
                            <td className="py-2 pr-3 text-right font-mono">{d.staffees.toFixed(1)}</td>
                            <td className="py-2 pr-3 text-right font-mono">{d.realisees.toFixed(1)}</td>
                            <td className="py-2 pr-3 text-right font-mono">{d.validees.toFixed(1)}</td>
                            <td
                              className={cn(
                                "py-2 pr-3 text-right font-mono",
                                d.ecart < 0 ? "text-destructive" : "text-muted-foreground",
                              )}
                            >
                              {d.ecart >= 0 ? "+" : ""}
                              {d.ecart.toFixed(1)} h
                            </td>
                            <td className="py-2 pr-3 text-center text-muted-foreground">—</td>
                          </tr>
                        ))}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Un métier que le devis ne prévoit pas, ou un chantier sans heures au devis : ses heures se lisent ici. */}
      <TotauxAffaire
        affaireId={affaireId}
        dejaVus={groups.map((g) => g.metier_id)}
        titre={groups.length ? "Heures notées hors devis" : "Heures par métier"}
      />

      {canManageAffaires && (
        <section>
          <p className="overline mb-3 flex items-center gap-2">
            <Hammer className="h-3 w-3" />— Heures Montage / Démontage chantier
          </p>
          <div className="rounded-2xl border border-border bg-card p-4">
            <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <div className="space-y-1.5">
                <Label htmlFor="h-montage" className="text-xs">Montage (h)</Label>
                <Input
                  id="h-montage"
                  type="number"
                  min="0"
                  step="0.5"
                  value={hMontage}
                  onChange={(e) => setHMontage(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="h-demontage" className="text-xs">Démontage (h)</Label>
                <Input
                  id="h-demontage"
                  type="number"
                  min="0"
                  step="0.5"
                  value={hDemontage}
                  onChange={(e) => setHDemontage(e.target.value)}
                />
              </div>
              <Button
                onClick={saveMontageDemontage}
                disabled={savingMD}
                className="rounded-xl"
              >
                {savingMD && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Enregistrer
              </Button>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">
              Total chantier :{" "}
              <span className="font-semibold text-foreground">
                {((Number(hMontage) || 0) + (Number(hDemontage) || 0)).toFixed(1)} h
              </span>
            </p>
          </div>
        </section>
      )}

      {canManageAffaires && (
        <section>
          <p className="overline mb-3 flex items-center gap-2">
            <Hammer className="h-3 w-3" />— Dates clés chantier
          </p>
          <div className="rounded-2xl border border-border bg-card p-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div className="space-y-1.5">
                <Label htmlFor="d-created" className="text-xs">Date de création</Label>
                <Input id="d-created" type="date" value={dCreatedAt} onChange={(e) => setDCreatedAt(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="d-signed" className="text-xs">Signature devis</Label>
                <Input id="d-signed" type="date" value={dSignedAt} onChange={(e) => setDSignedAt(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="d-montage" className="text-xs">Début montage</Label>
                <Input id="d-montage" type="date" value={dMontage} onChange={(e) => setDMontage(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="d-evt-debut" className="text-xs">Début événement</Label>
                <Input id="d-evt-debut" type="date" value={dEvtDebut} onChange={(e) => setDEvtDebut(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="d-evt-fin" className="text-xs">Fin événement</Label>
                <Input id="d-evt-fin" type="date" value={dEvtFin} onChange={(e) => setDEvtFin(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="d-demontage" className="text-xs">Fin démontage</Label>
                <Input id="d-demontage" type="date" value={dDemontage} onChange={(e) => setDDemontage(e.target.value)} />
              </div>
            </div>

            <p className="overline mt-5 mb-2 text-muted-foreground">— Opération de montage</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="m-tech" className="text-xs">Nb techniciens</Label>
                <Input id="m-tech" type="number" min={0} value={mNbTech} onChange={(e) => setMNbTech(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="m-semi" className="text-xs">Nb semi</Label>
                <Input id="m-semi" type="number" min={0} value={mNbSemi} onChange={(e) => setMNbSemi(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="m-20m3" className="text-xs">Nb 20 m³</Label>
                <Input id="m-20m3" type="number" min={0} value={mNb20m3} onChange={(e) => setMNb20m3(e.target.value)} />
              </div>
              <div className="flex items-end pb-1.5">
                <label className="flex cursor-pointer items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    checked={mNuit}
                    onChange={(e) => setMNuit(e.target.checked)}
                  />
                  Travail de nuit
                </label>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="m-nature" className="text-xs">Nature de la prestation</Label>
                <Input id="m-nature" value={mNature} onChange={(e) => setMNature(e.target.value)} placeholder="Ex. Montage stand + habillage" />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="m-notes" className="text-xs">Notes montage</Label>
                <Input id="m-notes" value={mNotes} onChange={(e) => setMNotes(e.target.value)} placeholder="Contraintes, accès, horaires…" />
              </div>
            </div>

            {datesWarning && (
              <p className="mt-3 text-xs text-amber-600 dark:text-amber-400">⚠ {datesWarning}</p>
            )}
            <div className="mt-4 flex justify-end">
              <Button onClick={saveDatesCles} disabled={savingDates} className="rounded-xl">
                {savingDates && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Enregistrer les dates
              </Button>
            </div>
            <p className="mt-2 text-[11px] text-muted-foreground">
              Utilisées pour le Gantt « Planning chantier ». Ordre attendu : montage ≤ événement ≤ démontage.
            </p>
          </div>
        </section>
      )}

      {canManageAffaires && <AffaireInfosPoseSection affaireId={affaireId} />}


      {notes && (
        <section>
          <p className="overline mb-2">— Notes affaire</p>
          <div className="whitespace-pre-wrap rounded-xl border border-border bg-card p-4 text-sm text-foreground">
            {notes}
          </div>
        </section>
      )}
    </div>
  );
}

function MargeBadge({ tone }: { tone: "ok" | "warn" | "danger" }) {
  if (tone === "danger") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-destructive/15 px-2 py-0.5 text-[10px] font-bold uppercase text-destructive">
        <AlertTriangle className="h-3 w-3" /> Dépass.
      </span>
    );
  }
  if (tone === "warn") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-bold uppercase text-warning">
        <AlertTriangle className="h-3 w-3" /> Tension
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2 py-0.5 text-[10px] font-bold uppercase text-success">
      <CheckCircle2 className="h-3 w-3" /> OK
    </span>
  );
}

function LevelChip({
  tone,
  icon,
  label,
}: {
  tone: "staff" | "real" | "valide";
  icon: React.ReactNode;
  label: string;
}) {
  const cls =
    tone === "staff"
      ? "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20"
      : tone === "real"
        ? "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20"
        : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20";
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
        cls,
      )}
    >
      {icon}
      {label}
    </span>
  );
}

function Stat({
  label,
  value,
  sub,
  tone = "neutral",
  icon,
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: "neutral" | "ok" | "warn" | "danger";
  icon?: React.ReactNode;
}) {
  const toneCls =
    tone === "danger"
      ? "text-destructive"
      : tone === "warn"
        ? "text-warning"
        : tone === "ok"
          ? "text-success"
          : "text-foreground";
  return (
    <div className="rounded-xl border border-border bg-card px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
        {icon && <div className={cn("opacity-60", toneCls)}>{icon}</div>}
      </div>
      <p className={cn("mt-0.5 text-lg font-bold tracking-tight", toneCls)}>{value}</p>
      {sub && <p className={cn("text-[11px] font-semibold", toneCls)}>{sub}</p>}
    </div>
  );
}
