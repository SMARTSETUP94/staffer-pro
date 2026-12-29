/** L'atelier, côté calcul : ce qui presse, « comme hier », la charge par semaine, le point du matin. Aucun appel, aucun prix. */
import { ajouterJours, lundiDe } from "@/lib/dispos";
import { dateCourte, nomJour, pluriel } from "@/lib/heures-equipe";

/** La même convention que le planning atelier : une journée compte huit heures. */
export const HEURES_JOUR = 8;
/** Dans l'ordre réel de l'atelier : le numérique d'abord, la peinture après le bois et le métal. */
export const METIERS: { id: number; nom: string; vers: string; rang: number }[] = [
  { id: 4, nom: "Numérique", vers: "au numérique", rang: 1 }, { id: 1, nom: "Menuiserie", vers: "à la menuiserie", rang: 2 }, { id: 2, nom: "Métallerie", vers: "à la métallerie", rang: 2 },
  { id: 3, nom: "Peinture", vers: "à la peinture", rang: 3 }, { id: 5, nom: "Tapisserie", vers: "à la tapisserie", rang: 4 }, { id: 9, nom: "Impression UV", vers: "à l'impression UV", rang: 4 },
];
export const nomMetier = (id: number | null | undefined) => METIERS.find((m) => m.id === id)?.nom ?? "Sans métier";
export const versMetier = (id: number) => METIERS.find((m) => m.id === id)?.vers ?? "à l'atelier";
export const rangMetier = (id: number) => METIERS.find((m) => m.id === id)?.rang ?? 9;

export type Moi = { prenom: string | null; employe_id: string | null; metiers: number[]; admin: boolean; commander: boolean; staffer: boolean; renforts: boolean; regler: boolean; accueillir?: boolean };
export type MetierLu = { id: number; nom: string; chef: string | null };
export type EtatMetier = { metier_id: number; pieces: number | null; finies: number | null; pretes: number | null; arrivee: string | null; heures: number; reste: number; source: "pieces" | "devis"; debut: string | null; fin: string | null };
export type Point = { texte: string; etat: "bon" | "a_reprendre" | "sans_objet"; note?: string };
export type Controle = { resultat: "bon" | "a_reprendre"; le: string; par: string | null; note: string | null; points: Point[] };
export type Chantier = {
  id: string; numero: string; nom: string; depart: string | null; quoi: string | null; heure: string | null; ouvres: number | null; signe_le: string | null; chef_projet: string | null; charge_affaires: string | null; dessinateur: string | null;
  lance_le: string | null; zone: string | null; note: string | null; date_demandee_le: string | null; priorite: boolean; source: "pieces" | "devis" | "travail"; metiers: EtatMetier[]; bloquees: number; manques: number; equipe: number; controle: Controle | null; revue: Controle | null;
};
export type Travail = { affaire_id: string; metier_id: number | null; numero: string; nom?: string };
export type Personne = {
  id: string; origine: "employe" | "dispos"; prenom: string; nom: string; metier_id: number | null; permanent: boolean; apprenti: boolean; absent: boolean; dispo: string | null; accueilli: boolean;
  travail: Travail[]; terrain: { numero: string; nom: string; etape: string | null } | null; avant: (Travail & { jour: string })[];
};
export type Motif = "plan_manquant_illisible" | "cote_a_verifier" | "matiere_manquante" | "piece_a_refaire";
export type Bloquee = { id: string; affaire_id: string; numero: string; chantier: string; piece_id: string; piece: string; code: string | null; motif: Motif; note: string | null; le: string; par: string | null; mien: boolean; reponse: string | null; traite_le: string | null; traite_par: string | null; metiers: number[] };
export type Matiere = {
  id: string; affaire: { id: string; numero: string; nom: string } | null; piece: string | null; metier_id: number | null; texte: string; quantite: string | null; pour_le: string | null; bloque: boolean; statut: "demande" | "commande" | "recu" | "annule";
  fournisseur: string | null; promis_le: string | null; recu_le: string | null; etat: "complet" | "partiel" | "abime" | null; place: string | null; reponse: string | null; le: string; par: string | null; mien: boolean; commande_par: string | null;
};
export type Arrivage = { id: string; affaire_id: string; numero: string; nom: string; le: string; heure: string | null; contenu: string | null };
export type Machine = {
  id: string; nom: string; metier_id: number | null; emplacement: string | null; contact: string | null; etat: "marche" | "surveiller" | "arret"; etat_note: string | null; etat_le: string | null; etat_par: string | null; retour_le: string | null;
  entretien_jours: number | null; entretien_quoi: string | null; entretien_le: string | null; prochain: string | null; sur_autorisation: boolean; suivi?: { genre: "panne" | "surveiller" | "repare" | "entretien"; note: string | null; le: string; par: string | null }[];
};
export type Renfort = { id: string; metier_id: number; nombre: number; du: string; au: string; affaire: { id: string; numero: string; nom: string } | null; note: string | null; statut: "demande" | "trouve"; reponse: string | null; par: string | null; mien: boolean; le: string };
export type Journee = {
  jour: string; aujourdhui: string; moi: Moi; metiers: MetierLu[]; chantiers: Chantier[]; equipe: Personne[]; bloquees: Bloquee[]; matieres: Matiere[]; arrivages: Arrivage[]; machines: Machine[]; renforts: Renfort[]; heures_a_valider: number | null;
};
export type JourPersonne = { absent?: boolean; dispo?: string; travail?: Travail[]; terrain?: string };
export type Semaine = {
  lundi: string; aujourdhui: string; moi: Moi; metiers: MetierLu[]; chantiers: Chantier[]; feries: string[]; equipe: (Omit<Personne, "absent" | "dispo" | "travail" | "terrain" | "avant" | "accueilli"> & { jours: Record<string, JourPersonne> })[];
  poses: { metier_id: number | null; lundi: string; jours: number }[]; permanents: Record<string, number>; renforts: Renfort[];
};
export type Piece = {
  id: string; code: string | null; nom: string; quantite: number; groupe: string | null; emplacement: string | null; dimensions: string | null; finition: string | null; note: string | null;
  metiers: { metier_id: number; fini: boolean; le: string | null; par: string | null; prete: boolean; rang: number }[]; documents: Doc[]; bloquee: { id: string; motif: Motif; note: string | null; le: string; par: string | null; mien: boolean } | null; manques: number; reprises: number;
};
export type Doc = { nom: string; usage: "plan" | "photo" | "document" | "3d"; chemin: string; mime: string };
export type PiecesLues = { affaire_id: string; finir: number[]; pieces: Piece[]; documents: Doc[] };
export type Geste = { geste: string } & Record<string, unknown>;
export type Retour = { phrases: string[]; alertes: string[]; ids: string[]; essai?: boolean };

export const MOTIFS: { cle: Motif; nom: string }[] = [{ cle: "plan_manquant_illisible", nom: "Plan manquant ou illisible" }, { cle: "cote_a_verifier", nom: "Cote à vérifier" }, { cle: "matiere_manquante", nom: "Matière manquante" }, { cle: "piece_a_refaire", nom: "Pièce à refaire" }];
export const nomMotif = (m: Motif) => MOTIFS.find((x) => x.cle === m)?.nom ?? "Bloquée";
export const CAUSES = [["casse", "Casse"], ["plan", "Erreur de plan"], ["debit", "Erreur de débit"], ["matiere", "Défaut de matière"], ["finition", "Finition à reprendre"], ["transport", "Abîmé au transport"], ["client", "Changement du client"], ["autre", "Autre"]] as const;
export const ETATS_MACHINE = { marche: "En marche", surveiller: "À surveiller", arret: "À l'arrêt" } as const;

/** « 7018 Kiosque » : les noms de chantier commencent souvent déjà par le numéro. */
export const titreChantier = (c: { numero: string; nom: string }) => `${c.numero} ${(c.nom.startsWith(c.numero) ? c.nom.slice(c.numero.length) : c.nom).replace(/_/g, " ").trim()}`.trim();
const ouvre = (iso: string, feries: readonly string[] = []) => { const j = new Date(`${iso}T12:00:00Z`).getUTCDay(); return j !== 0 && j !== 6 && !feries.includes(iso); };
export const joursOuvres = (du: string, au: string, feries: readonly string[] = []) => { const r: string[] = []; for (let d = du; d <= au && r.length < 400; d = ajouterJours(d, 1)) if (ouvre(d, feries)) r.push(d); return r; };
export const quand = (iso: string, auj: string) => (iso === auj ? "aujourd'hui" : iso === ajouterJours(auj, 1) ? "demain" : `${nomJour(iso)} ${dateCourte(iso)}`);
export function departTexte(c: Pick<Chantier, "depart" | "ouvres" | "heure">, auj: string): string {
  if (!c.depart || c.ouvres === null) return "sans date";
  if (c.ouvres < 0) return `devait partir le ${dateCourte(c.depart)}`;
  return `part ${quand(c.depart, auj)}${c.heure && c.ouvres <= 2 ? ` à ${heureLue(c.heure)}` : ""}`;
}
export const heureLue = (h: string) => h.replace(/^0/, "").replace(":00", "\u00a0h").replace(":", "\u00a0h\u00a0");
const les = (noms: string[]) => (noms.length > 1 ? `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}` : (noms[0] ?? ""));
export const listeNoms = les;
const nbPieces = (n: number) => pluriel(n, "pièce");
/** Les métiers regardés : les miens, ou tous. */
export const metiersVus = (moi: Moi, choix: number | "tous" | null) => (choix === "tous" ? METIERS.map((m) => m.id) : typeof choix === "number" ? [choix] : moi.metiers.length ? moi.metiers : METIERS.map((m) => m.id));
/** Les espaces devant : ; ? ! et dans « » ne passent jamais seules à la ligne. */
export const insec = (s: string) => s.replace(/ ([:;?!»])/g, "\u00a0$1").replace(/« /g, "«\u00a0");
/** Un point à la fin, sauf si la personne a déjà mis le sien. */
export const point = (s: string) => (/[.!?…]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);
export const resteDe = (c: Chantier, metiers: readonly number[]) => c.metiers.filter((m) => metiers.includes(m.metier_id)).reduce((s, m) => s + (m.pieces ?? 0) - (m.finies ?? 0), 0);
export const heuresRestantes = (c: Chantier, metiers: readonly number[]) => c.metiers.filter((m) => metiers.includes(m.metier_id)).reduce((s, m) => s + m.reste, 0);
export const toutFini = (c: Chantier) => c.source === "pieces" && c.metiers.length > 0 && c.metiers.every((m) => m.finies === m.pieces);
/** Vert : tranquille ; orange : cinq jours ouvrés ou moins ; rouge : deux jours ou moins et il reste du travail, ou date passée. */
export function urgence(c: Chantier, metiers: readonly number[] = METIERS.map((m) => m.id)): "passe" | "rouge" | "orange" | "calme" | "sans_date" {
  if (c.ouvres === null) return "sans_date";
  if (c.ouvres < 0) return "passe";
  const reste = resteDe(c, metiers) > 0 || (c.source !== "pieces" && heuresRestantes(c, metiers) > 0);
  return reste && c.ouvres <= 2 ? "rouge" : reste && c.ouvres <= 5 ? "orange" : "calme";
}
/** L'ordre de l'atelier : ce qui passe devant, ce qui part d'abord, puis sans date, puis ce qui devait déjà être parti. */
export const parUrgence = (a: Chantier, b: Chantier) => { const n = (c: Chantier) => (c.priorite && (c.ouvres ?? 0) >= 0 ? -1 : c.ouvres === null ? 5000 : c.ouvres < 0 ? 9000 + c.ouvres : c.ouvres); return n(a) - n(b) || a.numero.localeCompare(b.numero); };

export type Arrive = { chantier: Chantier; metier_id: number; pretes: number; reste: number; arrivee: string | null };
/** Ce qui est prêt à être travaillé dans mes métiers : les métiers d'avant ont fini. */
export const arriveChezMoi = (chantiers: Chantier[], metiers: readonly number[]): Arrive[] =>
  [...chantiers].sort(parUrgence).filter((c) => c.ouvres === null || c.ouvres >= 0).flatMap((c) => c.metiers.filter((m) => metiers.includes(m.metier_id) && (m.pretes ?? 0) > 0).map((m) => ({ chantier: c, metier_id: m.metier_id, pretes: m.pretes!, reste: (m.pieces ?? 0) - (m.finies ?? 0), arrivee: m.arrivee })));

export type Faire =
  | { type: "repondre"; signalement: Bloquee } | { type: "voir"; chantier: string; metier?: number } | { type: "commander" | "recevoir"; ligne: Matiere } | { type: "machine" | "entretien"; machine: Machine }
  | { type: "controler" | "clore" | "date" | "lancer"; chantier: string } | { type: "remplacer"; personne: Personne } | { type: "equipe" | "heures" | "semaine" | "vu" };
export type ARegler = { cle: string; ton: "rouge" | "orange" | "info"; phrase: string; detail?: string; faire: Faire };
/** Ce qui attend une décision, du plus pressé au moins pressé, pour les métiers regardés. */
export function aRegler(j: Journee, metiers: readonly number[]): ARegler[] {
  const r: (ARegler & { p: number })[] = [], auj = j.aujourdhui, mien = (ids: readonly number[]) => ids.some((m) => metiers.includes(m)), chef = j.moi.metiers.length > 0 || j.moi.staffer;
  const pose = (p: number, x: ARegler) => r.push({ ...x, p });
  for (const b of j.bloquees) {
    if (b.traite_le) { if (b.mien) pose(80, { cle: `vu-${b.id}`, ton: "info", phrase: `${b.numero}, « ${b.piece} » débloquée${b.traite_par ? ` par ${b.traite_par.split(" ")[0]}` : ""}`, detail: b.reponse ?? undefined, faire: { type: "voir", chantier: b.affaire_id } }); }
    else if (mien(b.metiers) || b.mien || !j.moi.metiers.length) pose(10, { cle: `bl-${b.id}`, ton: "rouge", phrase: `${b.numero}, « ${b.piece} » bloquée : ${nomMotif(b.motif).toLowerCase()}`, detail: [b.note && point(b.note), b.par && `Signalé par ${b.par.split(" ")[0]} le ${dateCourte(b.le)}`].filter(Boolean).join(" "), faire: { type: "repondre", signalement: b } });
  }
  for (const m of j.matieres) {
    if (m.metier_id && !metiers.includes(m.metier_id) && !m.mien && !j.moi.commander) continue;
    const ou = m.affaire ? ` (${m.affaire.numero})` : "", retard = m.promis_le && m.promis_le < auj;
    if (m.statut === "demande") pose(m.bloque ? 12 : 40, { cle: `ma-${m.id}`, ton: m.bloque ? "rouge" : "orange", phrase: `${m.etat === "abime" ? "À recommander" : "Il manque"} : ${m.texte}${ou}`, detail: [m.quantite, m.pour_le && `pour ${quand(m.pour_le, auj)}`, m.bloque && "ça bloque le travail", "pas encore commandé"].filter(Boolean).join(", "), faire: { type: j.moi.commander ? "commander" : "recevoir", ligne: m } });
    else if (m.bloque || retard) pose(retard ? 14 : 42, { cle: `ma-${m.id}`, ton: retard ? "rouge" : "orange", phrase: `${m.texte}${ou} : ${m.promis_le ? (retard ? `devait arriver le ${dateCourte(m.promis_le)}` : `arrive ${quand(m.promis_le, auj)}`) : "commandé, sans date"}`, detail: [m.quantite, m.fournisseur, m.etat === "partiel" && "reçu en partie"].filter(Boolean).join(", ") || undefined, faire: { type: "recevoir", ligne: m } });
  }
  for (const m of j.machines) {
    if (m.etat === "arret") pose(m.metier_id === null || metiers.includes(m.metier_id) ? 11 : 45, { cle: `mc-${m.id}`, ton: m.metier_id === null || metiers.includes(m.metier_id) ? "rouge" : "orange", phrase: `${m.nom} à l'arrêt`, detail: [m.etat_note, m.retour_le ? `retour prévu ${quand(m.retour_le, auj)}` : "pas de date de retour"].filter(Boolean).join(", "), faire: { type: "machine", machine: m } });
    else if (m.prochain && m.prochain <= auj && (m.metier_id === null || metiers.includes(m.metier_id))) pose(60, { cle: `en-${m.id}`, ton: "orange", phrase: `${m.nom} : entretien à faire`, detail: [m.entretien_quoi, m.prochain < auj && `depuis le ${dateCourte(m.prochain)}`].filter(Boolean).join(", ") || undefined, faire: { type: "entretien", machine: m } });
  }
  for (const c of [...j.chantiers].sort(parUrgence)) {
    const t = titreChantier(c), reste = c.metiers.filter((m) => metiers.includes(m.metier_id) && (m.pieces ?? 0) > (m.finies ?? 0)), n = resteDe(c, metiers);
    if (c.ouvres !== null && c.ouvres < 0) { if (chef) pose(70, { cle: `pa-${c.id}`, ton: "info", phrase: `${t} devait partir le ${dateCourte(c.depart!)}`, detail: "Est-il parti ? Sinon, demandez la nouvelle date", faire: { type: "clore", chantier: c.id } }); continue; }
    if (c.ouvres !== null && c.ouvres <= 2 && reste.length) pose(c.ouvres, { cle: `de-${c.id}`, ton: "rouge", phrase: `${t} ${departTexte(c, auj)} : reste ${nbPieces(n)}`, detail: reste.map((m) => `${(m.pieces ?? 0) - (m.finies ?? 0)} ${versMetier(m.metier_id)}`).join(", "), faire: { type: "voir", chantier: c.id, metier: reste[0]!.metier_id } });
    else if (c.ouvres !== null && c.ouvres <= 2 && c.controle?.resultat !== "bon" && (toutFini(c) || !reste.length) && chef) pose(5 + c.ouvres, { cle: `co-${c.id}`, ton: c.controle ? "rouge" : "orange", phrase: `${t} ${departTexte(c, auj)} : ${c.controle ? "il reste à reprendre" : "contrôle avant départ à faire"}`, detail: c.controle?.points.filter((p) => p.etat === "a_reprendre").map((p) => p.texte.toLowerCase()).join(", ") || undefined, faire: { type: "controler", chantier: c.id } });
    const concerne = c.metiers.some((m) => metiers.includes(m.metier_id) && m.reste > 0);
    if (c.ouvres === null && concerne && chef && (!c.date_demandee_le || c.date_demandee_le <= ajouterJours(auj, -7))) pose(50, { cle: `da-${c.id}`, ton: "orange", phrase: `${t} : pas de date de montage`, detail: c.date_demandee_le ? `déjà demandée le ${dateCourte(c.date_demandee_le)}` : undefined, faire: { type: "date", chantier: c.id } });
    if (c.ouvres !== null && c.ouvres > 2 && c.ouvres <= 15 && !c.lance_le && c.source !== "travail" && concerne && chef && !c.metiers.some((m) => (m.finies ?? 0) > 0)) pose(55 + c.ouvres / 100, { cle: `la-${c.id}`, ton: "orange", phrase: `${t} ${departTexte(c, auj)}, dans ${pluriel(c.ouvres, "jour")} : pas encore lancé`, faire: { type: "lancer", chantier: c.id } });
  }
  if (j.jour === auj && j.moi.staffer) {
    const eq = j.equipe.filter((p) => p.metier_id !== null && metiers.includes(p.metier_id));
    const abs = eq.filter((p) => p.absent && p.travail.length), libres = eq.filter((p) => !p.absent && !p.travail.length && !p.terrain && p.permanent);
    for (const p of abs) pose(20, { cle: `ab-${p.id}`, ton: "orange", phrase: `Absent aujourd'hui : ${p.prenom}, prévu sur ${les(p.travail.map((t) => t.numero))}`, faire: { type: "remplacer", personne: p } });
    if (libres.length) pose(30, { cle: "libres", ton: "orange", phrase: `Rien de prévu aujourd'hui pour ${libres.length > 4 ? `${libres.length} personnes` : les(libres.map((p) => p.prenom))}`, detail: libres.length > 4 ? `${libres.slice(0, 4).map((p) => p.prenom).join(", ")} et ${libres.length > 5 ? `${libres.length - 4} autres` : libres[4]!.prenom}` : undefined, faire: { type: "equipe" } });
  }
  if (j.heures_a_valider) pose(65, { cle: "heures", ton: "info", phrase: `${pluriel(j.heures_a_valider, "journée")} de travail à valider`, faire: { type: "heures" } });
  return r.sort((a, b) => a.p - b.p).map(({ p: _p, ...x }) => x);
}

/** Reprendre le travail de la veille pour ceux qui n'ont encore rien : une ligne par chantier et métier. */
export function commeHier(j: Journee, metiers: readonly number[]): Geste[] {
  const ouverts = new Set(j.chantiers.filter((c) => c.ouvres === null || c.ouvres >= 0).map((c) => c.id)), g = new Map<string, { affaire_id: string; metier_id: number; personnes: { id: string; origine: string }[] }>();
  for (const p of j.equipe) {
    if (p.absent || p.travail.length || p.terrain) continue;
    for (const a of p.avant) {
      const m = a.metier_id ?? p.metier_id; if (!m || !metiers.includes(m) || !ouverts.has(a.affaire_id)) continue;
      const k = `${a.affaire_id}:${m}`, x = g.get(k) ?? { affaire_id: a.affaire_id, metier_id: m, personnes: [] }; x.personnes.push({ id: p.id, origine: p.origine }); g.set(k, x);
    }
  }
  return [...g.values()].map((x) => ({ geste: "travail", ...x, jours: [j.jour] }));
}

export type Charge = { metier_id: number; lundi: string; besoin: number; equipe: number; chantiers: { id: string; numero: string; jours: number }[] };
/** La charge en jours de travail, semaine par semaine. Sans période posée au planning, les heures sont étalées à la louche jusqu'au départ : le numérique au début, la peinture à la fin. */
export function chargeParSemaine(s: Semaine, metiers: readonly number[], nb = 6): { semaines: string[]; charges: Charge[]; sansDate: { metier_id: number; jours: number; numeros: string[] }[] } {
  const semaines = Array.from({ length: nb }, (_, i) => ajouterJours(s.lundi, 7 * i)), debut = s.aujourdhui > s.lundi ? s.aujourdhui : s.lundi, sans = new Map<number, { jours: number; numeros: string[] }>(), par = new Map<string, Map<string, number>>();
  const part: Record<number, [number, number]> = { 1: [0, 0.6], 2: [0, 0.85], 3: [0.4, 1], 4: [0.6, 1] };
  for (const c of s.chantiers) for (const m of c.metiers) {
    if (!metiers.includes(m.metier_id) || m.reste <= 0 || (c.ouvres !== null && c.ouvres < 0)) continue;
    const jours = m.reste / HEURES_JOUR;
    if (!c.depart && !m.fin) { const x = sans.get(m.metier_id) ?? { jours: 0, numeros: [] }; x.jours += jours; x.numeros.push(c.numero); sans.set(m.metier_id, x); continue; }
    let dates = m.debut && m.fin && m.fin >= debut ? joursOuvres(m.debut > debut ? m.debut : debut, m.fin, s.feries) : joursOuvres(debut, ajouterJours(c.depart ?? m.fin!, -1), s.feries);
    if (!(m.debut && m.fin) && dates.length > 2) { const [a, b] = part[rangMetier(m.metier_id)] ?? [0, 1]; dates = dates.slice(Math.floor(a * dates.length), Math.max(Math.floor(a * dates.length) + 1, Math.ceil(b * dates.length))); }
    if (!dates.length) dates = [debut];
    for (const d of dates) { const k = `${m.metier_id}:${lundiDe(d)}`, x = par.get(k) ?? new Map<string, number>(); x.set(c.id, (x.get(c.id) ?? 0) + jours / dates.length); par.set(k, x); }
  }
  const num = new Map(s.chantiers.map((c) => [c.id, c.numero]));
  const charges = [...metiers].sort((a, b) => rangMetier(a) - rangMetier(b)).flatMap((id) => semaines.map((l): Charge => {
    const ouvr = joursOuvres(l < debut ? debut : l, ajouterJours(l, 4), s.feries).length, x = par.get(`${id}:${l}`), poses = s.poses.find((p) => p.metier_id === id && p.lundi === l)?.jours ?? 0, fin = ajouterJours(l, 4), d0 = l < debut ? debut : l;
    // un renfort trouvé compte dès maintenant ; une fois placé au planning, il n'est pas compté deux fois
    const trouves = s.renforts.filter((r) => r.statut === "trouve" && r.metier_id === id && r.du <= fin && r.au >= d0).reduce((n, r) => n + r.nombre * joursOuvres(r.du > d0 ? r.du : d0, r.au < fin ? r.au : fin, s.feries).length, 0);
    return { metier_id: id, lundi: l, besoin: Math.round([...(x?.values() ?? [])].reduce((a, b) => a + b, 0) * 10) / 10, equipe: Math.max((s.permanents[id] ?? 0) * ouvr + trouves, poses), chantiers: [...(x ?? [])].map(([i, n]) => ({ id: i, numero: num.get(i) ?? "?", jours: Math.round(n * 10) / 10 })).filter((y) => y.jours > 0).sort((a, b) => b.jours - a.jours) };
  }));
  return { semaines, charges, sansDate: [...sans].map(([metier_id, x]) => ({ metier_id, jours: Math.round(x.jours), numeros: x.numeros.sort() })).sort((a, b) => rangMetier(a.metier_id) - rangMetier(b.metier_id)) };
}
/** Combien de personnes manquent pour finir la semaine ; zéro si l'équipe suffit. */
export const manqueSemaine = (c: Charge, ouvres = 5) => { const m = c.besoin - c.equipe; return m > 0.5 ? Math.max(1, Math.ceil(m / Math.max(1, ouvres))) : 0; };

/** Le point du matin, prêt à lire ou à envoyer. Aucun motif d'absence, aucune heure de devis. */
export function pointDuMatin(j: Journee, metiers: readonly number[]): string {
  const L: string[] = [`${nomJour(j.jour).replace(/^./, (c) => c.toUpperCase())} ${dateCourte(j.jour)}, atelier`], ch = new Map(j.chantiers.map((c) => [c.id, c]));
  for (const m of METIERS.filter((x) => metiers.includes(x.id))) {
    const par = new Map<string, string[]>();
    for (const p of j.equipe) if (!p.absent) for (const t of p.travail) if ((t.metier_id ?? p.metier_id) === m.id) par.set(t.affaire_id, [...(par.get(t.affaire_id) ?? []), p.prenom]);
    if (par.size) L.push(`${m.nom} : ${[...par].sort(([a], [b]) => parUrgence(ch.get(a) ?? ({ ouvres: 9999, numero: "" } as Chantier), ch.get(b) ?? ({ ouvres: 9999, numero: "" } as Chantier))).map(([id, noms]) => `${les(noms)} sur ${ch.has(id) ? titreChantier(ch.get(id)!) : "un autre chantier"}`).join(" ; ")}`);
  }
  const presse = [...j.chantiers].sort(parUrgence).filter((c) => (c.priorite && resteDe(c, metiers) > 0) || ["rouge", "orange"].includes(urgence(c, metiers))).slice(0, 4);
  if (presse.length) L.push(`Ce qui presse : ${presse.map((c) => `${titreChantier(c)} ${departTexte(c, j.jour)}${resteDe(c, metiers) ? `, reste ${nbPieces(resteDe(c, metiers))}` : ""}`).join(" ; ")}`);
  const arr = [...j.matieres.filter((m) => m.promis_le && m.promis_le <= ajouterJours(j.jour, 1) && m.promis_le >= j.jour).map((m) => `${m.texte}${m.affaire ? ` (${m.affaire.numero})` : ""} ${quand(m.promis_le!, j.jour)}`), ...j.arrivages.filter((a) => a.le <= ajouterJours(j.jour, 1)).map((a) => `${a.contenu ?? "livraison"} (${a.numero}) ${quand(a.le, j.jour)}${a.heure ? ` à ${heureLue(a.heure)}` : ""}`)];
  if (arr.length) L.push(`On attend : ${arr.join(" ; ")}`);
  const sav = [...j.machines.filter((m) => m.etat === "arret").map((m) => `${m.nom} à l'arrêt${m.retour_le ? `, retour ${quand(m.retour_le, j.jour)}` : ""}`), ...j.bloquees.filter((b) => !b.traite_le && b.metiers.some((m) => metiers.includes(m))).map((b) => `${b.numero}, « ${b.piece} » bloquée`)];
  if (sav.length) L.push(`À savoir : ${sav.join(" ; ")}`);
  const abs = j.equipe.filter((p) => p.absent && p.metier_id !== null && metiers.includes(p.metier_id)); if (abs.length) L.push(`Absents : ${les(abs.map((p) => p.prenom))}`);
  return L.join("\n");
}

export type MetierBilan = { metier_id: number; devis: number; faites: number | null; avis: "juste" | "court" | "long" | null; note: string | null; par: string | null };
export type Bilan = { aujourdhui: string; moi: Moi; metiers: MetierLu[]; chantiers: { id: string; numero: string; nom: string; le: string | null; metiers: MetierBilan[] }[]; reprises: { id: string; numero: string; chantier: string; piece: string | null; metier_id: number; decision: "refaire" | "reparer"; cause: string; heures: number | null; note: string | null; le: string }[] };
/** Ce que disent les heures, à dix pour cent près. Rien à dire tant que peu d'heures sont validées. */
export const verdict = (m: MetierBilan): "juste" | "court" | "long" | null => (!m.faites || m.faites < m.devis * 0.3 ? null : m.faites > m.devis * 1.1 ? "court" : m.faites < m.devis * 0.9 ? "long" : "juste");
export const AVIS = { juste: "Juste", court: "Trop court", long: "Trop long" } as const;

/** Une case de contrôle non répondue empêche d'enregistrer : on ne coche pas tout d'un coup. */
export const pointsManquants = (points: { etat?: Point["etat"] }[]) => points.filter((p) => !p.etat).length;
