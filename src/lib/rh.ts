/**
 * RH : types des réponses de la base et calculs purs (contrats d'intermittents, paie, demandes).
 * Les droits et les règles sont en base (fonctions rh_*). Le taux n'est jamais demandé ni montré hors de la page RH.
 */
import { calculerIntermittent, estFerieDouble, type LigneHeures } from "@/lib/regles-heures";
import type { MoisHeures } from "@/lib/heures-mois";

export type Chantier = { id: string; numero: string; nom: string };
export type StatutContrat = "brouillon" | "pret" | "envoye" | "a_contresigner" | "signe" | "refuse" | "reprise" | "remplace" | "annule";
export type EtatJour = StatutContrat | "aucun";
export type PersonneRh = {
  employe_id: string; nom: string; prenom: string; poste: string | null; cadre: boolean; taux: number | null; forfait: boolean; matricule: string | null;
  telephone: string | null; email: string | null; manques: string[]; statut: "intermittent" | "a_preciser" | "autre";
};
export type ContratRh = {
  id: string; numero: string; genre: "contrat" | "avenant"; statut: StatutContrat; personne: PersonneRh; du: string; au: string; poste: string | null; cadre: boolean; classification: string | null;
  taux: number | null; forfait: boolean; numero_objet: string | null; lieu: string | null; chantier_texte: string | null; source: "planning" | "main" | "demande" | "reprise"; mode: "lien" | "adobe" | "papier" | null; chantiers: Chantier[];
  fige_le: string | null; emission: string | null; envoye_le: string | null; ouvert_le: string | null; relances: number; relance_le: string | null; signe_salarie_le: string | null; signe_employeur_le: string | null;
  refus_le: string | null; refus_mot: string | null; fichier: string | null; dpae_le: string | null; dpae_ref: string | null; annule_le: string | null; annule_motif: string | null; note: string | null; avenant_de: string | null; cree_le: string;
};
export type ContratDetail = ContratRh & {
  texte: string | null; manques: string[]; empreinte: string | null; signature_salarie: string | null; signature_employeur: string | null; signe_salarie_ip: string | null; signe_salarie_appareil: string | null; signe_employeur_nom: string | null; mention_employeur: string | null; naissance: string | null;
  journal: { le: string; par: string | null; action: string; detail: Record<string, unknown> }[];
};
export type Proposition = {
  genre: "creer" | "allonger" | "raccourcir" | "chantier" | "inutile"; personne: PersonneRh; contrat_id: string | null; contrat: string | null; contrat_statut: StatutContrat | null; contrat_du: string | null; contrat_au: string | null;
  du: string; au: string; jours: number; chantiers: Chantier[]; urgence: "retard" | "urgent" | "normal";
};
export type DemandeRh = { id: string; personne: PersonneRh; du: string; au: string; chantiers: Chantier[]; mot: string | null; par: string | null; le: string };
export type ContratsLus = { du: string; au: string; aujourdhui: string; signataire: boolean; signature_lien: "ouvert" | "ferme"; delai: number; a_faire: Proposition[]; contrats: ContratRh[]; demandes: DemandeRh[] };

export const NOM_STATUT: Record<EtatJour, string> = {
  aucun: "Aucun contrat", brouillon: "À vérifier", pret: "Prêt à envoyer", envoye: "Envoyé, pas signé", a_contresigner: "À signer par Set Up", signe: "Signé", refuse: "À revoir", reprise: "Repris d'Excel, signature inconnue", remplace: "Remplacé par un avenant", annule: "Annulé",
};
export const TON_STATUT: Record<EtatJour, "ok" | "attente" | "alerte" | "neutre"> = { aucun: "alerte", brouillon: "attente", pret: "attente", envoye: "attente", a_contresigner: "attente", signe: "ok", refuse: "alerte", reprise: "neutre", remplace: "neutre", annule: "neutre" };
export const NOM_ACTION: Record<string, string> = {
  prepare: "Préparé", modifie: "Corrigé", fige: "Texte validé", rouvert: "Rouvert", signe_employeur: "Signé pour Set Up", envoye: "Envoyé", relance: "Renvoyé", signe_salarie: "Signé par la personne", refuse: "Correction demandée par la personne", note_signe: "Noté signé", annule: "Annulé", avenant: "Avenant préparé", dpae: "Déclaration d'embauche notée", dpae_retiree: "Déclaration d'embauche retirée",
};
export const PIECES = [
  { cle: "identite", nom: "Pièce d'identité", expire: true }, { cle: "titre_sejour", nom: "Titre de séjour", expire: true }, { cle: "securite_sociale", nom: "Attestation de sécurité sociale", expire: false }, { cle: "conges_spectacles", nom: "Numéro congés spectacles", expire: false },
  { cle: "coordonnees_bancaires", nom: "Coordonnées bancaires", expire: false }, { cle: "permis", nom: "Permis", expire: true }, { cle: "caces", nom: "CACES", expire: true },
] as const;

const fr = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", ...o }).format(new Date(`${iso.slice(0, 10)}T12:00:00Z`));
export const dateJJ = (iso: string) => fr(iso, { day: "2-digit", month: "2-digit", year: "numeric" });
export const jourCourt = (iso: string) => fr(iso, { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "");
/** « le 3 mars », « du 1er au 5 mars », « du 30 mars au 2 avril ». */
export function periode(du: string, au: string): string {
  const j = (s: string) => { const n = Number(s.slice(8, 10)); return n === 1 ? "1er" : String(n); };
  const m = (s: string) => fr(s, { month: "long" });
  if (du === au) return `le ${j(du)} ${m(du)}`;
  return du.slice(0, 7) === au.slice(0, 7) ? `du ${j(du)} au ${j(au)} ${m(au)}` : `du ${j(du)} ${m(du)} au ${j(au)} ${m(au)}`;
}
export const euros = (n: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(n);
export const libelleChantiers = (c: Chantier[]) => (c.length ? c.map((x) => (x.nom.startsWith(x.numero) ? x.nom : `${x.numero} ${x.nom}`)).join(", ") : "Aucun chantier");
export const nombre = (n: number, mot: string) => `${n} ${n > 1 ? mot.replace(/(\S+)/g, "$1s") : mot}`;

/** Le lien personnel. Le jeton est après le # : il ne part jamais au serveur ni dans ses journaux. */
export const lienContrat = (jeton: string, base = "https://staffing.setup.paris") => `${base}/contrat#${jeton}`;
export type Envoi = { id: string; numero: string; prenom: string; nom: string; du: string; au: string; jeton: string | null; telephone: string | null; email: string | null };
export const messageEnvoi = (e: Envoi) =>
  `Bonjour ${e.prenom}, voici votre contrat Set Up ${periode(e.du, e.au)}. Merci de le lire et de le signer ici : ${lienContrat(e.jeton!)} (votre date de naissance vous sera demandée). L'équipe Set Up`;
export const messageRelance = (c: ContratRh) => `Bonjour ${c.personne.prenom}, votre contrat Set Up ${periode(c.du, c.au)} attend votre signature. Merci de le signer avant de commencer. L'équipe Set Up`;
/** Les informations à recopier pour la déclaration préalable à l'embauche. */
export const texteDpae = (c: ContratRh, naissance: string | null) => [`Nom : ${c.personne.nom}`, `Prénom : ${c.personne.prenom}`, `Né(e) le : ${naissance ? dateJJ(naissance) : "à compléter"}`, `Contrat : CDD d'usage`, `Date d'embauche : ${dateJJ(c.du)}`, `Fin de contrat : ${dateJJ(c.au)}`, `SIRET : 953 116 894 00015`].join("\n");

// ===== Lire une demande écrite comme dans un message : « contrat pour Prénom Nom du 09/11 au 30/11 sur le 6063 »
export type PersonneTexte = { employe_id: string; prenom: string; nom: string };
export type DemandeLue = { personnes: PersonneTexte[]; du: string | null; au: string | null; chantiers: Chantier[]; doutes: string[] };
const plat = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9/.+]+/g, " ").replace(/\s+/g, " ").trim();
const MOIS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
const isoValide = (a: number, m: number, j: number) => { const d = new Date(Date.UTC(a, m - 1, j, 12)); return d.getUTCMonth() === m - 1 && d.getUTCDate() === j ? d.toISOString().slice(0, 10) : null; };
export function lireDemande(texte: string, personnes: PersonneTexte[], chantiers: Chantier[], aujourdhui: string): DemandeLue {
  const t = ` ${plat(texte)} `, doutes: string[] = [], an = Number(aujourdhui.slice(0, 4));
  // Une date sans année : la plus proche d'aujourd'hui.
  const date = (j: number, m: number, a?: number) => {
    if (a) return isoValide(a < 100 ? 2000 + a : a, m, j);
    const c = [an - 1, an, an + 1].map((x) => isoValide(x, m, j)).filter((x): x is string => !!x), e = (s: string) => Math.abs(Date.parse(s) - Date.parse(aujourdhui));
    return c.sort((x, y) => e(x) - e(y))[0] ?? null;
  };
  const dates: { i: number; d: string }[] = [];
  for (const m of t.matchAll(/(?<![\d/.])(\d{1,2})[/.](\d{1,2})(?:[/.](\d{4}|\d{2}))?(?![\d/])/g)) { const d = date(+m[1], +m[2], m[3] ? +m[3] : undefined); if (d) dates.push({ i: m.index!, d }); }
  // « du 0211 au 27/11 » : une barre oubliée
  for (const m of t.matchAll(/ (?:du|au|le) (\d{2})(\d{2}) (?=au|sur|pour|le|du|$)/g)) if (+m[2] <= 12 && +m[1] <= 31) { const d = date(+m[1], +m[2]); if (d) { dates.push({ i: m.index!, d }); doutes.push("Une date est écrite sans barre : à vérifier."); } }
  for (const m of t.matchAll(new RegExp(` (\\d{1,2})(?:er)? (${MOIS.join("|")})(?: (\\d{4}))?`, "g"))) { const d = date(+m[1], MOIS.indexOf(m[2]) + 1, m[3] ? +m[3] : undefined); if (d) dates.push({ i: m.index!, d }); }
  const finMois = (s: string) => new Date(Date.UTC(+s.slice(0, 4), +s.slice(5, 7), 0, 12)).toISOString().slice(0, 10);
  dates.sort((a, b) => a.i - b.i);
  if (!dates.length && / (ce jour|aujourd hui) /.test(t)) dates.push({ i: 0, d: aujourdhui });
  if (!dates.length && / demain /.test(t)) dates.push({ i: 0, d: new Date(Date.parse(`${aujourdhui}T12:00:00Z`) + 864e5).toISOString().slice(0, 10) });
  let du: string | null = dates[0]?.d ?? null, au: string | null = dates[1]?.d ?? null;
  if (du && !au) { if (/ fin (du|de) mois /.test(t)) au = finMois(du); else if (/ (jusqu au|prolonge\w*) /.test(t)) { au = du; du = null; doutes.push("Prolongation : à partir de quand ?"); } else au = du; }
  if (dates.length > 2) doutes.push("Plusieurs périodes dans le message : une seule est lue.");
  if (!dates.length) doutes.push("Aucune date lue.");
  if (du && au && au < du) { doutes.push("La fin est avant le début."); }
  const trouvees = personnes.filter((p) => { const a = plat(p.prenom), b = plat(p.nom); return a && b && (t.includes(` ${a} ${b} `) || t.includes(` ${b} ${a} `)); });
  if (!trouvees.length) doutes.push("Aucune personne reconnue : choisissez-la dans la liste.");
  const sansDates = t.replace(/\d{1,2}[/.]\d{1,2}(?:[/.]\d{2,4})?/g, " "), nums = new Set([...sansDates.matchAll(/(?<!\d)(\d{4})(?!\d)/g)].map((m) => m[1]));
  const ch = chantiers.filter((c) => nums.has(c.numero)); for (const c of ch) nums.delete(c.numero);
  const inconnus = [...nums].filter((n) => !(+n >= 2020 && +n <= 2040) && !dates.some((d) => d.d.slice(8, 10) + d.d.slice(5, 7) === n));
  if (inconnus.length) doutes.push(`Chantier inconnu : ${inconnus.join(", ")}.`); else if (!ch.length) doutes.push("Aucun numéro de chantier lu.");
  return { personnes: trouvees, du, au, chantiers: ch, doutes };
}

// ===== Paie
export const ETAPES_PAIE = [
  { cle: "controle", nom: "Contrôlé" }, { cle: "transmis", nom: "Transmis" }, { cle: "bulletin", nom: "Bulletin reçu" }, { cle: "paye", nom: "Payé" }, { cle: "aem", nom: "AEM faite" }, { cle: "conges", nom: "Congés spectacles" },
] as const;
export type EtapePaie = (typeof ETAPES_PAIE)[number]["cle"];
export type ContratPaie = { id: string; numero: string; du: string; au: string; statut: StatutContrat; taux: number | null; forfait: boolean; poste: string | null; numero_objet: string | null; dpae: boolean; chantiers: Chantier[] };
export type PersonnePaie = PersonneRh & { etapes: Partial<Record<EtapePaie, string>>; contrats: ContratPaie[] };
export type PaieLue = { mois: string; aujourdhui: string; aem_avant: string; personnes: PersonnePaie[] };
export type LignePaie = { cle: string; contrat: ContratPaie | null; du: string; au: string; jours: number; total: number; normales: number; hs25: number; hs50: number; dispo: number; nuit: number; ferie100: number; equivalent: number; taux: number | null; brut: number | null };
export type BilanPaie = { personne: PersonnePaie; regime: string; lignes: LignePaie[]; total: number; repas: number; manques: string[]; aValider: number; alertes: string[] };
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * Le mois d'une personne, contrat par contrat. Intermittents : la règle commune (35 h, 43 h, 12 h, nuit), semaines entières ;
 * les périodes de travail du calcul sont rattachées au contrat qui les couvre. « brut » : ce que le bulletin devrait montrer avant primes et repas, pour contrôle seulement.
 */
export function bilanPaie(p: PersonnePaie, m: MoisHeures | undefined): BilanPaie {
  const h = m?.personnes.find((x) => x.employe_id === p.employe_id), du = m?.du ?? "", au = m?.au ?? "", alertes: string[] = [];
  const valides: LigneHeures[] = (h?.lignes ?? []).filter((l) => l.statut === "valide").map((l) => ({ jour: l.jour, heures: Number(l.heures), nuit: Number(l.nuit) })), dedans = valides.filter((l) => l.jour >= du && l.jour <= au && l.heures > 0);
  const aValider = (h?.lignes ?? []).filter((l) => l.statut !== "valide" && l.jour >= du && l.jour <= au).length, regime = h?.regime ?? (p.statut === "intermittent" ? "intermittent" : "permanent"), lignes: LignePaie[] = [];
  if (regime === "intermittent" && dedans.length) {
    const r = calculerIntermittent(valides, { du, au, semaineEntiere: true });
    for (const c of r.contrats) {
      const k = p.contrats.find((x) => x.du <= c.du && x.au >= c.au) ?? null, taux = k?.taux ?? p.taux, forfait = k?.forfait ?? p.forfait, ferie100 = r2(dedans.filter((l) => l.jour >= c.du && l.jour <= c.au && estFerieDouble(l.jour)).reduce((a, l) => a + l.heures, 0));
      const equivalent = forfait ? 8 * c.jours : r2(c.normales + c.hs25 * 1.25 + c.hs50 * 1.5 + c.dispo * 1.5 + c.nuit * 0.25 + ferie100);
      lignes.push({ cle: c.du, contrat: k, du: c.du, au: c.au, jours: c.jours, total: c.total, normales: c.normales, hs25: c.hs25, hs50: c.hs50, dispo: c.dispo, nuit: c.nuit, ferie100, equivalent, taux, brut: taux ? r2(equivalent * taux) : null });
      if (!k) alertes.push(`Heures ${periode(c.du, c.au)} sans contrat qui les couvre`); else if (k.statut !== "signe") alertes.push(`${k.numero} : ${NOM_STATUT[k.statut].toLowerCase()}`);
    }
  } else if (dedans.length) lignes.push({ cle: du, contrat: null, du, au, jours: new Set(dedans.map((l) => l.jour)).size, total: r2(dedans.reduce((a, l) => a + l.heures, 0)), normales: 0, hs25: 0, hs50: 0, dispo: 0, nuit: r2(dedans.reduce((a, l) => a + (l.nuit ?? 0), 0)), ferie100: 0, equivalent: 0, taux: null, brut: null });
  if (regime === "intermittent") { for (const c of p.contrats) if (!lignes.some((l) => l.contrat?.id === c.id) && c.au <= (m?.aujourdhui ?? "")) alertes.push(`${c.numero} : aucune heure validée`); if (p.contrats.some((c) => !c.dpae && c.statut !== "reprise")) alertes.push("Déclaration d'embauche non notée"); }
  if (aValider) alertes.push(`${aValider} ligne${aValider > 1 ? "s" : ""} à valider`); if (h?.manques.length) alertes.push(`Jours sans heures : ${[...h.manques].sort().map(jourCourt).join(", ")}`); if (!p.matricule) alertes.push("Matricule Silae absent");
  return { personne: p, regime, lignes, total: r2(lignes.reduce((a, l) => a + l.total, 0)), repas: h?.repas.length ?? 0, manques: h?.manques ?? [], aValider, alertes };
}
/** Éléments à transmettre : une ligne par contrat. Des heures seulement, aucun taux ni montant. */
export function lignesCsvPaie(b: BilanPaie[]): (string | number | null)[][] {
  const t: (string | number | null)[][] = [["Matricule", "Nom", "Prénom", "Contrat", "Numéro d'objet", "Emploi", "Du", "Au", "Jours", "Total", "Normales", "25 %", "50 %", "Disponibilité", "Nuit", "Férié payé double", "Repas demandés", "Chantiers", "À vérifier"]];
  for (const x of b) x.lignes.forEach((l, i) => t.push([x.personne.matricule, x.personne.nom, x.personne.prenom, l.contrat?.numero ?? "sans contrat", l.contrat?.numero_objet ?? null, l.contrat?.poste ?? x.personne.poste, l.du, l.au, l.jours, l.total, l.normales, l.hs25, l.hs50, l.dispo, l.nuit, l.ferie100, i ? null : x.repas, l.contrat ? l.contrat.chantiers.map((c) => c.numero).join(" ") : null, i ? null : x.alertes.join(" ; ")]));
  return t;
}

// ===== Reprise de la feuille « Historiques » du générateur Excel : lue dans le navigateur, rien n'est envoyé avant l'aperçu.
export type LigneReprise = { employe_id: string; du: string; au: string; taux: number | null; poste: string | null; chantier: string | null; emis: string | null };
export function lireHistorique(lignes: unknown[][], personnes: PersonneTexte[]): { pretes: LigneReprise[]; inconnus: string[]; invalides: number } {
  const jour = (v: unknown) => (v instanceof Date ? new Date(v.getTime() - v.getTimezoneOffset() * 6e4 + 432e5).toISOString().slice(0, 10) : typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : null);
  const cle = (s: string) => plat(s).split(" ").sort().join(" "), index = new Map<string, string | null>();
  for (const p of personnes) { const k = cle(`${p.nom} ${p.prenom}`); index.set(k, index.has(k) ? null : p.employe_id); }
  const pretes: LigneReprise[] = [], inconnus = new Set<string>(); let invalides = 0;
  for (const l of lignes.slice(1)) {
    const nom = String(l[1] ?? "").trim(); if (!nom) continue; const id = index.get(cle(nom)), du = jour(l[5]), au = jour(l[6]);
    if (!id) { inconnus.add(nom); continue; } if (!du || !au || au < du) { invalides++; continue; }
    pretes.push({ employe_id: id, du, au, taux: typeof l[7] === "number" && l[7] > 0 ? l[7] : null, poste: l[3] ? String(l[3]).trim() : null, chantier: l[4] ? String(l[4]).trim() : null, emis: jour(l[0]) });
  }
  return { pretes, inconnus: [...inconnus].sort(), invalides };
}
