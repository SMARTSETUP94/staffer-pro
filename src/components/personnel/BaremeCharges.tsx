// Barème des charges patronales : lecture et saisie des paramètres propres à l'entreprise. Admin uniquement (droits en base).
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { calculerTauxCharge, ecartASignaler, ecartTaux, type LigneCharges, type VersionCharges } from "@/lib/personnel/charges";

export const CLE_BAREME = ["charges-patronales-bareme"] as const;
type Ligne = LigneCharges & { id: string; organisme: string; a_confirmer: boolean };
export type Bareme = { version: VersionCharges & { id: string; libelle: string; date_effet: string; source: string; validee_expert_comptable: boolean }; lignes: Ligne[]; interrupteur: boolean | null };

/** Dernière version en vigueur ; null si l'utilisateur n'y a pas accès. */
export async function lireBareme(): Promise<Bareme | null> {
  const aujourdhui = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
  const v = await supabase.from("charges_patronales_versions").select("id, libelle, date_effet, source, smic_horaire, plafond_horaire_ss, validee_expert_comptable")
    .lte("date_effet", aujourdhui).order("date_effet", { ascending: false }).limit(1).maybeSingle();
  if (v.error) throw new Error("Barème indisponible");
  if (!v.data) return null;
  const l = await supabase.from("charges_patronales_lignes").select("id, organisme, code, libelle, taux, taux_reduit, seuil_smic, plafonnee, a_confirmer").eq("version_id", v.data.id).order("ordre");
  if (l.error) throw new Error("Barème indisponible");
  const f = await supabase.from("feature_flags").select("enabled_globally").eq("flag_key", "taux_charge_calcule").maybeSingle();
  return { version: v.data, lignes: l.data ?? [], interrupteur: f.error ? null : f.data?.enabled_globally ?? false };
}
export const useBareme = () => useQuery({ queryKey: CLE_BAREME, queryFn: lireBareme, staleTime: 60_000 });

const SAISISSABLES = ["at_mp", "versement_mobilite"];
const pct = (n: number | null) => (n == null ? "—" : `${n.toLocaleString("fr-FR", { maximumFractionDigits: 3 })} %`);
const lire = (s: string): number | null | undefined => {
  if (s.trim() === "") return null;
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) && n >= 0 && n < 1000 ? n : undefined;
};

export function BaremeCharges() {
  const q = useBareme();
  const qc = useQueryClient();
  const [saisie, setSaisie] = useState<Record<string, string>>({});
  const [exemple, setExemple] = useState("20");
  const [occupe, setOccupe] = useState(false);
  useEffect(() => {
    if (!q.data) return;
    const t = (n: number | null) => (n == null ? "" : String(n));
    setSaisie({ smic: t(q.data.version.smic_horaire), plafond: t(q.data.version.plafond_horaire_ss), ...Object.fromEntries(q.data.lignes.filter((l) => SAISISSABLES.includes(l.code)).map((l) => [l.code, t(l.taux)])) });
  }, [q.data]);

  if (q.isLoading) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Chargement du barème…</p>;
  if (q.isError || !q.data) return <p role="alert" className="text-sm text-destructive">Barème indisponible ou réservé aux administrateurs.</p>;
  const { version, lignes, interrupteur } = q.data;
  const valeurs = { smic: lire(saisie["smic"] ?? ""), plafond: lire(saisie["plafond"] ?? ""), at_mp: lire(saisie["at_mp"] ?? ""), versement_mobilite: lire(saisie["versement_mobilite"] ?? "") };
  const invalide = Object.values(valeurs).some((v) => v === undefined);
  const apercuVersion: VersionCharges = { smic_horaire: valeurs.smic ?? null, plafond_horaire_ss: valeurs.plafond ?? null };
  const apercuLignes = lignes.map((l) => (l.code === "at_mp" || l.code === "versement_mobilite" ? { ...l, taux: valeurs[l.code] ?? null } : l));
  const brutExemple = lire(exemple);
  const calcul = brutExemple ? calculerTauxCharge(brutExemple, apercuVersion, apercuLignes) : null;

  async function enregistrer() {
    if (invalide) { toast.error("Valeur invalide", { description: "Saisir des nombres positifs, ou laisser vide." }); return; }
    setOccupe(true);
    const r = [await supabase.from("charges_patronales_versions").update({ smic_horaire: valeurs.smic ?? null, plafond_horaire_ss: valeurs.plafond ?? null }).eq("id", version.id).select("id")];
    for (const l of lignes.filter((l) => SAISISSABLES.includes(l.code)))
      r.push(await supabase.from("charges_patronales_lignes").update({ taux: valeurs[l.code as "at_mp" | "versement_mobilite"] ?? null }).eq("id", l.id).select("id"));
    setOccupe(false);
    if (r.some((x) => x.error || !(x.data ?? []).length)) { toast.error("Enregistrement refusé", { description: "Réservé aux administrateurs." }); return; }
    toast.success("Barème enregistré");
    await qc.invalidateQueries({ queryKey: CLE_BAREME });
  }
  const champ = (cle: string, libelle: string, unite: string) => (
    <div className="space-y-1">
      <Label htmlFor={`bareme-${cle}`} className="text-xs">{libelle}</Label>
      <div className="flex items-center gap-2">
        <Input id={`bareme-${cle}`} inputMode="decimal" value={saisie[cle] ?? ""} onChange={(e) => setSaisie((s) => ({ ...s, [cle]: e.target.value }))} placeholder="À saisir" className="h-10 rounded-xl" />
        <span className="shrink-0 text-xs text-muted-foreground">{unite}</span>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      <section className="space-y-2 rounded-xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-base font-semibold">{version.libelle}</h2>
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${version.validee_expert_comptable ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-amber-500/15 text-amber-700 dark:text-amber-400"}`}>
            {version.validee_expert_comptable ? "Validé par l'expert-comptable" : "À valider par l'expert-comptable"}
          </span>
        </div>
        <p className="text-sm text-muted-foreground">En vigueur depuis le {version.date_effet.split("-").reverse().join("/")} · Source : {version.source}</p>
        <p className="text-sm text-muted-foreground">
          Calcul majorant : aucune réduction générale n'est déduite.
          {interrupteur !== null && <> Utilisation dans les coûts : <span className="font-medium text-foreground">{interrupteur ? "activée" : "coupée"}</span>{!interrupteur && " — le taux calculé est seulement affiché, les coûts ne changent pas."}</>}
        </p>
      </section>

      <section aria-label="Paramètres à saisir" className="space-y-3 rounded-xl border border-border bg-card p-4">
        <h2 className="text-sm font-semibold">Paramètres à saisir</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {champ("at_mp", "AT/MP (taux propre à Set Up)", "%")}
          {champ("versement_mobilite", "Versement mobilité (94)", "%")}
          {champ("smic", "SMIC horaire", "€")}
          {champ("plafond", "Plafond horaire de la sécurité sociale", "€")}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button className="rounded-xl" disabled={occupe || invalide} onClick={() => void enregistrer()}>{occupe && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Enregistrer</Button>
          {invalide && <p className="text-xs text-destructive">Saisir des nombres positifs, ou laisser vide.</p>}
        </div>
      </section>

      <section aria-label="Lignes du barème" className="rounded-xl border border-border bg-card">
        <h2 className="border-b border-border px-3 py-2 text-sm font-semibold">{lignes.length} lignes</h2>
        <ul className="divide-y divide-border">
          {apercuLignes.map((l) => (
            <li key={l.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-0.5 px-3 py-2 text-sm">
              <div className="min-w-0">
                <p className="font-medium">{l.libelle}</p>
                <p className="text-xs text-muted-foreground">
                  {l.organisme}
                  {l.taux_reduit != null && l.seuil_smic != null && ` · ${pct(l.taux_reduit)} jusqu'à ${l.seuil_smic.toLocaleString("fr-FR")} SMIC`}
                  {l.plafonnee && " · sous plafond"}
                </p>
              </div>
              <div className="text-right">
                <p className="font-medium tabular-nums">{l.taux == null ? "À saisir" : pct(l.taux)}</p>
                <p className={`text-xs ${l.a_confirmer ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`}>{l.a_confirmer ? "à valider" : "validé"}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Exemple de calcul" className="space-y-2 rounded-xl border border-border bg-card p-4">
        <h2 className="text-sm font-semibold">Exemple de calcul</h2>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1"><Label htmlFor="bareme-exemple" className="text-xs">Taux horaire brut d'essai (€)</Label>
            <Input id="bareme-exemple" inputMode="decimal" value={exemple} onChange={(e) => setExemple(e.target.value)} className="h-10 w-40 rounded-xl" /></div>
          {calcul && <p className="text-sm" data-testid="exemple-calcul">Coefficient <span className="font-semibold tabular-nums">{calcul.coefficient.toLocaleString("fr-FR", { minimumFractionDigits: 4 })}</span> · taux chargé calculé <span className="font-semibold tabular-nums">{calcul.tauxCharge.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €</span></p>}
        </div>
        {calcul && calcul.manquants.length > 0 && <p className="text-xs text-amber-700 dark:text-amber-400">Calcul incomplet, à saisir : {calcul.manquants.join(", ")}.</p>}
      </section>
    </div>
  );
}

/** Sur la fiche : taux calculé à côté du taux chargé constaté. N'affiche rien sans accès au barème. */
export function TauxChargeCalcule({ brut, constate }: { brut: number | null; constate: number | null }) {
  const q = useBareme();
  if (!q.data || brut == null || brut <= 0) return null;
  const c = calculerTauxCharge(brut, q.data.version, q.data.lignes);
  const ecart = ecartTaux(constate, c.tauxCharge);
  return (
    <div className="rounded-lg bg-muted/50 px-3 py-2 text-xs sm:col-span-2" data-testid="taux-calcule">
      <p>
        Taux chargé calculé : <span className="font-semibold tabular-nums">{c.tauxCharge.toLocaleString("fr-FR", { minimumFractionDigits: 2 })} €</span>
        {" "}(coefficient {c.coefficient.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 4 })})
        {ecart != null && <span className={ecartASignaler(ecart) ? "ml-1 font-semibold text-amber-700 dark:text-amber-400" : "ml-1 text-muted-foreground"}>
          · écart {ecart > 0 ? "+" : ""}{(ecart * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} % avec le taux constaté{ecartASignaler(ecart) ? " — à vérifier" : ""}</span>}
      </p>
      <p className="text-muted-foreground">
        Barème {q.data.version.validee_expert_comptable ? "validé" : "à valider par l'expert-comptable"}, calcul majorant. Indicatif : les coûts utilisent le taux constaté.
        {c.manquants.length > 0 && ` Incomplet : ${c.manquants.join(", ")}.`}
      </p>
    </div>
  );
}
