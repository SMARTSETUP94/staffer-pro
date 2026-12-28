/** Les petites feuilles à remplir : une question, une réponse, un bouton. */
import { useState } from "react";
import { Switch } from "@/components/ui/switch";
import { Champ, CHAMP } from "@/components/rh/commun";
import { Button } from "@/components/ui/button";
import { ajouterJours } from "@/lib/dispos";
import { dateCourte } from "@/lib/heures-equipe";
import { CAUSES, METIERS, MOTIFS, nomMotif, point, titreChantier, type Bloquee, type Chantier, type Geste, type Machine, type Matiere, type Motif, type Piece } from "@/lib/mon-atelier";
import { Choix, ChoixChantier, ChoixMetier, Feuille, useGestes, Valider } from "./commun";

const ZONE = "min-h-[88px] w-full rounded-lg border border-input bg-card px-3 py-2 text-[15px] focus-visible:outline-2 focus-visible:outline-ring";
type Fin = { onFermer: () => void };
type Court = Pick<Chantier, "id" | "numero" | "nom">;

export function FeuilleRepondre({ b, onFermer }: Fin & { b: Bloquee }) {
  const [t, setT] = useState(""), g = useGestes(onFermer);
  return <Feuille titre={`« ${b.piece} » : ${nomMotif(b.motif).toLowerCase()}`} aide={[titreChantier({ numero: b.numero, nom: b.chantier }), b.note, b.par && `Signalé par ${b.par}`].filter(Boolean).map((x) => point(x!)).join(" ")} onFermer={onFermer}>
    <Champ label="Réponse (facultatif)"><textarea className={ZONE} value={t} maxLength={1000} onChange={(e) => setT(e.target.value)} placeholder="Le plan est corrigé, c'est 1 240 et pas 1 420…" /></Champ>
    <Valider enCours={g.isPending} onClick={() => g.mutate([{ geste: "repondre", id: b.id, texte: t }])}>C'est réglé</Valider>
  </Feuille>;
}
export function FeuilleBloquee({ piece, onFermer }: Fin & { piece: Pick<Piece, "id" | "nom"> }) {
  const [m, setM] = useState<Motif | null>(null), [t, setT] = useState(""), g = useGestes(onFermer);
  return <Feuille titre={`« ${piece.nom} » est bloquée`} aide="Le bureau d'études ou le projet est prévenu tout de suite." onFermer={onFermer}>
    <Choix label="Pourquoi ?" valeur={m} options={MOTIFS.map((x) => [x.cle, x.nom] as const)} onChange={setM} />
    <Champ label="Une précision (facultatif)"><textarea className={ZONE} value={t} maxLength={1000} onChange={(e) => setT(e.target.value)} /></Champ>
    <Valider enCours={g.isPending} disabled={!m} onClick={() => g.mutate([{ geste: "bloque", piece_id: piece.id, motif: m!, texte: t }])}>Prévenir</Valider>
  </Feuille>;
}
export function FeuilleManque({ chantiers, chantier, piece, metier, aujourdhui, onFermer }: Fin & { chantiers: Court[]; chantier?: string | null; piece?: Pick<Piece, "id" | "nom">; metier?: number | null; aujourdhui: string }) {
  const [c, setC] = useState<string | null>(chantier ?? null), [t, setT] = useState(""), [q, setQ] = useState(""), [d, setD] = useState(""), [b, setB] = useState(false), g = useGestes(onFermer);
  return <Feuille titre="Il manque quelque chose" aide={piece ? `Pour « ${piece.nom} ». Le bureau d'études et le chargé d'affaires sont prévenus.` : "Le bureau d'études et le chargé d'affaires sont prévenus : ce sont eux qui commandent."} onFermer={onFermer}>
    <Champ label="Quoi ?"><input className={CHAMP} value={t} maxLength={300} onChange={(e) => setT(e.target.value)} placeholder="Contreplaqué 15 mm" /></Champ>
    <div className="grid grid-cols-2 gap-3"><Champ label="Combien ?"><input className={CHAMP} value={q} maxLength={60} onChange={(e) => setQ(e.target.value)} placeholder="6 plaques" /></Champ><Champ label="Pour quand ?"><input type="date" className={CHAMP} value={d} min={aujourdhui} onChange={(e) => setD(e.target.value)} /></Champ></div>
    {!piece && <Champ label="Pour quel chantier ?"><ChoixChantier valeur={c} chantiers={chantiers} onChange={setC} vide="L'atelier, sans chantier" /></Champ>}
    <label className="flex min-h-11 items-center justify-between gap-3 text-[15px]"><span>Ça bloque le travail</span><Switch checked={b} onCheckedChange={setB} aria-label="Ça bloque le travail" /></label>
    <Valider enCours={g.isPending} disabled={t.trim().length < 2} onClick={() => g.mutate([{ geste: "manque", affaire_id: c, piece_id: piece?.id ?? null, metier_id: metier ?? null, texte: t, quantite: q, pour_le: d || null, bloque: b }])}>Demander</Valider>
  </Feuille>;
}
export function FeuilleCommander({ ligne, aujourdhui, onFermer }: Fin & { ligne: Matiere; aujourdhui: string }) {
  const [f, setF] = useState(ligne.fournisseur ?? ""), [d, setD] = useState(ligne.promis_le ?? ""), [t, setT] = useState(""), g = useGestes(onFermer);
  return <Feuille titre={ligne.texte} aide={[ligne.affaire && titreChantier(ligne.affaire), ligne.quantite, ligne.par && `demandé par ${ligne.par}`].filter(Boolean).join(", ")} onFermer={onFermer}>
    <Champ label="Chez qui ? (facultatif)"><input className={CHAMP} value={f} maxLength={120} onChange={(e) => setF(e.target.value)} /></Champ>
    <Champ label="Promis pour le"><input type="date" className={CHAMP} value={d} min={aujourdhui} onChange={(e) => setD(e.target.value)} /></Champ>
    <Champ label="Un mot pour l'atelier (facultatif)"><input className={CHAMP} value={t} maxLength={300} onChange={(e) => setT(e.target.value)} /></Champ>
    <Valider enCours={g.isPending} onClick={() => g.mutate([{ geste: "commande", id: ligne.id, fournisseur: f, promis_le: d || null, texte: t }])}>C'est commandé</Valider>
  </Feuille>;
}
export function FeuilleRecevoir({ ligne, chantiers, onFermer }: Fin & { ligne?: Matiere; chantiers: Court[] }) {
  const [e, setE] = useState<"complet" | "partiel" | "abime">("complet"), [z, setZ] = useState(""), [t, setT] = useState(""), [quoi, setQuoi] = useState(""), [c, setC] = useState<string | null>(null), g = useGestes(onFermer);
  return <Feuille titre={ligne ? `Arrivé : ${ligne.texte}` : "Quelque chose est arrivé"} aide={ligne ? [ligne.affaire && titreChantier(ligne.affaire), ligne.quantite].filter(Boolean).join(", ") || undefined : undefined} onFermer={onFermer}>
    {!ligne && <><Champ label="Quoi ?"><input className={CHAMP} value={quoi} maxLength={300} onChange={(x) => setQuoi(x.target.value)} /></Champ><Champ label="Pour quel chantier ?"><ChoixChantier valeur={c} chantiers={chantiers} onChange={setC} vide="L'atelier, sans chantier" /></Champ></>}
    <Choix label="Dans quel état ?" valeur={e} options={[["complet", "Complet"], ["partiel", "Incomplet"], ["abime", "Abîmé"]]} onChange={setE} />
    {e !== "complet" && <Champ label="Qu'est-ce qui ne va pas ?"><input className={CHAMP} value={t} maxLength={300} onChange={(x) => setT(x.target.value)} placeholder={e === "partiel" ? "4 plaques sur 6" : "Un coin écrasé"} /></Champ>}
    <Champ label="Rangé où ? (facultatif)"><input className={CHAMP} value={z} maxLength={60} onChange={(x) => setZ(x.target.value)} placeholder="Rack A" /></Champ>
    <Valider enCours={g.isPending} disabled={!ligne && quoi.trim().length < 2} onClick={() => g.mutate([ligne ? { geste: "recu", id: ligne.id, etat: e, place: z, texte: t } : { geste: "recu", affaire_id: c, etat: e, place: z, texte: quoi }])}>Noter l'arrivée</Valider>
  </Feuille>;
}
export function FeuilleRefaire({ piece, metiers, onFermer }: Fin & { piece: Piece; metiers: number[] }) {
  const possibles = piece.metiers.map((m) => m.metier_id), [m, setM] = useState<number>(possibles.find((x) => metiers.includes(x)) ?? possibles[0] ?? 1), [d, setD] = useState<"refaire" | "reparer">("reparer"), [c, setC] = useState<string>("casse"), [h, setH] = useState(""), [t, setT] = useState(""), g = useGestes(onFermer);
  return <Feuille titre={`Refaire ou réparer « ${piece.nom} »`} aide="Le chef de projet est prévenu. La pièce redevient à faire pour ce métier." onFermer={onFermer}>
    <Choix label="Que faut-il faire ?" valeur={d} options={[["reparer", "Réparer"], ["refaire", "Refaire"]]} onChange={setD} />
    <div className="grid grid-cols-2 gap-3"><Champ label="Quel métier ?"><select className={CHAMP} value={m} onChange={(e) => setM(Number(e.target.value))}>{METIERS.filter((x) => possibles.includes(x.id)).map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</select></Champ><Champ label="Pourquoi ?"><select className={CHAMP} value={c} onChange={(e) => setC(e.target.value)}>{CAUSES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></Champ></div>
    <Champ label="Combien d'heures en plus, à peu près ?"><input className={CHAMP} inputMode="decimal" value={h} onChange={(e) => setH(e.target.value.replace(",", ".").replace(/[^\d.]/g, ""))} placeholder="2" /></Champ>
    <Champ label="Une précision (facultatif)"><textarea className={ZONE} value={t} maxLength={500} onChange={(e) => setT(e.target.value)} /></Champ>
    <Valider enCours={g.isPending} onClick={() => g.mutate([{ geste: "reprise", piece_id: piece.id, metier_id: m, decision: d, cause: c, heures: h && Number(h) <= 400 ? h : null, texte: t }])} />
  </Feuille>;
}
export function FeuilleDecocher({ piece, metier, onFermer }: Fin & { piece: Pick<Piece, "id" | "nom">; metier: number }) {
  const [t, setT] = useState(""), g = useGestes(onFermer);
  return <Feuille titre={`« ${piece.nom} » n'est pas finie ?`} aide="La pièce redevient à faire. Le motif reste dans l'historique." onFermer={onFermer}>
    <Champ label="Pourquoi ?"><input className={CHAMP} value={t} maxLength={300} onChange={(e) => setT(e.target.value)} placeholder="Il reste deux poteaux" /></Champ>
    <Valider enCours={g.isPending} disabled={t.trim().length < 3} onClick={() => g.mutate([{ geste: "rouvrir", piece_id: piece.id, metier_id: metier, motif: t }])}>Décocher</Valider>
  </Feuille>;
}
const SUIVI = { panne: "à l'arrêt", surveiller: "à surveiller", repare: "de nouveau en marche", entretien: "entretien fait" } as const;
export function FeuilleMachine({ machine, aujourdhui, change = true, onFiche, onFermer }: Fin & { machine: Machine; aujourdhui: string; change?: boolean; onFiche?: () => void }) {
  const [e, setE] = useState<Machine["etat"] | null>(machine.etat === "marche" ? null : "marche"), [t, setT] = useState(""), [d, setD] = useState(machine.retour_le ?? ""), g = useGestes(onFermer);
  return <Feuille titre={machine.nom} aide={[machine.contact && `À appeler en cas de panne : ${machine.contact}`, change && "À l'arrêt ou de nouveau en marche, tous les chefs sont prévenus."].filter(Boolean).join(". ") || undefined} onFermer={onFermer}>
    {change && <><Choix label="Comment va-t-elle ?" valeur={e} options={[["marche", "En marche"], ["surveiller", "À surveiller"], ["arret", "À l'arrêt"]]} onChange={setE} />
      {e && e !== "marche" && <><Champ label="Que se passe-t-il ?"><input className={CHAMP} value={t} maxLength={300} onChange={(x) => setT(x.target.value)} placeholder="Broche bloquée" /></Champ><Champ label="Retour prévu le (facultatif)"><input type="date" className={CHAMP} value={d} min={aujourdhui} onChange={(x) => setD(x.target.value)} /></Champ></>}
      <Valider enCours={g.isPending} disabled={!e || (e === machine.etat && !t.trim() && d === (machine.retour_le ?? ""))} onClick={() => g.mutate([{ geste: "machine", id: machine.id, etat: e!, texte: t, retour_le: d || null }])} />
      <div className="flex flex-wrap gap-2">{machine.entretien_jours !== null && <Button variant="outline" className="h-11 flex-1" disabled={g.isPending} onClick={() => g.mutate([{ geste: "entretien", id: machine.id }])}>Entretien fait aujourd'hui</Button>}{onFiche && <Button variant="outline" className="h-11 flex-1" onClick={onFiche}>Changer la fiche</Button>}</div></>}
    {machine.suivi && machine.suivi.length > 0 && <ul aria-label="Historique" className="border-t border-border pt-2 text-sm">{machine.suivi.map((s) => <li key={s.le + s.genre} className="py-1"><strong>{dateCourte(s.le)}</strong> : {SUIVI[s.genre]}{s.note ? `, ${s.note}` : ""}{s.par ? ` (${s.par.split(" ")[0]})` : ""}</li>)}</ul>}
  </Feuille>;
}
const veille = (c: Pick<Chantier, "depart">, aujourdhui: string) => { let d = c.depart ? ajouterJours(c.depart, -1) : ajouterJours(aujourdhui, 11); while ([0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay())) d = ajouterJours(d, -1); return d < aujourdhui ? aujourdhui : d; };
/** De quand à quand un métier travaille sur ce chantier : la même période que le planning atelier. */
export function FeuillePeriode({ chantier, metier, aujourdhui, onFermer }: Fin & { chantier: Chantier; metier: number; aujourdhui: string }) {
  const [m, setM] = useState(metier), e = chantier.metiers.find((x) => x.metier_id === m), [a, setA] = useState(e?.debut ?? aujourdhui), [b, setB] = useState(e?.fin && e.fin >= aujourdhui ? e.fin : veille(chantier, aujourdhui)), g = useGestes(onFermer);
  const changer = (v: number | null) => { if (!v) return; const x = chantier.metiers.find((y) => y.metier_id === v); setM(v); setA(x?.debut ?? aujourdhui); setB(x?.fin && x.fin >= aujourdhui ? x.fin : veille(chantier, aujourdhui)); };
  return <Feuille titre={`Quand travaille-t-on sur ${titreChantier(chantier)} ?`} aide="Cette période se voit au planning atelier et sert à compter la charge de la semaine." onFermer={onFermer}>
    <Champ label="Métier"><ChoixMetier valeur={m} onChange={changer} /></Champ>
    <div className="grid grid-cols-2 gap-3"><Champ label="Du"><input type="date" className={CHAMP} value={a} onChange={(x) => { setA(x.target.value); if (b < x.target.value) setB(x.target.value); }} /></Champ><Champ label="Au"><input type="date" className={CHAMP} value={b} min={a} onChange={(x) => setB(x.target.value)} /></Champ></div>
    <Valider enCours={g.isPending} disabled={!a || !b || b < aujourdhui} onClick={() => g.mutate([{ geste: "periode", affaire_id: chantier.id, metier_id: m, du: a, au: b }])} />
  </Feuille>;
}
export function FeuilleLancer({ chantier, metier, aujourdhui, onFermer }: Fin & { chantier: Chantier; metier: number | null; aujourdhui: string }) {
  const [z, setZ] = useState(chantier.zone ?? ""), [t, setT] = useState(chantier.note ?? ""), [a, setA] = useState(""), [b, setB] = useState(""), g = useGestes(onFermer), nom = METIERS.find((m) => m.id === metier)?.nom.toLowerCase();
  const gestes: Geste[] = [...(chantier.source === "devis" ? [{ geste: "pieces_du_devis", affaire_id: chantier.id }] : []), { geste: "lancer", affaire_id: chantier.id, zone: z, texte: t }, ...(metier && a && b ? [{ geste: "periode", affaire_id: chantier.id, metier_id: metier, du: a, au: b }] : [])];
  return <Feuille titre={`Lancer ${titreChantier(chantier)}`} aide={chantier.source === "devis" ? "Les pièces seront créées depuis le devis signé. Le chef de projet est prévenu." : "Le chef de projet est prévenu, et ce qui manque encore s'affiche."} onFermer={onFermer}>
    {metier !== null && <div className="space-y-1"><span className="block text-sm font-medium">Période en {nom} (facultatif)</span><div className="grid grid-cols-2 gap-3"><input type="date" aria-label="Du" className={CHAMP} value={a} min={aujourdhui} onChange={(x) => { setA(x.target.value); if (!b || b < x.target.value) setB(veille(chantier, x.target.value)); }} /><input type="date" aria-label="Au" className={CHAMP} value={b} min={a || aujourdhui} onChange={(x) => setB(x.target.value)} /></div></div>}
    <Champ label="Où est-ce qu'on le pose ? (facultatif)"><input className={CHAMP} value={z} maxLength={60} onChange={(e) => setZ(e.target.value)} placeholder="Zone B, le long du mur" /></Champ>
    <Champ label="Un mot pour l'équipe (facultatif)"><textarea className={ZONE} value={t} maxLength={500} onChange={(e) => setT(e.target.value)} /></Champ>
    <Valider enCours={g.isPending} onClick={() => g.mutate(gestes)}>Lancer la fabrication</Valider>
  </Feuille>;
}
export function FeuillePrevenir({ chantier, metier, depart = "retard", onFermer }: Fin & { chantier: Court; metier: number | null; depart?: "retard" | "question" | "date" }) {
  const [q, setQ] = useState<"retard" | "question" | "date">(depart), [j, setJ] = useState("1"), [m, setM] = useState<number | null>(metier), [t, setT] = useState(""), g = useGestes(onFermer);
  return <Feuille titre={`Prévenir le projet, ${titreChantier(chantier)}`} aide="Le message part dans la discussion du chantier, au chef de projet et au chargé d'affaires." onFermer={onFermer}>
    <Choix label="C'est pour quoi ?" valeur={q} options={[["retard", "Un retard"], ["date", "La date"], ["question", "Une question"]]} onChange={setQ} />
    {q === "retard" && <div className="grid grid-cols-2 gap-3"><Champ label="Combien de jours ?"><input type="number" min={1} max={60} className={CHAMP} value={j} onChange={(e) => setJ(e.target.value)} /></Champ><Champ label="Quel métier ?"><ChoixMetier valeur={m} onChange={setM} tous="Tout l'atelier" /></Champ></div>}
    <Champ label={q === "question" ? "Votre question" : "Un mot (facultatif)"}><textarea className={ZONE} value={t} maxLength={800} onChange={(e) => setT(e.target.value)} placeholder={q === "date" ? "Une semaine approximative suffit pour commencer" : undefined} /></Champ>
    <Valider enCours={g.isPending} disabled={q === "question" && t.trim().length < 3} onClick={() => g.mutate([{ geste: "prevenir", affaire_id: chantier.id, quoi: q, metier_id: q === "retard" ? m : null, jours: q === "retard" && Number(j) >= 1 ? Number(j) : null, texte: t }])}>Envoyer</Valider>
  </Feuille>;
}
export function FeuilleRanger({ chantier, onFermer }: Fin & { chantier: Chantier }) {
  const [z, setZ] = useState(chantier.zone ?? ""), [t, setT] = useState(chantier.note ?? ""), g = useGestes(onFermer);
  return <Feuille titre={titreChantier(chantier)} aide="Où sont les pièces, et ce que l'équipe doit savoir." onFermer={onFermer}>
    <Champ label="Rangé où ? (vide : la place est libérée)"><input className={CHAMP} value={z} maxLength={60} onChange={(e) => setZ(e.target.value)} placeholder="Zone B" /></Champ>
    <Champ label="Note pour l'atelier"><textarea className={ZONE} value={t} maxLength={500} onChange={(e) => setT(e.target.value)} /></Champ>
    <Valider enCours={g.isPending} onClick={() => g.mutate([...(z !== (chantier.zone ?? "") ? [{ geste: "ranger", affaire_id: chantier.id, zone: z }] : []), ...(t !== (chantier.note ?? "") ? [{ geste: "note", affaire_id: chantier.id, texte: t }] : [])])} />
  </Feuille>;
}
export function FeuilleRenfort({ chantiers, metier, du, nombre = 1, aujourdhui, onFermer }: Fin & { chantiers: Court[]; metier: number | null; du?: string; nombre?: number; aujourdhui: string }) {
  const [m, setM] = useState<number | null>(metier ?? 1), [n, setN] = useState(String(nombre)), [a, setA] = useState(du && du > aujourdhui ? du : ajouterJours(aujourdhui, 1)), [b, setB] = useState(ajouterJours(du && du > aujourdhui ? du : ajouterJours(aujourdhui, 1), 4)), [c, setC] = useState<string | null>(null), [t, setT] = useState(""), g = useGestes(onFermer);
  return <Feuille titre="Demander un renfort" aide="La logistique et la RH sont prévenues. La réponse arrive ici." onFermer={onFermer}>
    <div className="grid grid-cols-2 gap-3"><Champ label="Métier"><ChoixMetier valeur={m} onChange={setM} /></Champ><Champ label="Combien ?"><input type="number" min={1} max={20} className={CHAMP} value={n} onChange={(e) => setN(e.target.value)} /></Champ><Champ label="Du"><input type="date" className={CHAMP} value={a} min={aujourdhui} onChange={(e) => { setA(e.target.value); if (b < e.target.value) setB(e.target.value); }} /></Champ><Champ label="Au"><input type="date" className={CHAMP} value={b} min={a} onChange={(e) => setB(e.target.value)} /></Champ></div>
    <Champ label="Pour quel chantier ?"><ChoixChantier valeur={c} chantiers={chantiers} onChange={setC} vide="Pas un chantier précis" /></Champ>
    <Champ label="Un mot (facultatif)"><input className={CHAMP} value={t} maxLength={300} onChange={(e) => setT(e.target.value)} /></Champ>
    <Valider enCours={g.isPending} disabled={!m || !a || !b || Number(n) < 1} onClick={() => g.mutate([{ geste: "renfort", metier_id: m!, nombre: Number(n), du: a, au: b, affaire_id: c, texte: t }])}>Demander</Valider>
  </Feuille>;
}
