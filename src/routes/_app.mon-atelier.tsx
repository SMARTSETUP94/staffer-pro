import { createFileRoute } from "@tanstack/react-router";
import { requireCapability } from "@/lib/capability-guard";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { CHAMP } from "@/components/rh/commun";
import { METIERS } from "@/lib/mon-atelier";
import { useAtelier } from "@/components/mon-atelier/commun";
import { Aujourdhui } from "@/components/mon-atelier/Aujourdhui";
import { Pieces } from "@/components/mon-atelier/Pieces";
import { Matieres } from "@/components/mon-atelier/Matieres";
import { Semaine } from "@/components/mon-atelier/Semaine";
import { Machines } from "@/components/mon-atelier/Machines";
import { Bilan } from "@/components/mon-atelier/Bilan";

const VUES = [["jour", "Aujourd'hui"], ["pieces", "Pièces"], ["matieres", "Matières"], ["semaine", "Semaine"], ["machines", "Machines"], ["bilan", "Bilan"]] as const;
type Vue = (typeof VUES)[number][0];
type Recherche = { vue?: Vue; date?: string; chantier?: string; metier?: number | "tous" };
export const Route = createFileRoute("/_app/mon-atelier")({
  beforeLoad: () => requireCapability("section.affaires"),
  validateSearch: (s: Record<string, unknown>): Recherche => ({
    ...(VUES.some(([v]) => v === s.vue) ? { vue: s.vue as Vue } : {}),
    ...(typeof s.date === "string" && /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s.date) ? { date: s.date } : {}),
    ...(typeof s.chantier === "string" && /^[0-9a-f-]{36}$/.test(s.chantier) ? { chantier: s.chantier } : {}),
    ...(s.metier === "tous" ? { metier: "tous" as const } : METIERS.some((m) => m.id === Number(s.metier)) ? { metier: Number(s.metier) } : {}),
  }),
  head: () => ({ meta: [{ title: "Mon atelier — Setup Paris" }, { name: "description", content: "La journée du chef d'atelier : qui fait quoi, ce qui presse, les pièces, les matières et les machines." }] }),
  component: PageMonAtelier,
});
function PageMonAtelier() {
  const { vue = "jour", date, chantier, metier } = Route.useSearch(), navigate = Route.useNavigate(), choix = metier ?? null;
  const aller = (v: Vue, plus: Partial<Recherche> = {}) => void navigate({ search: { vue: v, ...(metier ? { metier } : {}), ...plus } });
  // Le même appel que l'écran du jour : il donne les métiers du compte pour le choix par défaut.
  const moi = useAtelier<{ moi: { metiers: number[] } }>(["jour", "auj"], "atelier_jour", {}).data?.moi, miens = moi?.metiers ?? [];
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <PageHeader eyebrow="Atelier" title="Mon atelier" actions={vue === "machines" ? undefined : <select aria-label="Métier affiché" className={`${CHAMP} sm:w-[220px]`} value={metier === undefined ? "" : String(metier)} onChange={(e) => aller(vue, { ...(date ? { date } : {}), ...(chantier ? { chantier } : {}), metier: e.target.value === "" ? undefined : e.target.value === "tous" ? "tous" : Number(e.target.value) })}><option value="">{miens.length ? `Mon métier : ${METIERS.filter((m) => miens.includes(m.id)).map((m) => m.nom).join(", ")}` : "Tous les métiers"}</option>{miens.length > 0 && <option value="tous">Tous les métiers</option>}{METIERS.map((m) => <option key={m.id} value={m.id}>{m.nom}</option>)}</select>} />
      <nav aria-label="Vue" className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">{VUES.map(([v, n]) => <Button key={v} variant={vue === v ? "default" : "outline"} aria-pressed={vue === v} className="h-11 px-2 sm:px-4" onClick={() => aller(v)}>{n}</Button>)}</nav>
      {vue === "jour" && <Aujourdhui jour={date ?? null} choix={choix} onJour={(j) => aller("jour", j ? { date: j } : {})} aller={(v, c) => aller(v, c ? { chantier: c } : {})} />}
      {vue === "pieces" && <Pieces chantier={chantier ?? null} choix={choix} onChantier={(c) => aller("pieces", c ? { chantier: c } : {})} />}
      {vue === "matieres" && <Matieres choix={choix} />}
      {vue === "semaine" && <Semaine date={date ?? null} choix={choix} onDate={(d) => aller("semaine", d ? { date: d } : {})} />}
      {vue === "machines" && <Machines />}
      {vue === "bilan" && <Bilan choix={choix} />}
    </div>
  );
}
