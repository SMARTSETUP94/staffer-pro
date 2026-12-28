/** Personnes, dates, chantiers : la saisie commune à la RH (contrat) et aux chefs (demande). */
import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Annuaire } from "./NouveauContrat";
import type { DemandeLue } from "@/lib/rh";
import { Champ, CHAMP } from "./commun";

export type Saisie = { personnes: string[]; du: string; au: string; chantiers: string[]; mot: string };
export function SaisieContrat({ annuaire, valeur: v, onChange, lire, sansTexte, avecMot }: { annuaire?: Annuaire; valeur: Saisie; onChange: (v: Saisie) => void; lire: (t: string) => DemandeLue; sansTexte?: boolean; avecMot?: boolean }) {
  const [texte, setTexte] = useState(""), [doutes, setDoutes] = useState<string[]>([]);
  const P = annuaire?.personnes ?? [], C = annuaire?.chantiers ?? [];
  const liste = (cle: "personnes" | "chantiers", id: string) => { if (id && !v[cle].includes(id)) onChange({ ...v, [cle]: [...v[cle], id] }); };
  const nomP = (id: string) => { const p = P.find((x) => x.employe_id === id); return p ? `${p.prenom} ${p.nom}` : "…"; }, nomC = (id: string) => { const c = C.find((x) => x.id === id); return c ? (c.nom.startsWith(c.numero) ? c.nom : `${c.numero} ${c.nom}`) : "…"; };
  const Choisis = ({ cle, nom }: { cle: "personnes" | "chantiers"; nom: (id: string) => string }) => v[cle].length ? <div className="flex flex-wrap gap-2 pt-1">{v[cle].map((id) => <button key={id} type="button" className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-primary/10 px-3 text-sm" aria-label={`Retirer ${nom(id)}`} onClick={() => onChange({ ...v, [cle]: v[cle].filter((x) => x !== id) })}>{nom(id)} <X className="h-3.5 w-3.5" /></button>)}</div> : null;
  return (
    <div className="space-y-3">
      {!sansTexte && (
        <div className="space-y-2 rounded-lg bg-muted/50 p-3">
          <Champ label="Écrivez ou collez la demande"><textarea className={`${CHAMP} h-20 py-2`} value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Contrat pour Prénom Nom du 09/11 au 13/11 sur le 6063" /></Champ>
          <Button type="button" variant="outline" className="h-11" disabled={!texte.trim() || !annuaire} onClick={() => { const r = lire(texte); setDoutes(r.doutes); onChange({ ...v, personnes: r.personnes.map((p) => p.employe_id), du: r.du ?? "", au: r.au ?? "", chantiers: r.chantiers.map((c) => c.id) }); }}>Remplir</Button>
          {doutes.length > 0 && <ul role="alert" className="text-sm font-medium text-amber-900">{doutes.map((d) => <li key={d}>{d}</li>)}</ul>}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div><Champ label="Personne"><select className={CHAMP} value="" onChange={(e) => liste("personnes", e.target.value)}><option value="">{annuaire ? "Ajouter une personne" : "Chargement…"}</option>{P.map((p) => <option key={p.employe_id} value={p.employe_id}>{p.nom} {p.prenom}</option>)}</select></Champ><Choisis cle="personnes" nom={nomP} /></div>
        <div><Champ label="Chantiers"><select className={CHAMP} value="" onChange={(e) => liste("chantiers", e.target.value)}><option value="">Ajouter un chantier</option>{C.map((c) => <option key={c.id} value={c.id}>{nomC(c.id)}</option>)}</select></Champ><Choisis cle="chantiers" nom={nomC} /></div>
        <Champ label="Du"><input type="date" className={CHAMP} value={v.du} onChange={(e) => onChange({ ...v, du: e.target.value, au: v.au && v.au >= e.target.value ? v.au : e.target.value })} /></Champ>
        <Champ label="Au"><input type="date" className={CHAMP} value={v.au} min={v.du} onChange={(e) => onChange({ ...v, au: e.target.value })} /></Champ>
        {avecMot && <Champ label="Un mot pour la RH, si besoin" large><input className={CHAMP} maxLength={500} value={v.mot} onChange={(e) => onChange({ ...v, mot: e.target.value })} /></Champ>}
      </div>
    </div>
  );
}
