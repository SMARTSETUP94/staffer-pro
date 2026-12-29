/** Les notes de frais de l'équipe : la comptable contrôle, la direction valide, le remboursement part avec les paiements. */
import { useState } from "react";
import { Etats } from "@/components/heures-equipe/commun";
import { CHAMP } from "@/components/rh/commun";
import { CATEGORIES_FRAIS, euros, jourCourt, jourFr, n, tableauFrais, titre, type Geste, type Note } from "@/lib/compta";
import { Bouton, ChoixChantier, Mot, Onglets, useCompta, useGestes, useListes, Vide, Visionneuse } from "./commun";
import type { Aller } from "./Aujourdhui";
import { exporter } from "./export";

export type SousFrais = "controler" | "questions" | "valider" | "rembourser" | "finies";
type Lues = { moi: { direction: boolean; frais: boolean }; aujourdhui: string; nombres: Record<Exclude<SousFrais, "finies">, number>; ttc: number; rows: Note[] };
export function Frais({ sous, aller }: { sous: SousFrais; aller: Aller }) {
  const l = useCompta<Lues>(["frais", sous], "compta_frais_lire", { _vue: sous }), d = l.data, k = d?.nombres, g = useGestes(), par = new Map<string, Note[]>(); for (const x of d?.rows ?? []) par.set(x.qui.id, [...(par.get(x.qui.id) ?? []), x]);
  return (
    <div className="space-y-4">
      <Onglets label="Étape de la note" valeur={sous} onChange={(v) => aller("frais", { sous: v })} choix={[["controler", "À contrôler", k?.controler], ["questions", "Réponses attendues", k?.questions], ["valider", "À valider", k?.valider], ["rembourser", "À rembourser", k?.rembourser], ["finies", "Terminées"]]} />
      <Etats chargement={l.isLoading} erreur={l.error as Error | null}>{d && (d.rows.length ? <>
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm text-muted-foreground">{n(d.rows.length, "note")}, {euros(d.ttc)} TTC.{sous === "valider" && !d.moi.frais ? " C'est la direction qui valide." : sous === "rembourser" ? " Elles partent avec la prochaine liste de paiements." : ""}</p><Bouton variant="ghost" onClick={() => void exporter("Notes de frais", tableauFrais(d.rows))}>Excel</Bouton></div>
        {[...par].map(([id, r]) => <Groupe key={id} rows={r} sous={sous} auj={d.aujourdhui} droit={d.moi.frais} g={g} />)}
      </> : <Vide>{sous === "controler" ? "Toutes les notes de frais sont contrôlées." : sous === "questions" ? "Personne ne doit de réponse." : sous === "valider" ? "Rien à valider." : sous === "rembourser" ? "Rien à rembourser." : "Rien ici pour l'instant."}</Vide>)}</Etats>
    </div>
  );
}
function Groupe({ rows, sous, auj, droit, g }: { rows: Note[]; sous: SousFrais; auj: string; droit: boolean; g: ReturnType<typeof useGestes> }) {
  const nettes = rows.filter((x) => !x.alertes.length), t = rows.reduce((s, x) => s + x.ttc, 0), nom = rows[0]!.qui.nom;
  return <section aria-label={nom} className="overflow-hidden rounded-xl border border-border bg-card"><header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3"><h2 className="font-semibold">{nom} <span className="font-normal text-muted-foreground">{n(rows.length, "note")}, {euros(t)}</span></h2>
    {sous === "controler" && nettes.length > 1 && <Bouton variant="outline" enCours={g.isPending} onClick={() => g.mutate(nettes.map((x) => ({ geste: "frais_controler", id: x.id })))}>{nettes.length === rows.length ? "Tout est bon" : `Les ${nettes.length} sans remarque sont bonnes`}</Bouton>}{sous === "valider" && droit && <Bouton enCours={g.isPending} onClick={() => g.mutate([{ geste: "frais_valider", ids: rows.map((x) => x.id) }])}>Valider</Bouton>}{sous === "rembourser" && droit && <Bouton variant="outline" enCours={g.isPending} onClick={() => g.mutate([{ geste: "frais_rembourser", ids: rows.map((x) => x.id), le: auj }])}>Noter le remboursement</Bouton>}</header>
    <ul className="divide-y divide-border">{rows.map((x) => <UneNote key={x.id} x={x} sous={sous} auj={auj} droit={droit} g={g} />)}</ul></section>;
}
function UneNote({ x, sous, auj, droit, g }: { x: Note; sous: SousFrais; auj: string; droit: boolean; g: ReturnType<typeof useGestes> }) {
  const [voir, setVoir] = useState(false), [o, setO] = useState<null | "question" | "refus" | "chantier">(null), [t, setT] = useState(""), [aff, setAff] = useState<string | null>(x.affaire?.id ?? null), l = useListes(o === "chantier"), faire = (y: Geste) => g.mutate([y], { onSuccess: () => { setO(null); setT(""); } });
  return <li className="space-y-2 px-4 py-3">
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1"><div className="min-w-0 flex-1"><strong className="font-medium">{x.fournisseur}</strong> <span className="text-sm text-muted-foreground">{jourCourt(x.le, auj)}, {(CATEGORIES_FRAIS[x.categorie] ?? x.categorie).toLowerCase()}</span><span className="block text-sm">{x.affaire ? titre(x.affaire) : x.chantier_libre ? `«\u00a0${x.chantier_libre}\u00a0»` : "Sans chantier"}{x.commentaire ? <span className="text-muted-foreground"> · {x.commentaire}</span> : ""}</span></div><span className="text-right tabular-nums"><strong>{euros(x.ttc)}</strong><span className="block text-[13px] text-muted-foreground">{x.tva > 0 ? `dont ${euros(x.tva)} de TVA` : "sans TVA"}</span></span></div>
    {(x.alertes.length > 0 || x.question || x.motif_rejet || x.rembourse_le) && <div className="flex flex-wrap items-center gap-1.5">{x.alertes.map((a) => <Mot key={a} ton="orange">{a}</Mot>)}{x.question && <p className="w-full text-sm"><strong>Question :</strong> {x.question}{x.reponse ? <> <strong>Réponse :</strong> {x.reponse}</> : ""}</p>}{x.motif_rejet && <p className="w-full text-sm">Refusée : {x.motif_rejet}</p>}{x.rembourse_le && <Mot ton="ok">Remboursée le {jourFr(x.rembourse_le)}</Mot>}</div>}
    {o === "chantier" ? <div className="flex flex-wrap items-center gap-2"><div className="min-w-[240px] flex-1"><ChoixChantier valeur={aff} listes={l.data} onChange={setAff} /></div><Bouton variant="outline" onClick={() => setO(null)}>Annuler</Bouton><Bouton enCours={g.isPending} disabled={!aff} onClick={() => faire({ geste: "frais_controler", id: x.id, affaire_id: aff })}>Ranger, et c'est bon</Bouton></div>
      : o ? <div className="flex flex-wrap items-center gap-2"><input aria-label={o === "question" ? "Votre question" : "Pourquoi la refuser"} autoFocus className={`${CHAMP} min-w-[240px] flex-1`} maxLength={500} placeholder={o === "question" ? `Une question à ${x.qui.nom.split(" ")[0]}` : "La raison sera lue par la personne"} value={t} onChange={(e) => setT(e.target.value)} /><Bouton variant="outline" onClick={() => setO(null)}>Annuler</Bouton><Bouton enCours={g.isPending} disabled={!t.trim()} onClick={() => faire(o === "question" ? { geste: "frais_controler", id: x.id, etat: "question", texte: t } : { geste: "frais_rejeter", id: x.id, texte: t })}>{o === "question" ? "Demander" : "Refuser"}</Bouton></div>
      : <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap [&>button]:px-2 sm:[&>button]:px-4">{x.justificatif && <Bouton variant="outline" aria-expanded={voir} onClick={() => setVoir((v) => !v)}>{voir ? "Cacher le ticket" : "Voir le ticket"}</Bouton>}{["controler", "questions"].includes(sous) && <>{x.affaire && <Bouton enCours={g.isPending} onClick={() => faire({ geste: "frais_controler", id: x.id })}>C'est bon</Bouton>}<Bouton variant={x.affaire ? "outline" : "default"} onClick={() => setO("chantier")}>{x.affaire ? "Changer de chantier" : "Choisir le chantier"}</Bouton><Bouton variant="ghost" onClick={() => setO("question")}>Poser une question</Bouton></>}{["controler", "valider"].includes(sous) && droit && <Bouton variant="ghost" onClick={() => setO("refus")}>Refuser</Bouton>}</div>}
    {voir && <Visionneuse genre="frais" id={x.id} haut="max-h-[70dvh]" />}
  </li>;
}
