/**
 * « Mon planning » : les mots et les comparaisons, sans navigateur ni base.
 * Tout vient de la base (planning_public_moi, planning_moi), qui lit les mêmes lignes que Planning logistique,
 * Planning atelier et Planning bureau d'études. Rien n'est recopié, rien ne se modifie ici.
 */
import { ajouterJours } from "@/lib/dispos";
import {
  heureTexte,
  jourCourt,
  jourLong,
  minutes,
  nomCode,
  type AffaireRef,
} from "@/lib/heures-equipe";
import { ETAPE_CLASSES, ETAPE_LABELS } from "@/lib/logistique/etapes";

export type Mission = {
  /** L'étape, ou le chantier et le métier à l'atelier : la même mission garde la même clé. */
  id: string;
  atelier?: boolean;
  type?: string;
  metier?: string;
  affaire: AffaireRef;
  debut?: string;
  fin?: string;
  horaires?: string;
  lieu?: string;
  acces?: string;
  tenue?: string;
  contact?: { nom?: string; tel?: string };
  consigne?: string;
  vehicule?: string;
  responsable?: string;
  chef?: boolean;
  /** Soi-même, ou quelqu'un du chantier qui n'est pas dans l'équipe de cette étape. */
  referent?: { moi?: boolean; nom?: string };
  avec: Collegue[];
};
export type Collegue = { nom: string; chef?: boolean; referent?: boolean };
export type JourPlanning = {
  jour: string;
  ferie?: boolean;
  absence?: { code: string; demi?: string };
  missions: Mission[];
};
export type MonPlanning = {
  prenom: string;
  intermittent: boolean;
  aujourdhui: string;
  du: string;
  au: string;
  lu_le: string;
  /** Adresse de l'atelier. */
  atelier?: string | null;
  jours: JourPlanning[];
  etudes: { affaire: AffaireRef; du: string; au: string }[];
  /** La base sait répondre (lot 2.33). Absent : aucun appel de plus, la page reste comme avant. */
  repond?: boolean;
};

/** « Montage », comme au planning ; à l'atelier, le métier. */
export const titreMission = (m: Pick<Mission, "atelier" | "type" | "metier">) =>
  m.atelier
    ? `Atelier${m.metier ? ` · ${m.metier}` : ""}`
    : m.type
      ? ((ETAPE_LABELS as Record<string, string>)[m.type] ?? m.type)
      : "Sur place";
/** La couleur du planning logistique. */
export const couleurMission = (m: Pick<Mission, "atelier" | "type">) =>
  (!m.atelier && m.type && (ETAPE_CLASSES as Record<string, string>)[m.type]) ||
  "bg-su-vide text-su-texte";
export const nomChantier = (a: AffaireRef) => `${a.numero} ${a.nom}`;

const finitLeLendemain = (m: Pick<Mission, "debut" | "fin">) =>
  !!m.debut && !!m.fin && minutes(m.fin) <= minutes(m.debut);
/** « 7 h 30 à 17 h » ; « à partir de 7 h » ; vide à l'atelier ; sinon « Horaire à confirmer ». */
export function horaireMission(m: Pick<Mission, "atelier" | "debut" | "fin">): string {
  if (m.debut && m.fin)
    return `${heureTexte(m.debut)} à ${heureTexte(m.fin)}${finitLeLendemain(m) ? " le lendemain" : ""}`;
  if (m.debut) return `À partir de ${heureTexte(m.debut)}`;
  if (m.fin) return `Jusqu'à ${heureTexte(m.fin)}`;
  return m.atelier ? "" : "Horaire à confirmer";
}
/** Une heure ne se coupe pas en fin de ligne : « 20 h 15 » reste d'un bloc. */
export const insecable = (texte: string) =>
  texte.replace(/\d h(?: \d{2})?\b/g, (h) => h.replace(/ /g, "\u00a0"));
export const lienCarte = (adresse: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(adresse)}`;

const NUMERO = /(?:\+33[\s.-]?(?:\(0\)[\s.-]?)?|0)[1-9](?:[\s.-]?\d{2}){4}/g;
/** Les numéros écrits dans un texte deviennent des liens d'appel. */
export function morceauxTelephone(texte: string): { texte: string; tel?: string }[] {
  const sortie: { texte: string; tel?: string }[] = [];
  let i = 0;
  for (const m of texte.matchAll(NUMERO)) {
    const debut = m.index ?? 0,
      fin = debut + m[0].length;
    // Une suite de chiffres plus longue (un SIRET, un code) n'est pas un numéro.
    if (/[\d+]/.test(texte[debut - 1] ?? "") || /\d/.test(texte[fin] ?? "")) continue;
    if (debut > i) sortie.push({ texte: texte.slice(i, debut) });
    sortie.push({ texte: m[0], tel: m[0].replace("(0)", "").replace(/[^\d+]/g, "") });
    i = fin;
  }
  if (i < texte.length) sortie.push({ texte: texte.slice(i) });
  return sortie;
}

/** « Théo Bricourt (chef d'équipe, référent du jour), Aya Lemoine ». */
export const phraseEquipe = (avec: readonly Collegue[]) =>
  avec
    .map((a) => {
      const role = [a.chef ? "chef d'équipe" : null, a.referent ? "référent du jour" : null].filter(
        Boolean,
      );
      return role.length ? `${a.nom} (${role.join(", ")})` : a.nom;
    })
    .join(", ");

/** Quelqu'un du chantier, ses étapes réunies : « Chargement, Montage ». */
export type Coequipier = Collegue & { etapes: string[]; moi?: boolean };
/** Ceux du même chantier ce jour-là, soi-même d'abord : la fenêtre « Mon équipe » dit la même chose que le planning. */
export function equipeDuChantier(p: MonPlanning, affaireId: string, jour: string): Coequipier[] {
  const tous = new Map<string, Coequipier>();
  const ajoute = (cle: string, c: Collegue, etape: string, moi?: boolean) => {
    const deja = tous.get(cle);
    tous.set(cle, {
      nom: c.nom,
      chef: c.chef || deja?.chef,
      referent: c.referent || deja?.referent,
      etapes: deja?.etapes.includes(etape) ? deja.etapes : [...(deja?.etapes ?? []), etape],
      moi,
    });
  };
  for (const m of p.jours.find((j) => j.jour === jour)?.missions ?? []) {
    if (m.affaire.id !== affaireId) continue;
    const etape = titreMission(m);
    ajoute("moi", { nom: p.prenom, chef: m.chef, referent: m.referent?.moi }, etape, true);
    for (const c of m.avec) ajoute(`nom:${c.nom}`, c, etape);
  }
  return [...tous.values()];
}

/** « Congé », « Absent », et le matin ou l'après-midi seulement s'il le faut. */
export const phraseAbsence = (a: NonNullable<JourPlanning["absence"]>) =>
  `${nomCode(a.code)}${a.demi === "AM" ? ", le matin" : a.demi === "PM" ? ", l'après-midi" : ""}`;

const weekend = (iso: string) => {
  const j = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return j === 0 || j === 6;
};
/** Planning bureau d'études : les plans à faire ce jour-là, du lundi au vendredi. */
export const plansDuJour = (p: MonPlanning, jour: string) =>
  weekend(jour) ? [] : p.etudes.filter((e) => e.du <= jour && jour <= e.au);
/** Sept jours ; un samedi ou un dimanche sans rien ne s'affiche pas. */
export const joursAMontrer = (p: MonPlanning, semaine: 0 | 1) =>
  p.jours
    .filter(
      (j) =>
        j.jour >= ajouterJours(p.du, 7 * semaine) && j.jour <= ajouterJours(p.du, 7 * semaine + 6),
    )
    .filter((j) => !weekend(j.jour) || j.jour === p.aujourdhui || j.missions.length > 0);

/** La prochaine journée prévue, après un jour donné. */
export const prochaineJournee = (p: MonPlanning, apres: string) =>
  p.jours.find((j) => j.jour > apres && j.missions.length > 0) ?? null;
export const quand = (jour: string, aujourdhui: string) =>
  jour === aujourdhui
    ? "Aujourd'hui"
    : jour === ajouterJours(aujourdhui, 1)
      ? "Demain"
      : jourLong(jour);

/** Ce que l'appareil retient de la dernière lecture : de quoi dire ce qui a changé, sans adresse de contact ni consigne. */
export type Vu = {
  au: string;
  missions: Record<string, { quoi: string; debut?: string; fin?: string; lieu?: string }>;
};
const cle = (jour: string, id: string) => `${jour}|${id}`;
export const aRetenirPlanning = (p: MonPlanning): Vu => ({
  au: p.au,
  missions: Object.fromEntries(
    p.jours.flatMap((j) =>
      j.missions.map((m) => [
        cle(j.jour, m.id),
        {
          quoi: `${titreMission(m)}, ${nomChantier(m.affaire)}`,
          debut: m.debut,
          fin: m.fin,
          lieu: m.lieu,
        },
      ]),
    ),
  ),
});
export type Changement = { genre: "nouveau" | "change" | "retire"; jour: string; texte: string };
/** De la dernière lecture à celle-ci, à partir d'aujourd'hui. Une semaine jamais vue ne compte pas comme un changement. */
export function changements(avant: Vu | null, p: MonPlanning): Changement[] {
  if (!avant) return [];
  const apres = aRetenirPlanning(p);
  const lire = (v: Vu) =>
    Object.entries(v.missions)
      .map(([k, m]) => ({ k, jour: k.slice(0, 10), id: k.slice(11), ...m }))
      .filter((m) => m.jour >= p.aujourdhui);
  const B = lire(apres);
  const retires = lire(avant).filter((a) => !apres.missions[a.k]);
  const sortie: Changement[] = [];
  for (const b of B) {
    const a = avant.missions[b.k];
    if (!a) continue;
    const mots: string[] = [];
    if (a.debut !== b.debut || a.fin !== b.fin)
      mots.push(`${minuscule(horaireMission(b))} (avant : ${minuscule(horaireMission(a))})`);
    if (a.lieu !== b.lieu) mots.push(b.lieu ? `nouveau lieu, ${b.lieu}` : "lieu retiré");
    if (mots.length)
      sortie.push({ genre: "change", jour: b.jour, texte: `${b.quoi} : ${mots.join(" ; ")}` });
  }
  for (const b of B) {
    if (avant.missions[b.k]) continue;
    // La même étape, un autre jour : déplacée, plutôt que retirée puis ajoutée.
    const i = retires.findIndex((a) => a.id === b.id);
    const de = i >= 0 ? retires.splice(i, 1)[0] : undefined;
    if (!de && b.jour > avant.au) continue;
    const h = b.debut ? `, ${minuscule(horaireMission(b))}` : "";
    sortie.push(
      de
        ? { genre: "change", jour: b.jour, texte: `${b.quoi}${h} (avant : ${jourCourt(de.jour)})` }
        : { genre: "nouveau", jour: b.jour, texte: `${b.quoi}${h}` },
    );
  }
  for (const a of retires) sortie.push({ genre: "retire", jour: a.jour, texte: a.quoi });
  return sortie.sort(
    (x, y) => x.jour.localeCompare(y.jour) || x.texte.localeCompare(y.texte, "fr"),
  );
}
const minuscule = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
export const LIBELLE_CHANGEMENT: Record<Changement["genre"], string> = {
  nouveau: "Nouveau",
  change: "Changé",
  retire: "Retiré",
};
