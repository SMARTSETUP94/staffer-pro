/** Compléter ce qui manque sur la fiche d'une personne, sans quitter la page. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { PersonneRh } from "@/lib/rh";
import { Carte, Champ, CHAMP, rpcRh, useActionRh } from "./commun";

export type FicheRh = PersonneRh & { naissance?: string | null; adresse?: string | null; code_postal?: string | null; ville?: string | null };
type Cle = "adresse" | "code_postal" | "ville" | "naissance" | "poste" | "taux" | "telephone" | "email" | "matricule";
const CHAMPS: { cle: Cle; nom: string; type?: string; large?: boolean }[] = [
  { cle: "adresse", nom: "Adresse", large: true }, { cle: "code_postal", nom: "Code postal" }, { cle: "ville", nom: "Ville" }, { cle: "naissance", nom: "Date de naissance", type: "date" }, { cle: "poste", nom: "Poste" },
  { cle: "taux", nom: "Taux horaire brut (€)", type: "number" }, { cle: "matricule", nom: "Matricule Silae" }, { cle: "telephone", nom: "Téléphone", type: "tel" }, { cle: "email", nom: "E-mail", type: "email" },
];
export function Fiche({ personne: p, onFermer }: { personne: FicheRh; onFermer: () => void }) {
  const [v, setV] = useState<Partial<Record<Cle, string>>>({}), [statut, setStatut] = useState(""), action = useActionRh();
  const vus = CHAMPS.filter((c) => p.adresse !== undefined || (c.cle !== "matricule" && (c.cle === "poste" ? p.manques.includes("poste") : c.cle === "taux" ? p.manques.includes("taux horaire") : c.cle === "naissance" ? p.manques.includes("date de naissance") : c.cle === "telephone" || c.cle === "email" ? p.manques.includes("téléphone ou e-mail") : p.manques.includes("adresse"))));
  const champs = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => [k, k === "taux" ? Number(x!.replace(",", ".")) : x]));
  if (statut) champs.statut = statut;
  return (
    <Carte titre={`Fiche de ${p.prenom} ${p.nom}`}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); action.mutate({ faire: () => rpcRh("rh_fiche_completer", { _employe: p.employe_id, _champs: champs }), ok: "Fiche enregistrée.", apres: onFermer }); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          {vus.map((c) => <Champ key={c.cle} label={c.nom} large={c.large}><input className={CHAMP} type={c.type ?? "text"} step={c.type === "number" ? "0.01" : undefined} value={v[c.cle] ?? String((c.cle === "taux" ? p.taux : p[c.cle as keyof FicheRh]) ?? "")} onChange={(e) => setV({ ...v, [c.cle]: e.target.value })} /></Champ>)}
          {p.statut === "a_preciser" && <Champ label="Statut"><select className={CHAMP} value={statut} onChange={(e) => setStatut(e.target.value)}><option value="">À préciser</option>{["CDDU intermittent", "CDI", "CDD chantier", "Auto-entrepreneur"].map((s) => <option key={s}>{s}</option>)}</select></Champ>}
        </div>
        <div className="flex flex-wrap gap-2"><Button className="h-11" disabled={action.isPending || !Object.keys(champs).length}>Enregistrer</Button><Button type="button" variant="ghost" className="h-11" onClick={onFermer}>Fermer</Button></div>
      </form>
    </Carte>
  );
}
