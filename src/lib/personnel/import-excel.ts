// Import du personnel depuis le classeur de référence (feuilles « BDD » et « Historiques »).
// Règles pures : lecture bornée, rapprochement, correspondance des statuts, différences proposées.
// Rien n'est écrit ici : l'écran d'aperçu fait confirmer chaque ligne par un admin.
import { lireFeuilles, type FeuilleLue } from "./lecture-flux";

export const LIGNES_VIDES_MAX = 50;
/** Garde-fou de lecture : la feuille BDD déclare plus d'un million de lignes presque toutes vides. */
export const LIGNES_LUES_MAX = 5000;

export type LigneBdd = {
  ligne: number; nomProgbat: string | null; nom: string; adresse: string | null; codePostal: string | null; ville: string | null;
  dateNaissance: string | null; poste: string | null; statut: StatutExcel | null; statutBrut: string | null; forfait: boolean;
  tauxBrut: number | null; tauxCharge: number | null; email: string | null;
};
export type StatutExcel = "Intermittent" | "Permanent" | "Auto-entrepreneur";
export type Fiche = {
  id: string; nom: string; prenom: string; email: string | null; adresse: string | null; code_postal: string | null; ville: string | null;
  date_naissance: string | null; poste_principal: string | null; type_contrat: string; statut_contrat: string | null; agence_interim: string | null;
  actif: boolean; a_completer: boolean; taux_horaire_brut: number | null; taux_horaire_charge: number | null; forfait: boolean;
};
export type Categorie = "creation" | "statut" | "taux_brut" | "taux_charge" | "forfait" | "poste" | "coordonnees" | "a_completer";
export type Proposition = {
  cle: string; categorie: Categorie; employeId: string | null; personne: string; ligne: number;
  avant: Record<string, unknown>; apres: Record<string, unknown>; sensible: boolean; note?: string;
};

const texte = (v: unknown): string | null => {
  if (v == null) return null;
  const s = String(v).replace(/\u00a0/g, " ").trim();
  return s === "" ? null : s;
};
/** Minuscules, sans accents ni ponctuation. */
export const cleTexte = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
/** Clé de nom insensible aux accents, aux tirets et à l'ordre nom / prénom. */
export const cleNom = (s: string) => cleTexte(s).split(" ").filter(Boolean).sort().join(" ");

export function statutExcel(v: unknown): StatutExcel | null {
  const c = cleTexte(texte(v) ?? "");
  if (c === "intermittent") return "Intermittent";
  if (c === "permanent") return "Permanent";
  if (c === "auto entrepreneur") return "Auto-entrepreneur";
  return null;
}
/** Décisions de Gabin qui priment sur l'Excel (29/11/2026). */
const DEROGATIONS: Record<string, { statut: StatutExcel; note: string }> = {
  [cleNom("SAVADOUX Valentin")]: { statut: "Intermittent", note: "Décision de Gabin : intermittent" },
  [cleNom("AIDEL Areski")]: { statut: "Intermittent", note: "Décision de Gabin : nouvel intermittent, fiche conservée" },
  [cleNom("CARVALHO Alberto")]: { statut: "Auto-entrepreneur", note: "Décision de Gabin : auto-entrepreneur" },
};
export const derogation = (nom: string) => DEROGATIONS[cleNom(nom)] ?? null;

/**
 * Intermittent : statut seul (le type reste tant que les écrans lisent encore le type).
 * Permanent → CDI ; Auto-entrepreneur → Independant.
 */
export function cibleStatut(statut: StatutExcel): { statut_contrat: string; type_contrat?: string } {
  if (statut === "Intermittent") return { statut_contrat: "CDDU intermittent" };
  if (statut === "Permanent") return { statut_contrat: "CDI", type_contrat: "CDI" };
  return { statut_contrat: "Auto-entrepreneur", type_contrat: "Independant" };
}

function nombre(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : null;
  const s = texte(v); if (!s) return null;
  const n = Number(s.replace(/\s/g, "").replace("€", "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}
function date(v: unknown): string | null {
  if (v instanceof Date && !Number.isNaN(v.getTime())) return new Date(v.getTime() + 12 * 3600_000).toISOString().slice(0, 10);
  // Numéro de série Excel (calendrier 1900).
  if (typeof v === "number") return v > 1 && v < 80000 ? new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400_000).toISOString().slice(0, 10) : null;
  const t = texte(v) ?? "";
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
  return m ? `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}` : null;
}

function lignesFeuille(feuilles: Record<string, FeuilleLue>, nom: string, attendus: string[]) {
  const f = feuilles[nom];
  if (!f) throw new Error(`Feuille « ${nom} » introuvable`);
  const tete = f.lignes[0]?.n === 1 ? f.lignes[0]!.v : [];
  const entetes = Array.from(tete, (h) => cleTexte(texte(h) ?? ""));
  const index = attendus.map((a) => entetes.indexOf(cleTexte(a)));
  const manquants = attendus.filter((_, i) => index[i] === -1);
  if (manquants.length) throw new Error(`Feuille « ${nom} » : colonnes manquantes (${manquants.join(", ")})`);
  const sorties: { ligne: number; valeurs: unknown[] }[] = [];
  let precedente = 1, vides = 0;
  for (const l of f.lignes) {
    if (l.n === 1) continue;
    vides += l.n - precedente - 1; precedente = l.n;
    if (vides >= LIGNES_VIDES_MAX) break;
    const valeurs = index.map((c) => l.v[c] ?? null);
    if (valeurs.every((v) => texte(v) === null)) { vides++; continue; }
    vides = 0; sorties.push({ ligne: l.n, valeurs });
  }
  return sorties;
}

/** Lit en flux les deux feuilles utiles ; les autres (« Input Data », « Contract », « liste », « Méthodologie ») sont ignorées. */
export function lireClasseur(donnees: ArrayBuffer | Uint8Array) {
  let feuilles: Record<string, FeuilleLue>;
  try { feuilles = lireFeuilles(donnees, ["BDD", "Historiques"], { lignesVidesMax: LIGNES_VIDES_MAX, lignesMax: LIGNES_LUES_MAX }); }
  catch (e) {
    if (e instanceof Error && e.message === "TROP_DE_LIGNES") throw new Error(`Plus de ${LIGNES_LUES_MAX} lignes remplies dans une feuille, import refusé`);
    throw e;
  }
  const bdd: LigneBdd[] = [];
  const ignorees: number[] = [];
  for (const { ligne, valeurs: v } of lignesFeuille(feuilles, "BDD", ["Nom ProGBAT", "Nom", "Adresse", "Code Postal", "Ville", "Date de Naissance", "Poste", "Statut", "Forfait ?", "Taux horaire brut", "Taux chargé", "Email"])) {
    const nom = texte(v[1]);
    if (!nom) { ignorees.push(ligne); continue; }
    const poste = texte(v[6]);
    bdd.push({
      ligne, nomProgbat: texte(v[0]), nom, adresse: texte(v[2]), codePostal: texte(v[3])?.replace(/\.0$/, "").padStart(5, "0") ?? null, ville: texte(v[4]),
      dateNaissance: date(v[5]), poste: poste === "0" ? null : poste, statut: statutExcel(v[7]), statutBrut: texte(v[7]),
      forfait: cleTexte(texte(v[8]) ?? "") === "oui", tauxBrut: nombre(v[9]), tauxCharge: nombre(v[10]), email: texte(v[11])?.toLowerCase() ?? null,
    });
  }
  const historiques = new Set<string>();
  for (const { valeurs } of lignesFeuille(feuilles, "Historiques", ["NOM Prénom", "Email"])) { const n = texte(valeurs[0]); if (n) historiques.add(cleNom(n)); }
  return { bdd, historiques, ignorees };
}

export type Rapprochement = {
  paires: { ligne: LigneBdd; fiche: Fiche; par: "email" | "nom" }[];
  ambigus: { ligne: LigneBdd; candidats: Fiche[] }[];
  aCreer: LigneBdd[];
  absents: Fiche[];
};
/** E-mail d'abord, puis nom normalisé. Plusieurs candidats, ou une fiche réclamée deux fois : à trancher à la main. */
export function rapprocher(lignes: LigneBdd[], fiches: Fiche[]): Rapprochement {
  const parEmail = new Map<string, Fiche[]>(), parNom = new Map<string, Fiche[]>();
  for (const f of fiches) {
    if (f.email) { const k = f.email.trim().toLowerCase(); parEmail.set(k, [...(parEmail.get(k) ?? []), f]); }
    const k = cleNom(`${f.nom} ${f.prenom}`); parNom.set(k, [...(parNom.get(k) ?? []), f]);
  }
  const r: Rapprochement = { paires: [], ambigus: [], aCreer: [], absents: [] };
  const prises = new Map<string, number>();
  for (const ligne of lignes) {
    const e = ligne.email ? parEmail.get(ligne.email) ?? [] : [];
    const n = parNom.get(cleNom(ligne.nom)) ?? [];
    // Un e-mail partagé par deux personnes ne tranche rien : le nom doit confirmer.
    const parE = e.length === 1 ? e : e.filter((f) => n.includes(f));
    const candidats = parE.length ? parE : n;
    if (candidats.length === 1) { r.paires.push({ ligne, fiche: candidats[0]!, par: parE.length ? "email" : "nom" }); prises.set(candidats[0]!.id, (prises.get(candidats[0]!.id) ?? 0) + 1); }
    else if (candidats.length > 1 || e.length > 1) r.ambigus.push({ ligne, candidats: candidats.length ? candidats : e });
    else r.aCreer.push(ligne);
  }
  for (const p of r.paires.filter((p) => (prises.get(p.fiche.id) ?? 0) > 1)) r.ambigus.push({ ligne: p.ligne, candidats: [p.fiche] });
  r.paires = r.paires.filter((p) => prises.get(p.fiche.id) === 1);
  const vues = new Set([...r.paires.map((p) => p.fiche.id), ...r.ambigus.flatMap((a) => a.candidats.map((c) => c.id))]);
  r.absents = fiches.filter((f) => !vues.has(f.id));
  return r;
}

const vide = (v: unknown) => v == null || v === "";
/** Une proposition par personne et par catégorie : chacune se coche séparément dans l'aperçu. */
export function propositions(ligne: LigneBdd, fiche: Fiche): Proposition[] {
  const out: Proposition[] = [];
  const ajouter = (categorie: Categorie, apres: Record<string, unknown>, sensible = false, note?: string) => {
    const avant = Object.fromEntries(Object.keys(apres).map((k) => [k, (fiche as unknown as Record<string, unknown>)[k] ?? null]));
    out.push({ cle: `${fiche.id}:${categorie}`, categorie, employeId: fiche.id, personne: `${fiche.nom} ${fiche.prenom}`.trim(), ligne: ligne.ligne, avant, apres, sensible, ...(note ? { note } : {}) });
  };
  const d = derogation(ligne.nom) ?? derogation(`${fiche.nom} ${fiche.prenom}`);
  const statut = d?.statut ?? ligne.statut;
  // « Interim » n'est gardé que pour les fiches rattachées à une agence : on n'y touche pas.
  if (statut && !(fiche.agence_interim ?? "").trim()) {
    const cible = cibleStatut(statut);
    const apres: Record<string, unknown> = {};
    if (fiche.statut_contrat !== cible.statut_contrat) apres["statut_contrat"] = cible.statut_contrat;
    if (cible.type_contrat && fiche.type_contrat !== cible.type_contrat) apres["type_contrat"] = cible.type_contrat;
    if (Object.keys(apres).length) ajouter("statut", apres, false, d?.note);
  }
  if (ligne.tauxBrut != null && ligne.tauxBrut !== fiche.taux_horaire_brut) ajouter("taux_brut", { taux_horaire_brut: ligne.tauxBrut }, true);
  if (ligne.tauxCharge != null && ligne.tauxCharge !== fiche.taux_horaire_charge) ajouter("taux_charge", { taux_horaire_charge: ligne.tauxCharge }, true);
  if (ligne.forfait !== fiche.forfait) ajouter("forfait", { forfait: ligne.forfait }, true);
  if (ligne.poste && cleTexte(ligne.poste) !== cleTexte(fiche.poste_principal ?? "")) ajouter("poste", { poste_principal: ligne.poste });
  const coord: Record<string, unknown> = {};
  if (vide(fiche.email) && ligne.email) coord["email"] = ligne.email;
  if (vide(fiche.adresse) && ligne.adresse) coord["adresse"] = ligne.adresse;
  if (vide(fiche.code_postal) && ligne.codePostal) coord["code_postal"] = ligne.codePostal;
  if (vide(fiche.ville) && ligne.ville) coord["ville"] = ligne.ville;
  if (vide(fiche.date_naissance) && ligne.dateNaissance) coord["date_naissance"] = ligne.dateNaissance;
  if (Object.keys(coord).length) ajouter("coordonnees", coord);
  return out;
}

/** Regroupe les propositions cochées en une ligne par fiche pour l'application en une transaction. */
export function lignesAAppliquer(choisies: Proposition[]) {
  const parFiche = new Map<string, { employe_id: string | null; avant: Record<string, unknown>; apres: Record<string, unknown> }>();
  for (const p of choisies) {
    const k = p.employeId ?? p.cle;
    const l = parFiche.get(k) ?? { employe_id: p.employeId, avant: {}, apres: {} };
    Object.assign(l.avant, p.avant); Object.assign(l.apres, p.apres); parFiche.set(k, l);
  }
  return [...parFiche.values()];
}

/** « NOM Prénom » : les mots en capitales forment le nom, le reste le prénom. */
export function separerNom(complet: string): { nom: string; prenom: string } {
  const mots = complet.replace(/\u00a0/g, " ").trim().split(/\s+/).filter(Boolean);
  const capitales = (m: string) => /\p{L}/u.test(m) && m === m.toUpperCase();
  let i = 0;
  while (i < mots.length && capitales(mots[i]!)) i++;
  if (i === 0 || i === mots.length) i = Math.min(1, mots.length);
  return { nom: mots.slice(0, i).join(" "), prenom: mots.slice(i).join(" ") };
}

/** Métier proposé d'après le poste ; à confirmer à l'écran avant toute création. */
export function metierSuggere(poste: string | null): number | null {
  const p = cleTexte(poste ?? "");
  if (!p) return null;
  const regles: [RegExp, number][] = [
    [/tapiss/, 5], [/serrur|metall|soud/, 2], [/peint/, 3], [/numeri|cnc|usinage/, 4], [/machinist|plateau/, 6],
    [/chauffeur|logisti|livreur|manutention/, 7], [/dessinat|projet|bureau|charge d affaires/, 8], [/impression/, 9],
    [/menuis|construct|decorat|bois/, 1],
  ];
  return regles.find(([r]) => r.test(p))?.[1] ?? null;
}

/** Fiche à créer : une seule proposition, à cocher après avoir choisi le métier. */
export function propositionCreation(ligne: LigneBdd, metierId: number | null): Proposition {
  const { nom, prenom } = separerNom(ligne.nom);
  const d = derogation(ligne.nom);
  const statut = d?.statut ?? ligne.statut;
  const cible = statut ? cibleStatut(statut) : null;
  const apres: Record<string, unknown> = { nom, prenom, metier_principal_id: metierId };
  if (cible) {
    apres["statut_contrat"] = cible.statut_contrat;
    // Les intermittents existants portent encore l'ancien type : une nouvelle fiche suit la même règle pour s'afficher comme eux.
    apres["type_contrat"] = cible.type_contrat ?? "Interim";
  }
  if (ligne.email) apres["email"] = ligne.email;
  if (ligne.adresse) apres["adresse"] = ligne.adresse;
  if (ligne.codePostal) apres["code_postal"] = ligne.codePostal;
  if (ligne.ville) apres["ville"] = ligne.ville;
  if (ligne.dateNaissance) apres["date_naissance"] = ligne.dateNaissance;
  if (ligne.poste) apres["poste_principal"] = ligne.poste;
  if (ligne.forfait) apres["forfait"] = true;
  if (ligne.tauxBrut != null) apres["taux_horaire_brut"] = ligne.tauxBrut;
  if (ligne.tauxCharge != null) apres["taux_horaire_charge"] = ligne.tauxCharge;
  const notes = [d?.note, prenom ? null : "Nom et prénom à vérifier", statut ? null : "Statut non reconnu dans l'Excel"].filter(Boolean);
  return { cle: `creation:${ligne.ligne}`, categorie: "creation", employeId: null, personne: ligne.nom, ligne: ligne.ligne, avant: {}, apres, sensible: true, ...(notes.length ? { note: notes.join(" · ") } : {}) };
}

const incomplete = (f: Fiche) => vide(f.email) || vide(f.adresse) || vide(f.date_naissance) || f.taux_horaire_brut == null;
/** Fiche absente de l'Excel : aucune action, sauf décision de Gabin (statut, et « à compléter » s'il manque des informations). */
export function propositionsAbsent(fiche: Fiche): Proposition[] {
  const personne = `${fiche.nom} ${fiche.prenom}`.trim();
  const d = derogation(personne);
  if (!d) return [];
  const out: Proposition[] = [];
  const base = { employeId: fiche.id, personne, ligne: 0, sensible: false, note: d.note };
  if (!(fiche.agence_interim ?? "").trim()) {
    const cible = cibleStatut(d.statut);
    const apres: Record<string, unknown> = {};
    if (fiche.statut_contrat !== cible.statut_contrat) apres["statut_contrat"] = cible.statut_contrat;
    if (cible.type_contrat && fiche.type_contrat !== cible.type_contrat) apres["type_contrat"] = cible.type_contrat;
    if (Object.keys(apres).length) out.push({ ...base, cle: `${fiche.id}:statut`, categorie: "statut", avant: Object.fromEntries(Object.keys(apres).map((k) => [k, (fiche as unknown as Record<string, unknown>)[k] ?? null])), apres });
  }
  if (incomplete(fiche) && !fiche.a_completer) out.push({ ...base, cle: `${fiche.id}:a_completer`, categorie: "a_completer", avant: { a_completer: false }, apres: { a_completer: true } });
  return out;
}

/** Fiches de remplacement (« GARS À Momo A », « RIVERIDE B », « MONSIEUR X »…) : listées à part, jamais archivées d'office. */
export function estFicheRemplacement(nom: string, prenom: string): boolean {
  const c = cleTexte(`${nom} ${prenom}`);
  return /^(gars a momo|riveride|monsieur) [a-z]$/.test(c) || /^[a-z] (gars a momo|riveride|monsieur)$/.test(c);
}

export type Archivage = {
  candidats: { id: string; personne: string; motif: string }[];
  remplacement: { id: string; personne: string }[];
  staffesExclus: number;
  aTrancher: number;
};
/**
 * Candidats à l'archivage : fiche active, intermittente après l'import, absente de la feuille Historiques,
 * sans aucune affectation. Une fiche staffée, ambiguë ou de remplacement n'est jamais proposée.
 */
export function candidatsArchivage(r: Rapprochement, historiques: ReadonlySet<string>, staffes: ReadonlySet<string>): Archivage {
  const out: Archivage = { candidats: [], remplacement: [], staffesExclus: 0, aTrancher: new Set(r.ambigus.flatMap((a) => a.candidats.map((c) => c.id))).size };
  const examiner = (f: Fiche, intermittent: boolean, motif: string, nomExcel?: string) => {
    if (!f.actif) return;
    const personne = `${f.nom} ${f.prenom}`.trim();
    if (estFicheRemplacement(f.nom, f.prenom)) { out.remplacement.push({ id: f.id, personne }); return; }
    if (!intermittent || (f.agence_interim ?? "").trim()) return;
    if (historiques.has(cleNom(personne)) || (nomExcel && historiques.has(cleNom(nomExcel)))) return;
    if (staffes.has(f.id)) { out.staffesExclus++; return; }
    out.candidats.push({ id: f.id, personne, motif });
  };
  for (const p of r.paires) {
    const statut = (derogation(p.ligne.nom) ?? derogation(`${p.fiche.nom} ${p.fiche.prenom}`))?.statut ?? p.ligne.statut;
    examiner(p.fiche, statut === "Intermittent", "Intermittent dans l'Excel, aucun contrat dans l'historique", p.ligne.nom);
  }
  for (const f of r.absents) {
    const d = derogation(`${f.nom} ${f.prenom}`);
    const intermittent = d ? d.statut === "Intermittent"
      : f.statut_contrat === "CDDU intermittent" || f.statut_contrat === "Intermittent" || (f.type_contrat === "Interim" && !f.statut_contrat);
    examiner(f, intermittent, "Absent de l'Excel, fiche intermittente, aucun contrat dans l'historique");
  }
  out.candidats.sort((a, b) => a.personne.localeCompare(b.personne, "fr"));
  out.remplacement.sort((a, b) => a.personne.localeCompare(b.personne, "fr"));
  return out;
}
