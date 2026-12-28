import { createFileRoute } from "@tanstack/react-router";
import { requireCapability } from "@/lib/capability-guard";
import { aujourdhuiParisIso } from "@/lib/heures-equipe";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { VUES_RH, type VueRh } from "@/components/rh/vues";
import { Accueil } from "@/components/rh/Accueil";
import { Contrats } from "@/components/rh/Contrats";
import { SansContrat } from "@/components/rh/SansContrat";
import { Paie } from "@/components/rh/Paie";
import { Chantiers } from "@/components/rh/Chantiers";
import { Personnes } from "@/components/rh/Personnes";
import { Reglages } from "@/components/rh/Reglages";

type Recherche = { vue?: VueRh; date?: string; id?: string };
export const Route = createFileRoute("/_app/rh/")({
  beforeLoad: () => requireCapability("section.contrats_rh"),
  validateSearch: (s: Record<string, unknown>): Recherche => ({
    ...(VUES_RH.some((v) => v.cle === s.vue) ? { vue: s.vue as VueRh } : {}),
    ...(typeof s.date === "string" && /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s.date) ? { date: s.date } : {}),
    ...(typeof s.id === "string" && /^[0-9a-f-]{36}$/.test(s.id) ? { id: s.id } : {}),
  }),
  head: () => ({ meta: [{ title: "RH — Setup Paris" }, { name: "description", content: "Contrats, signatures, paie et heures des intermittents." }] }),
  component: PageRh,
});
function PageRh() {
  const { vue = "accueil", date, id } = Route.useSearch(), navigate = Route.useNavigate(), jour = date ?? aujourdhuiParisIso();
  const aller = (v: VueRh, d?: string, i?: string) => void navigate({ search: { vue: v, ...(d ? { date: d } : {}), ...(i ? { id: i } : {}) } });
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <PageHeader eyebrow="Équipes / RH" title="Ressources humaines" />
      <nav aria-label="Vue" className="flex flex-wrap gap-2">{VUES_RH.map((v) => <Button key={v.cle} variant={vue === v.cle ? "default" : "outline"} aria-pressed={vue === v.cle} className="h-11 flex-none" onClick={() => aller(v.cle, date)}>{v.nom}</Button>)}</nav>
      {vue === "accueil" && <Accueil aller={(v) => aller(v)} />}
      {vue === "contrats" && <Contrats date={jour} id={id} onDate={(d) => aller("contrats", d)} onOuvrir={(i) => aller("contrats", date, i)} />}
      {vue === "sans" && <SansContrat key={jour} date={jour} versContrats={() => aller("contrats", date)} />}
      {vue === "paie" && <Paie key={jour.slice(0, 7)} date={jour} onDate={(d) => aller("paie", d)} onContrat={(i) => aller("contrats", date, i)} />}
      {vue === "chantiers" && <Chantiers date={jour} onDate={(d) => aller("chantiers", d)} />}
      {vue === "personnes" && <Personnes />}
      {vue === "reglages" && <Reglages />}
    </div>
  );
}
