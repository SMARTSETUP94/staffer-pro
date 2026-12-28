/** Les listes de points à vérifier : une ligne par point. */
import { useEffect, useState } from "react";
import { Etats } from "@/components/heures-equipe/commun";
import { Champ } from "@/components/rh/commun";
import { Choix, Feuille, useAtelier, useGestes, Valider } from "./commun";

const NOMS = [["depart", "Avant départ"], ["revue", "Revue de plan"], ["ronde", "Sécurité"], ["accueil", "Accueil"]] as const;
export function Listes({ onFermer }: { onFermer: () => void }) {
  const q = useAtelier<{ options: Record<string, string[]> }>(["reglages"], "atelier_reglages"), [quoi, setQuoi] = useState<(typeof NOMS)[number][0]>("depart"), [t, setT] = useState(""), g = useGestes(onFermer), lu = q.data?.options[`points_${quoi}`];
  useEffect(() => { if (lu) setT(lu.join("\n")); }, [lu]);
  const lignes = t.split("\n").map((x) => x.trim()).filter((x) => x.length > 1), ok = lignes.length > 0 && lignes.length <= 30 && lignes.every((x) => x.length <= 160);
  return <Feuille titre="Les listes de points" aide="Une ligne par point, dans l'ordre où on les vérifie. Trente lignes au plus." onFermer={onFermer}>
    <Choix label="Quelle liste ?" valeur={quoi} options={NOMS} onChange={setQuoi} />
    <Etats chargement={q.isLoading} erreur={q.error as Error | null}><Champ label="Points"><textarea className="min-h-[240px] w-full rounded-lg border border-input bg-card px-3 py-2 text-[15px] focus-visible:outline-2 focus-visible:outline-ring" value={t} onChange={(e) => setT(e.target.value)} /></Champ></Etats>
    <Valider enCours={g.isPending} disabled={!ok} onClick={() => g.mutate([{ geste: "option", cle: `points_${quoi}`, valeur: [...new Set(lignes)] }])} />
  </Feuille>;
}
