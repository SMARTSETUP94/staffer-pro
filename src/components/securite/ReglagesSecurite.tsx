/** Ce que la RH et les administrateurs écrivent. Rien n'est proposé d'avance : les cases partent vides. */
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Etats } from "@/components/heures-equipe/commun";
import { Carte, CHAMP, Pastille } from "@/components/rh/commun";
import { rpcSecurite, useRafraichirSecurite, useSecurite } from "@/lib/securite/client";
import { EMPLACEMENTS, NUMEROS_URGENCE } from "@/lib/securite/textes";
import type { Personne } from "@/lib/securite/regles";

type Reglages = { etapes: string[]; personnes: Personne[]; rappel: string; points_permis: string[]; pret: boolean; atelier: string | null };
type Cle = keyof typeof EMPLACEMENTS;

export function ReglagesSecurite() {
  const q = useSecurite<Reglages>(["reglages"], "securite_reglages_lire");
  const d = q.data;
  if (!d) return <Etats chargement={q.isLoading} erreur={q.error as Error | null}>{null}</Etats>;
  const manque = (["etapes", "personnes", "rappel"] as const).filter((k) => !d[k].length).map((k) => EMPLACEMENTS[k].titre);
  return (
    <div className="max-w-2xl space-y-4">
      <p role="status" className={`rounded-xl px-4 py-3 text-[15px] font-semibold ${d.pret ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-950"}`}>
        {d.pret ? "Le bouton « En cas d'accident » est visible." : `Le bouton « En cas d'accident » n'apparaît pas encore. À remplir : ${manque.join(" ; ")}.`}
      </p>
      <p className="text-sm text-muted-foreground">
        Les numéros {NUMEROS_URGENCE.join(", ")} sont déjà là. À l'atelier, l'adresse lue est : {d.atelier ?? "aucune, à ajouter dans « Lieux »"}.
      </p>
      <Lignes cle="etapes" valeur={d.etapes} />
      <Personnes valeur={d.personnes} />
      <Texte valeur={d.rappel} />
      <Lignes cle="points_permis" valeur={d.points_permis} />
    </div>
  );
}

function useEcrire(cle: Cle) {
  const rafraichir = useRafraichirSecurite();
  const [enCours, setEnCours] = useState(false);
  const ecrire = async (valeur: unknown) => {
    setEnCours(true);
    try { await rpcSecurite("securite_reglages_ecrire", { _cle: cle, _valeur: valeur }); toast.success("Enregistré."); await rafraichir(); }
    catch (e) { toast.error((e as Error).message, { duration: 9000 }); }
    finally { setEnCours(false); }
  };
  return { enCours, ecrire };
}

function Bloc({ cle, vide, children }: { cle: Cle; vide: boolean; children: ReactNode }) {
  const e = EMPLACEMENTS[cle];
  return (
    <Carte titre={e.titre} actions={vide ? <Pastille ton="orange">À remplir</Pastille> : undefined}>
      <p className="text-sm text-muted-foreground">{e.aide}</p>
      {children}
    </Carte>
  );
}

/** Une ligne de texte par étape ou par point. */
function Lignes({ cle, valeur }: { cle: "etapes" | "points_permis"; valeur: string[] }) {
  const [t, setT] = useState(valeur.join("\n"));
  const { enCours, ecrire } = useEcrire(cle);
  const lignes = t.split("\n").map((l) => l.trim()).filter(Boolean);
  return (
    <Bloc cle={cle} vide={!valeur.length}>
      <textarea aria-label={EMPLACEMENTS[cle].titre} className={`${CHAMP} h-auto py-2`} rows={6} value={t} onChange={(e) => setT(e.target.value)} />
      <Button className="h-11" disabled={enCours || lignes.join("\n") === valeur.join("\n")} onClick={() => void ecrire(lignes)}>Enregistrer</Button>
    </Bloc>
  );
}

function Texte({ valeur }: { valeur: string }) {
  const [t, setT] = useState(valeur);
  const { enCours, ecrire } = useEcrire("rappel");
  return (
    <Bloc cle="rappel" vide={!valeur}>
      <textarea aria-label={EMPLACEMENTS.rappel.titre} className={`${CHAMP} h-auto py-2`} rows={4} maxLength={2000} value={t} onChange={(e) => setT(e.target.value)} />
      <Button className="h-11" disabled={enCours || t.trim() === valeur} onClick={() => void ecrire(t)}>Enregistrer</Button>
    </Bloc>
  );
}

function Personnes({ valeur }: { valeur: Personne[] }) {
  const [l, setL] = useState<Personne[]>(valeur.length ? valeur : [{ nom: "", numero: "" }]);
  const { enCours, ecrire } = useEcrire("personnes");
  const change = (i: number, x: Partial<Personne>) => setL((y) => y.map((p, j) => (j === i ? { ...p, ...x } : p)));
  const pleines = l.filter((p) => p.nom.trim() || p.numero.trim());
  return (
    <Bloc cle="personnes" vide={!valeur.length}>
      <ul className="space-y-2">
        {l.map((p, i) => (
          <li key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_44px] gap-2">
            <input aria-label={`Nom, personne ${i + 1}`} placeholder="Nom" className={CHAMP} maxLength={80} value={p.nom} onChange={(e) => change(i, { nom: e.target.value })} />
            <input aria-label={`Numéro, personne ${i + 1}`} placeholder="Numéro" type="tel" className={CHAMP} maxLength={20} value={p.numero} onChange={(e) => change(i, { numero: e.target.value })} />
            <Button variant="ghost" className="h-11 w-11 p-0" aria-label={`Retirer la personne ${i + 1}`} onClick={() => setL((y) => y.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="h-11" disabled={l.length >= 12} onClick={() => setL((y) => [...y, { nom: "", numero: "" }])}><Plus className="mr-1 h-4 w-4" />Ajouter une personne</Button>
        <Button className="h-11" disabled={enCours || JSON.stringify(pleines) === JSON.stringify(valeur)} onClick={() => void ecrire(pleines)}>Enregistrer</Button>
      </div>
    </Bloc>
  );
}
