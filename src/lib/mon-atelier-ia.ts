/** « Raconter mon tour » : ce qu'on donne à l'IA, ce qu'elle doit rendre, et sa traduction en gestes. L'IA ne voit que des numéros, des prénoms et des noms de pièces : ni prix, ni taux, ni téléphone. */
import { z } from "zod";
import { ajouterJours } from "@/lib/dispos";
import { nomJour } from "@/lib/heures-equipe";
import { METIERS, titreChantier, type Geste, type Journee, type Machine, type PiecesLues } from "@/lib/mon-atelier";

const CLES: Record<string, number> = { menuiserie: 1, metallerie: 2, peinture: 3, numerique: 4, tapisserie: 5, impression: 9 };
const metier = z.enum(["menuiserie", "metallerie", "peinture", "numerique", "tapisserie", "impression"]).nullable();
export const tourSchema = z.object({
  gestes: z.array(z.object({
    geste: z.enum(["travail", "retirer", "fini", "bloque", "manque", "recu", "renfort", "prevenir", "machine", "ranger", "note", "reprise"]),
    chantier: z.string().nullable(), metier, personnes: z.array(z.string()), jours: z.array(z.string()), piece: z.string().nullable(), ligne: z.string().nullable(), machine: z.string().nullable(),
    choix: z.string().nullable(), texte: z.string().nullable(), quantite: z.string().nullable(), date: z.string().nullable(), nombre: z.number().nullable(), bloque: z.boolean().nullable(),
  })),
  a_preciser: z.array(z.string()),
});
export type TourLu = z.infer<typeof tourSchema>;
export type LignePreparee = { phrase: string; alertes: string[]; geste: Geste | null };
export type Prepare = { lignes: LignePreparee[]; doutes: string[] };

export const SYSTEME_TOUR = `Tu aides un chef d'atelier de décors à noter son tour. Il parle vite : transforme ce qu'il dit en gestes, sans rien inventer.
Règles :
- Utilise seulement les codes fournis : chantiers par leur numéro, personnes P1…, pièces X1…, matières M1…, machines E1…
- « travail » : donner du travail à des personnes (chantier, metier, personnes, jours au format AAAA-MM-JJ). « jusqu'à vendredi » = tous les jours ouvrés jusqu'à vendredi compris. Sans jour dit : aujourd'hui.
- « retirer » : elles ne font plus ce travail. « fini » : une pièce est finie (piece), ou tout le métier sur le chantier (piece vide). Il faut toujours le métier ; sinon, celui du chef.
- « bloque » : piece obligatoire, choix = plan_manquant_illisible, cote_a_verifier, matiere_manquante ou piece_a_refaire.
- « manque » : il faut commander (texte = quoi, quantite, date = pour quand, bloque = vrai si le travail s'arrête). « recu » : c'est arrivé (ligne si elle est dans la liste, sinon texte ; choix = complet, partiel ou abime).
- « renfort » : nombre de personnes, metier, jours (premier et dernier). « prevenir » : choix = retard (nombre = jours), question ou date (demander la date de montage).
- « machine » : choix = marche, surveiller ou arret ; date = retour prévu. « ranger » : texte = la zone. « note » : une consigne pour le chantier. « reprise » : piece, choix = refaire ou reparer.
- Un prénom porté par deux personnes, un chantier ou une pièce que tu ne retrouves pas : n'écris pas le geste, pose la question dans a_preciser, en une phrase courte et en vouvoyant.
- Laisse vide (null ou liste vide) ce qui n'est pas dit. Ne note jamais une raison d'absence ni un état de santé.`;

export type Reperes = { chantiers: Map<string, string>; personnes: Map<string, { id: string; origine: string; prenom: string }>; pieces: Map<string, { id: string; affaire: string; nom: string }>; matieres: Map<string, string>; machines: Map<string, Machine> };
/** Les chantiers dont il parle : ceux qu'il nomme, puis ceux où l'équipe travaille. Six au plus : on ne donne que leurs pièces. */
export function chantiersCites(texte: string, j: Journee): string[] {
  const t = ` ${texte.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")} `, mots = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").split(/[^a-z0-9]+/).filter((m) => m.length > 4);
  const dits = j.chantiers.filter((c) => t.includes(c.numero) || mots(titreChantier(c).slice(c.numero.length)).some((m) => t.includes(m))), ici = j.chantiers.filter((c) => c.equipe > 0 && !dits.includes(c));
  return [...dits, ...ici].slice(0, 6).map((c) => c.id);
}
export function contexteTour(texte: string, j: Journee, machines: Machine[], pieces: PiecesLues[]): { contenu: string; reperes: Reperes } {
  const r: Reperes = { chantiers: new Map(j.chantiers.map((c) => [c.numero, c.id])), personnes: new Map(), pieces: new Map(), matieres: new Map(), machines: new Map() }, num = new Map(j.chantiers.map((c) => [c.id, c.numero])), nomM = (id: number | null) => METIERS.find((m) => m.id === id)?.nom.toLowerCase() ?? "autre";
  j.equipe.forEach((p, i) => r.personnes.set(`P${i + 1}`, { id: p.id, origine: p.origine, prenom: p.prenom })); machines.forEach((m, i) => r.machines.set(`E${i + 1}`, m)); j.matieres.forEach((m, i) => r.matieres.set(`M${i + 1}`, m.id));
  let n = 0; const lignesPieces = pieces.flatMap((l) => l.pieces.map((p) => { const k = `X${++n}`; r.pieces.set(k, { id: p.id, affaire: l.affaire_id, nom: p.nom }); return `${k} ${num.get(l.affaire_id)} : ${p.nom}${p.quantite > 1 ? ` (x${p.quantite})` : ""}, ${p.metiers.map((m) => `${nomM(m.metier_id)}${m.fini ? " fini" : ""}`).join(", ")}`; }));
  const jours = Array.from({ length: 12 }, (_, i) => ajouterJours(j.jour, i)).map((d) => `${nomJour(d)} = ${d}`).join(", ");
  const contenu = [`Jour : ${j.jour}. ${jours}.`, `Le chef : ${j.moi.prenom ?? "?"}, métier ${j.moi.metiers.map(nomM).join(" et ") || "tous"}.`,
    `Chantiers :\n${j.chantiers.map((c) => `${titreChantier(c)}${c.depart ? `, départ ${c.depart}` : ", sans date"}`).join("\n")}`,
    `Personnes :\n${j.equipe.map((p, i) => `P${i + 1} ${p.prenom} ${p.nom.slice(0, 1)}., ${nomM(p.metier_id)}${p.travail.length ? `, sur ${p.travail.map((t) => t.numero).join(" et ")}` : ""}`).join("\n")}`,
    lignesPieces.length ? `Pièces :\n${lignesPieces.slice(0, 160).join("\n")}` : "", j.matieres.length ? `Matières attendues :\n${j.matieres.map((m, i) => `M${i + 1} ${m.texte}${m.affaire ? ` pour ${m.affaire.numero}` : ""}`).join("\n")}` : "", machines.length ? `Machines :\n${machines.map((m, i) => `E${i + 1} ${m.nom}`).join("\n")}` : "",
    `Ce que dit le chef :\n${texte}`].filter(Boolean).join("\n\n");
  return { contenu, reperes: r };
}
const DATE = /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
/** Traduit la réponse de l'IA en gestes de la base. Un repère inconnu devient une question, jamais une invention. */
export function gestesDuTour(l: TourLu, r: Reperes, j: Journee): { gestes: Geste[]; doutes: string[] } {
  const gestes: Geste[] = [], doutes = l.a_preciser.map((d) => d.trim()).filter(Boolean).slice(0, 6), defaut = j.moi.metiers.length === 1 ? j.moi.metiers[0]! : null;
  for (const x of l.gestes.slice(0, 30)) {
    const aff = x.chantier ? r.chantiers.get(x.chantier.trim().match(/^\S+/)?.[0] ?? "") : undefined, piece = x.piece ? r.pieces.get(x.piece.trim()) : undefined, m = x.metier ? CLES[x.metier]! : defaut, date = x.date && DATE.test(x.date) ? x.date : null, jours = [...new Set(x.jours.filter((d) => DATE.test(d)))].sort(), texte = x.texte?.trim() || null, a = piece?.affaire ?? aff ?? null;
    if (x.chantier && !aff) { doutes.push(`Quel est le chantier « ${x.chantier} » ?`); continue; }
    if (x.piece && !piece) { doutes.push(`Je n'ai pas retrouvé une pièce${x.chantier ? ` du ${x.chantier}` : ""}${texte ? ` (${texte})` : ""}. Laquelle ?`); continue; }
    if (x.geste === "travail" || x.geste === "retirer") {
      const p = x.personnes.map((k) => r.personnes.get(k.trim())).filter((v): v is NonNullable<typeof v> => !!v).map(({ id, origine }) => ({ id, origine }));
      if (!p.length || (x.geste === "travail" && !a)) { doutes.push(p.length ? "Sur quel chantier ?" : "Qui met-on sur ce travail ?"); continue; }
      if (x.geste === "travail" && !m) { doutes.push("Pour quel métier ?"); continue; }
      gestes.push({ geste: x.geste, affaire_id: a, metier_id: x.geste === "travail" ? m : null, personnes: p, jours: jours.length ? jours : [j.jour], ...(x.geste === "travail" ? { remplacer: true } : {}) });
    } else if (x.geste === "fini") { if (!a || !m) { doutes.push("Qu'est-ce qui est fini, et dans quel métier ?"); continue; } gestes.push({ geste: "fini", affaire_id: a, piece_id: piece?.id ?? null, metier_id: m }); }
    else if (x.geste === "bloque") { if (!piece) { doutes.push("Quelle pièce est bloquée ?"); continue; } gestes.push({ geste: "bloque", piece_id: piece.id, motif: ["plan_manquant_illisible", "cote_a_verifier", "matiere_manquante", "piece_a_refaire"].includes(x.choix ?? "") ? x.choix : "cote_a_verifier", texte }); }
    else if (x.geste === "manque") { if (!texte) { doutes.push("Qu'est-ce qu'il manque ?"); continue; } gestes.push({ geste: "manque", affaire_id: a, piece_id: piece?.id ?? null, metier_id: m, texte, quantite: x.quantite, pour_le: date, bloque: x.bloque === true }); }
    else if (x.geste === "recu") { const id = x.ligne ? r.matieres.get(x.ligne.trim()) : undefined; if (!id && !texte) { doutes.push("Qu'est-ce qui est arrivé ?"); continue; } gestes.push({ geste: "recu", ...(id ? { id, texte: x.choix && x.choix !== "complet" ? texte : null } : { affaire_id: a, texte }), etat: ["complet", "partiel", "abime"].includes(x.choix ?? "") ? x.choix : "complet" }); }
    else if (x.geste === "renfort") { const du = jours[0] ?? date; if (!m || !du) { doutes.push("Un renfort dans quel métier, et quels jours ?"); continue; } gestes.push({ geste: "renfort", metier_id: m, nombre: Math.min(20, Math.max(1, Math.round(x.nombre ?? 1))), du, au: jours[jours.length - 1] ?? du, affaire_id: a, texte }); }
    else if (x.geste === "prevenir") { const q = ["retard", "question", "date"].includes(x.choix ?? "") ? x.choix! : "question"; if (!a || (q === "question" && !texte)) { doutes.push("Pour quel chantier faut-il prévenir, et que faut-il dire ?"); continue; } gestes.push({ geste: "prevenir", affaire_id: a, quoi: q, metier_id: q === "retard" ? m : null, jours: q === "retard" && x.nombre ? Math.min(60, Math.max(1, Math.round(x.nombre))) : null, texte }); }
    else if (x.geste === "machine") { const e = x.machine ? r.machines.get(x.machine.trim()) : undefined; if (!e || !["marche", "surveiller", "arret"].includes(x.choix ?? "")) { doutes.push("Quelle machine, et dans quel état ?"); continue; } gestes.push({ geste: "machine", id: e.id, etat: x.choix, texte, retour_le: date }); }
    else if (x.geste === "reprise") { if (!piece || !m) { doutes.push("Quelle pièce est à refaire, et dans quel métier ?"); continue; } gestes.push({ geste: "reprise", piece_id: piece.id, metier_id: m, decision: x.choix === "refaire" ? "refaire" : "reparer", cause: "autre", heures: null, texte }); }
    else { if (!a || !texte) { doutes.push(x.geste === "ranger" ? "Rangé où, et quel chantier ?" : "Une note pour quel chantier ?"); continue; } gestes.push({ geste: x.geste, affaire_id: a, ...(x.geste === "ranger" ? { zone: texte.slice(0, 60) } : { texte: texte.slice(0, 500) }) }); }
  }
  return { gestes, doutes: [...new Set(doutes)].slice(0, 6) };
}
