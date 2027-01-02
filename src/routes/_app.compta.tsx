import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Mic, Upload } from "lucide-react";
import { requireCapability } from "@/lib/capability-guard";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Etats } from "@/components/heures-equipe/commun";
import type { Manque, Moi } from "@/lib/compta";
import { useCompta } from "@/components/compta/commun";
import { Aujourdhui, type Aller } from "@/components/compta/Aujourdhui";
import { Achats, type SousAchats } from "@/components/compta/Achats";
import { Chantiers, Dossier } from "@/components/compta/Chantiers";
import { Depot } from "@/components/compta/Depot";
import { DevisEspace, type SousDevis } from "@/components/compta/DevisEspace";
import { Dire } from "@/components/compta/Dire";
import { FactureFeuille } from "@/components/compta/FactureFeuille";
import { Factures, type SousFactures } from "@/components/compta/Factures";
import { Frais, type SousFrais } from "@/components/compta/Frais";
import { PieceFeuille } from "@/components/compta/PieceFeuille";
import { Reglages, type SousReglages } from "@/components/compta/Reglages";
import { DossierSociete } from "@/components/societe/Dossier";
import { GarantiesSociete } from "@/components/societe/Garanties";
import { SinistresSociete } from "@/components/societe/Sinistres";
import { useSocieteMoi } from "@/lib/societe/client";

const VUES = [["jour", "Aujourd'hui"], ["factures", "Factures clients", "Factures"], ["achats", "Achats"], ["frais", "Notes de frais", "Frais"], ["chantiers", "Chantiers"], ["devis", "Devis"], ["reglages", "Réglages"], ["dossier", "Dossier société", "Dossier"], ["garanties", "Garanties"], ["sinistres", "Sinistres"]] as const;
type Vue = (typeof VUES)[number][0];
const SOUS: Partial<Record<Vue, readonly string[]>> = { factures: ["preparer", "valider", "emettre", "suivre", "retard", "payees", "toutes"], achats: ["controler", "accords", "litiges", "payer", "commandes", "payees", "toutes", "manques", "fournisseurs"], frais: ["controler", "questions", "valider", "rembourser", "finies"], devis: ["signes", "envoyes", "cours", "perdus", "tous"], reglages: ["general", "pennylane", "papiers", "journal"] };
type Cherche = { vue?: Vue; sous?: string; id?: string; chantier?: string };
/** Les vues du dossier de la société : ouvertes par la base, y compris à qui n'a pas la comptabilité (la RH). */
const SOCIETE: readonly Vue[] = ["dossier", "garanties", "sinistres"];
const uuid = (v: unknown) => typeof v === "string" && /^[0-9a-f-]{36}$/.test(v);
export const Route = createFileRoute("/_app/compta")({
  beforeLoad: () => requireCapability("section.affaires"),
  validateSearch: (s: Record<string, unknown>): Cherche => { const vue = VUES.some(([v]) => v === s.vue) ? (s.vue as Vue) : undefined; return { ...(vue ? { vue } : {}), ...(typeof s.sous === "string" && vue && SOUS[vue]?.includes(s.sous) ? { sous: s.sous } : {}), ...(uuid(s.id) ? { id: s.id as string } : {}), ...(uuid(s.chantier) ? { chantier: s.chantier as string } : {}) }; },
  head: () => ({ meta: [{ title: "Comptabilité — Setup Paris" }, { name: "description", content: "Factures à préparer et à encaisser, achats des chantiers, notes de frais et devis." }] }),
  component: PageCompta,
});
function PageCompta() {
  const { vue = "jour", sous, id, chantier } = Route.useSearch(), navigate = Route.useNavigate(), q = useCompta<Moi>(["moi"], "compta_moi"), m = q.data, [depot, setDepot] = useState<{ manque?: Manque } | null>(null), [dire, setDire] = useState(false), [facture, setFacture] = useState<string | null>(null), [piece, setPiece] = useState<string | null>(null);
  const aller: Aller = (v, plus = {}) => { setFacture(null); setPiece(null); void navigate({ search: { vue: v as Vue, ...(plus.sous ? { sous: plus.sous } : {}), ...(plus.id ? { id: plus.id } : {}), ...(plus.chantier ? { chantier: plus.chantier } : {}) } }); }, deposer = (x?: Manque) => setDepot(x ? { manque: x } : {});
  const societe = useSocieteMoi(), s = societe.data, ouvertes: readonly Vue[] = [...(s?.papiers ? ["dossier" as const] : []), ...(s?.garanties ? ["garanties" as const, "sinistres" as const] : [])];
  const vues = VUES.filter(([v]) => SOCIETE.includes(v) ? ouvertes.includes(v) : !!m && (m.gere || ["jour", "achats", "chantiers", ...(m.montants ? ["devis"] : [])].includes(v))), seule = !m && q.isError && ouvertes.length > 0, ici = vues.some(([v]) => v === vue) ? vue : seule ? ouvertes[0]! : "jour", ouvrirDevis = (x: string) => aller("devis", { id: x }), auj = new Intl.DateTimeFormat("fr-CA", { timeZone: "Europe/Paris" }).format(new Date());
  return (
    <div className="space-y-5 p-4 sm:p-6">
      <PageHeader eyebrow="Gestion" title="Comptabilité" actions={m && <>{m.gere && <Button variant="outline" className="h-11" onClick={() => setDire(true)}><Mic />Dites-le<span className="-ml-1 hidden sm:inline">en une phrase</span></Button>}{!(vue === "chantiers" && chantier) && !SOCIETE.includes(ici) && <Button className="h-11" onClick={() => deposer()}><Upload />Déposer une pièce</Button>}</>} />
      <Etats chargement={q.isLoading || (q.isError && societe.isLoading)} erreur={seule ? null : (q.error as Error | null)}>{(m || seule) && <>
        <nav aria-label="Vue" className="grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap sm:gap-2">{vues.map(([v, nom, court]) => { const pourVous = v === "jour" && !m?.gere; return <Button key={v} variant={ici === v ? "default" : "outline"} aria-pressed={ici === v} aria-label={pourVous ? "Pour vous" : nom} className="h-11 px-0.5 text-[13px] sm:px-4 sm:text-sm" onClick={() => aller(v)}>{pourVous ? "Pour vous" : court ? <><span className="sm:hidden">{court}</span><span className="hidden sm:inline">{nom}</span></> : nom}</Button>; })}</nav>
        {ici === "dossier" && <DossierSociete />}
        {ici === "garanties" && <GarantiesSociete />}
        {ici === "sinistres" && <SinistresSociete />}
        {m && <>
        {ici === "jour" && !(SOCIETE.includes(vue) && societe.isLoading) && <Aujourdhui aller={aller} deposer={deposer} />}
        {vue === "factures" && m.gere && <Factures sous={(sous as SousFactures) ?? "preparer"} aller={aller} ouvrir={setFacture} />}
        {vue === "achats" && <Achats sous={(sous as SousAchats) ?? (m.gere ? "controler" : "toutes")} gere={m.gere} aller={aller} ouvrir={setPiece} deposer={deposer} />}
        {vue === "frais" && m.gere && <Frais sous={(sous as SousFrais) ?? "controler"} aller={aller} />}
        {vue === "chantiers" && (chantier ? <Dossier key={chantier} id={chantier} retour={() => aller("chantiers")} {...(m.montants ? { ouvrirDevis } : {})} ouvrirFacture={setFacture} /> : <Chantiers aller={aller} />)}
        {vue === "devis" && m.montants && <DevisEspace sous={(sous as SousDevis) ?? "signes"} id={id ?? null} aller={aller} />}
        {vue === "reglages" && m.gere && <Reglages sous={(sous as SousReglages) ?? "general"} aller={aller} />}
        {facture && m.gere && <FactureFeuille key={facture} id={facture} onFermer={() => setFacture(null)} ouvrir={setFacture} />}
        {piece && <PieceFeuille key={piece} id={piece} onFermer={() => setPiece(null)} ouvrir={setPiece} chantier={(x) => aller("chantiers", { chantier: x })} />}
        {depot && <Depot moi={m} aujourdhui={auj} manque={depot.manque ?? null} onFermer={() => setDepot(null)} />}{dire && <Dire onFermer={() => setDire(false)} />}
        </>}
      </>}</Etats>
    </div>
  );
}
