/**
 * « Mon planning répond » (lot 2.33) : les formes et les mots, sans navigateur ni base.
 * Les règles sont dans la base (docs/propositions/planning-repond-a-approuver.sql) ; ici, seulement l'affichage.
 */
import { heureTexte, jourCourt } from "@/lib/heures-equipe";
import { titreMission } from "@/lib/mon-planning";

/** Une ligne telle que la personne l'a vue : jour, chantier, étape, horaires, lieu. */
export type LigneVue = {
  jour: string;
  cle: string;
  affaire_id: string;
  etape_id?: string | null;
  atelier?: boolean;
  metier_id?: number | null;
  type?: string | null;
  debut?: string | null;
  fin?: string | null;
  horaires?: string | null;
  lieu?: string | null;
};
export type Bouge = {
  genre: "nouveau" | "change" | "retire";
  avant: LigneVue | null;
  apres: LigneVue | null;
  numero: string;
  nom: string;
  metier?: string | null;
  /** Posé par la base sur « apres » : « J'ai vu » le renvoie tel quel. */
  sceau?: string | null;
};
export type EtatReponse = "oui" | "non" | "souci" | "a_redemander";
export type SurEtape = { etat?: EtatReponse; mot?: string; commence?: boolean };
export type Demande = {
  id: string;
  du: string;
  au: string;
  demi?: "AM" | "PM";
  type: "conges" | "rtt";
  mot?: string;
  statut: "demandee" | "acceptee" | "refusee" | "retiree";
  reponse_mot?: string;
};
export type PageRepond = {
  acces: "ouvert";
  /** « reponse » : intermittent ou prestataire ; « souci » : salarié en CDI ou CDD. */
  mode: "reponse" | "souci";
  changements: Bouge[];
  etapes: Record<string, SurEtape>;
  conge: boolean;
  aujourdhui: string;
  demandes: Demande[];
};
export type NouvelleDemande = {
  du: string;
  au: string;
  demi: "AM" | "PM" | null;
  type: "conges" | "rtt";
  mot: string;
  cle: string;
};

const heure = (h: string | null | undefined) => (h ? heureTexte(h) : "horaire à confirmer");
const minuscule = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const titre = (l: LigneVue, metier?: string | null) =>
  minuscule(
    titreMission({
      ...(l.atelier ? { atelier: true } : {}),
      ...(l.type ? { type: l.type } : {}),
      ...(metier ? { metier } : {}),
    }),
  );

/** « montage 6101, jeudi 7, 8 h » ; « 8 h → 10 h 30 » ; « Retiré : … ». */
export function phraseBouge(b: Bouge): { genre: string; texte: string } {
  const l = (b.apres ?? b.avant)!;
  const quoi = `${titre(l, b.metier)} ${b.numero}`;
  if (b.genre === "retire") return { genre: "Retiré", texte: `${quoi}, ${jourCourt(l.jour)}` };
  if (b.genre === "nouveau")
    return {
      genre: "Nouveau",
      texte: [quoi, jourCourt(l.jour), l.debut ? heureTexte(l.debut) : ""].filter(Boolean).join(", "),
    };
  const a = b.avant!,
    c = b.apres!;
  const mots: string[] = [];
  if (a.jour !== c.jour) mots.push(`${jourCourt(a.jour)} → ${jourCourt(c.jour)}`);
  if (a.type !== c.type) mots.push(`${titre(a, b.metier)} → ${titre(c, b.metier)}`);
  if (a.debut !== c.debut) mots.push(`${heure(a.debut)} → ${heure(c.debut)}`);
  if (a.fin !== c.fin) mots.push(`fin ${heure(a.fin)} → ${heure(c.fin)}`);
  if (a.horaires !== c.horaires) mots.push(c.horaires ? `horaires : ${c.horaires}` : "précision d'horaires retirée");
  if (a.lieu !== c.lieu) mots.push(c.lieu ? `nouveau lieu, ${c.lieu}` : "lieu retiré");
  if (a.affaire_id !== c.affaire_id) mots.push("autre chantier");
  return { genre: "Changé", texte: `${quoi}, ${jourCourt(c.jour)} : ${mots.join(" ; ")}` };
}

/** Deux lectures du même changement : de quoi taire ce qui attend déjà d'être envoyé. */
export const signatureBouge = (b: Pick<Bouge, "avant" | "apres">) => JSON.stringify([b.avant, b.apres]);

export const PHRASE_REPONSE: Record<EtatReponse, string> = {
  oui: "Tu as dit : je viens.",
  non: "Tu as dit : je ne peux pas.",
  souci: "Souci signalé.",
  a_redemander: "L'étape a changé depuis ta réponse : viens-tu toujours ?",
};
export const STATUT_DEMANDE: Record<Demande["statut"], string> = {
  demandee: "Demandé",
  acceptee: "Accepté",
  refusee: "Refusé",
  retiree: "Retiré par toi",
};
const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
/** « Congé du 01/03/2027 au 05/03/2027 » ; « RTT le 04/05/2027, le matin ». */
export function phraseDemande(d: Pick<Demande, "du" | "au" | "demi" | "type">) {
  const nom = d.type === "rtt" ? "RTT" : "Congé";
  const quand = d.du === d.au ? `le ${dm(d.du)}` : `du ${dm(d.du)} au ${dm(d.au)}`;
  return `${nom} ${quand}${d.demi === "AM" ? ", le matin" : d.demi === "PM" ? ", l'après-midi" : ""}`;
}

/** Au bureau : « Mila », ou « Mila D. » quand deux personnes de l'étape ont le même prénom. */
export function prenoms(gens: { prenom: string; nom: string }[], tous: { prenom: string; nom: string }[]): string[] {
  return gens.map((g) =>
    tous.some((t) => t.prenom === g.prenom && t.nom !== g.nom) ? `${g.prenom} ${g.nom.charAt(0)}.` : g.prenom,
  );
}
export type Personne = { prenom: string; nom: string; mot?: string | null };
export type RetourEtape = {
  pas_vu: Personne[];
  oui: Personne[];
  non: Personne[];
  attente: Personne[];
  redemander: Personne[];
  souci: Personne[];
};
/** Les lignes d'une étape au bureau : « Pas encore vu : Mila, Théo », « A dit non : Yann ». */
export function lignesRetour(r: RetourEtape): { cle: keyof RetourEtape; libelle: string; noms: string[] }[] {
  const tous = [...r.pas_vu, ...r.oui, ...r.non, ...r.attente, ...r.redemander, ...r.souci];
  const LIBELLES: [keyof RetourEtape, string][] = [
    ["pas_vu", "Pas encore vu"],
    ["non", "A dit non"],
    ["souci", "Souci"],
    ["redemander", "À redemander"],
    ["attente", "Pas de réponse"],
    ["oui", "A dit oui"],
  ];
  return LIBELLES.filter(([k]) => r[k].length).map(([k, libelle]) => ({ cle: k, libelle, noms: prenoms(r[k], tous) }));
}
