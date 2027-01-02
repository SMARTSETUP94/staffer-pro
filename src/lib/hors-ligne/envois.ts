/**
 * Les envois gardés sur le téléphone, personne par personne : la file (règles dans file-envoi.ts), son stockage,
 * et la façon de l'envoyer à Staffing. Une clé unique est rangée avec la saisie avant le premier essai.
 */
import { supabase } from "@/integrations/supabase/client";
import {
  cleLigne,
  gestesDuJour,
  type Brouillon,
  type Envoi,
  type Geste,
  type JourEquipe,
  type LigneFeuille,
  type LigneJourEquipe,
  type LignePerso,
  type Saisie,
  type SemainePerso,
} from "@/lib/heures-equipe";
import { analyser, fileEnvoi, type Element, type Reponse, type Version } from "./file-envoi";
import { coffre, effacerLectures, type Envois } from "./coffre";
import { avecDelai, compteGarde, estPanne, jamaisOuvert, lireMemoire, sansReseau, telephoneGarde } from "./etat";
import { lireJeton } from "./jeton";
import { envoyerChantier, estChantier, ramasser, type DonneesChantier, type LeurEtape } from "@/lib/chantier/envois";
import type { Bouge } from "@/lib/planning-repond";
import { envoyerCoche, type DonneesCoche } from "@/lib/etape/envoi";
import { envoyerPermanence, type DonneesPermanence } from "@/lib/permanence/envoi";

export type Proprio = { qui: string; nom: string };
export type DonneesMoi = {
  genre: "moi";
  jour: string;
  lignes: Envoi[];
  repas: boolean;
  mot: string;
  brouillon: Brouillon;
};
/** Ce que le chef a voulu pour une ligne de la personne : de quoi recalculer les gestes si la base a bougé. */
export type Voeu = {
  affaire_id: string | null;
  code: string | null;
  saisie: Saisie;
  /** « 7014 Plateau » : pour montrer la saisie à la personne. */
  titre?: string;
  ajoutee?: LigneFeuille;
};
export type DonneesEquipe = {
  genre: "equipe";
  jour: string;
  employe_id: string;
  personne: string;
  gestes: Geste[] | null;
  /** La version contre laquelle les gestes ont été calculés. */
  base: Version;
  voulu: Voeu[];
};
/** « J'ai vu » (lot 2.33) : les changements de planning tels que la personne les avait sous les yeux. */
export type DonneesVu = { genre: "vu"; jour: string; changements: Bouge[] };
/** Les heures (lot 2.26), le chantier (étape faite, photo, problème), « J'ai vu », « À emporter » et la permanence. */
export type Donnees = DonneesMoi | DonneesEquipe | DonneesChantier | DonneesVu | DonneesCoche | DonneesPermanence;
export type Leur = { par?: string; le?: string; lignes: (LignePerso | LigneJourEquipe)[]; etape?: LeurEtape };
export type ElementEnvoi = Element<Donnees, Leur>;

export const ACCES_FERME = "Cet accès a été fermé. Montre cette saisie à ton chef.";
export const RETIRE =
  "Le hors ligne a été retiré : cette saisie n'est pas partie. Vérifie la journée avant de la noter de nouveau, ou montre-la à ton chef.";
export const TRENTE_JOURS = 30 * 24 * 3600 * 1000;

// ---------------------------------------------------------------- Abonnés

type Confirme = { qui: string; donnees: Donnees; reponse: Record<string, unknown> };
const ecoutes = new Set<() => void>();
const confirmations = new Set<(c: Confirme) => void>();
export const abonner = (f: () => void) => {
  ecoutes.add(f);
  return () => void ecoutes.delete(f);
};
export const quandConfirme = (f: (c: Confirme) => void) => {
  confirmations.add(f);
  return () => void confirmations.delete(f);
};
export const signaler = () => ecoutes.forEach((f) => f());

// ---------------------------------------------------------------- Files

const chaines = new Map<string, Promise<unknown>>();
async function verrou<T>(nom: string, fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks) return navigator.locks.request(nom, fn) as Promise<T>;
  const avant = chaines.get(nom) ?? Promise.resolve();
  const apres = avant.then(fn, fn);
  chaines.set(nom, apres.catch(() => undefined));
  return apres;
}

const files = new Map<string, ReturnType<typeof creer>>();
function creer(p: Proprio) {
  return fileEnvoi<Donnees, Leur>({
    cle: () => crypto.randomUUID(),
    heure: () => Date.now(),
    stockage: {
      lire: async () => (await coffre().lire<Envois>("envois", p.qui))?.texte ?? null,
      ecrire: async (texte) => {
        if (texte === "[]") return coffre().effacer("envois", p.qui);
        await coffre().ecrire("envois", { id: p.qui, qui: p.qui, nom: p.nom, texte } as Envois);
        // « Gardé » ne se dit qu'une fois l'écriture relue.
        if ((await coffre().lire<Envois>("envois", p.qui))?.texte !== texte) throw new Error("Écriture non relue");
      },
      verrou: (fn) => verrou(`staffing-hl-file:${p.qui}`, fn),
    },
  });
}
export function fileDe(p: Proprio) {
  let f = files.get(p.qui);
  if (!f) files.set(p.qui, (f = creer(p)));
  return f;
}
export const oublierFiles = () => files.clear();

export type FileDUnePersonne = Proprio & { elements: ElementEnvoi[] };
export async function tousLesEnvois(): Promise<FileDUnePersonne[]> {
  try {
    return (await coffre().tous<Envois>("envois"))
      .map((e) => ({ qui: e.qui, nom: e.nom, elements: analyser<Donnees, Leur>(e.texte) }))
      .filter((e) => e.elements.length);
  } catch {
    return [];
  }
}

/** Ce que cet appareil peut envoyer maintenant : le compte connecté, ou le téléphone reconnu. */
export async function peutEnvoyer(qui: string): Promise<boolean> {
  if (qui.startsWith("c:")) {
    const { data } = await supabase.auth.getSession();
    return data.session?.user.id === qui.slice(2);
  }
  const t = telephoneGarde(lireJeton());
  return !!t && `t:${t.fiche}` === qui;
}

// ---------------------------------------------------------------- L'envoi

type Retour = { data: unknown; error: { message: string; code?: string } | null; status?: number };
const rpc = (n: string, a: Record<string, unknown>) =>
  (supabase.rpc as unknown as (n: string, a: Record<string, unknown>) => PromiseLike<Retour>).call(supabase, n, a);
const panne = () => Object.assign(new Error("réseau"), { reseau: true });

type ReponseBase = {
  acces?: string;
  erreur?: string;
  conflit?: boolean;
  vu?: string;
  leur?: { par?: string; le?: string; lignes?: LigneJourEquipe[] };
  semaine?: SemainePerso;
};

async function appeler(qui: string, x: ElementEnvoi): Promise<Retour> {
  const d = x.donnees as DonneesMoi | DonneesEquipe; // le chantier et « J'ai vu » partent ailleurs (envoyerElement)
  const cles = { _cle: x.cle, _vu: typeof x.version === "string" ? x.version : null };
  let nom: string, args: Record<string, unknown>;
  if (d.genre === "equipe") {
    nom = "heures_equipe_enregistrer";
    args = { _actions: d.gestes };
  } else if (qui.startsWith("c:")) {
    nom = "heures_moi_envoyer";
    args = { _jour: d.jour, _lignes: d.lignes, _repas: d.repas, _mot: d.mot };
  } else {
    const jeton = lireJeton();
    if (!jeton) throw panne();
    nom = "heures_public_envoyer";
    args = { _jeton: jeton, _jour: d.jour, _lignes: d.lignes, _repas: d.repas, _mot: d.mot };
  }
  return avecDelai(rpc(nom, { ...args, ...cles }), 30_000);
}

export async function envoyerElement(qui: string, x: ElementEnvoi): Promise<Reponse<Leur>> {
  if (!(await peutEnvoyer(qui))) throw panne();
  if (estChantier(x.donnees)) {
    const r = await envoyerChantier<Leur>(qui, x.donnees, x);
    if ("ok" in r) confirmations.forEach((f) => f({ qui, donnees: x.donnees, reponse: {} }));
    return r;
  }
  if (x.donnees.genre === "vu") return envoyerVu(qui, x, x.donnees);
  if (x.donnees.genre === "coche" || x.donnees.genre === "permanence") {
    const r = x.donnees.genre === "coche" ? await envoyerCoche<Leur>(qui, x.donnees, x) : await envoyerPermanence<Leur>(qui, x.donnees, x);
    if ("ok" in r) confirmations.forEach((f) => f({ qui, donnees: x.donnees, reponse: {} }));
    return r;
  }
  const { data, error, status } = await appeler(qui, x);
  // La base est revenue en arrière : sans clé ni version vue, cette saisie pourrait écraser plus récent qu'elle.
  // Elle ne part pas toute seule ; la personne la voit et décide.
  if (error?.code === "PGRST202") return { refus: RETIRE };
  if (error) {
    // Pas de réponse, session à renouveler ou trop d'appels : on attend, ce n'est pas un refus.
    if (estPanne(error, status) || status === 401 || /JWT|Trop de tentatives/i.test(error.message)) throw panne();
    return { refus: error.message };
  }
  const r = (data ?? {}) as ReponseBase;
  if (r.erreur) {
    if (/Trop de tentatives/i.test(r.erreur)) throw panne();
    return { refus: r.erreur };
  }
  if (r.acces && r.acces !== "ouvert") {
    await effacerLectures({ qui });
    return { refus: ACCES_FERME };
  }
  const jour = r.semaine?.jours.find((j) => j.jour === x.donnees.jour) as { vu?: string; lignes: LignePerso[] } | undefined;
  if (r.conflit) {
    const leur: Leur = { lignes: r.leur?.lignes ?? jour?.lignes ?? [] };
    if (r.leur?.par) leur.par = r.leur.par;
    if (r.leur?.le) leur.le = r.leur.le;
    return { conflit: 1, leur: { ...leur, v: r.vu ?? "change" } };
  }
  confirmations.forEach((f) => f({ qui, donnees: x.donnees, reponse: r as Record<string, unknown> }));
  return { ok: 1, v: r.vu ?? jour?.vu ?? 0 };
}

/** « J'ai vu » : sa clé d'envoi le fait compter une seule fois. La fonction retirée, il n'y a plus rien à noter. */
async function envoyerVu(qui: string, x: ElementEnvoi, d: DonneesVu): Promise<Reponse<Leur>> {
  const jeton = qui.startsWith("c:") ? null : lireJeton();
  if (!qui.startsWith("c:") && !jeton) throw panne();
  const args = { _changements: d.changements, _cle: x.cle };
  const { data, error, status } = await avecDelai(
    jeton ? rpc("repond_tel_vu", { _jeton: jeton, ...args }) : rpc("repond_moi_vu", args),
    30_000,
  );
  if (error?.code === "PGRST202") return { ok: 1, v: 0 };
  if (error) {
    if (estPanne(error, status) || status === 401 || /JWT|Trop de tentatives/i.test(error.message)) throw panne();
    return { refus: error.message };
  }
  const r = (data ?? {}) as ReponseBase;
  if (r.erreur) return { refus: r.erreur };
  if (r.acces && r.acces !== "ouvert") return { refus: ACCES_FERME };
  confirmations.forEach((f) => f({ qui, donnees: d, reponse: r as Record<string, unknown> }));
  return { ok: 1, v: 0 };
}

/** Les gestes recalculés sur la feuille d'aujourd'hui, quand la correction a attendu ou que la personne a choisi la sienne. */
export function gestesDepuis(feuille: JourEquipe, d: DonneesEquipe): Geste[] {
  const siennes = feuille.lignes.filter((l) => l.employe_id === d.employe_id).map((l) => ({ ...l, cle: cleLigne(l) }));
  const lignes: LigneFeuille[] = [];
  const saisies: Record<string, Saisie> = {};
  for (const v of d.voulu) {
    const l = siennes.find((x) => (x.affaire?.id ?? null) === v.affaire_id && (x.affaire ? null : x.code) === v.code);
    const cible = l ?? v.ajoutee;
    if (!cible) continue;
    lignes.push(cible);
    saisies[cible.cle] = v.saisie;
  }
  return gestesDuJour(d.jour, lignes, saisies);
}

async function preparer(x: ElementEnvoi): Promise<Donnees | null> {
  const d = x.donnees;
  if (d.genre !== "equipe" || (d.gestes && d.base === x.version)) return d;
  const { data, error } = await avecDelai(rpc("heures_equipe_jour", { _jour: d.jour }), 30_000);
  if (error) throw panne();
  const gestes = gestesDepuis(data as JourEquipe, d);
  return gestes.length ? { ...d, gestes, base: x.version } : null;
}

// ---------------------------------------------------------------- Quand envoyer

/** Les essais s'espacent : la base refuse au-delà de 90 appels en dix minutes. */
export const ATTENTES = [5_000, 15_000, 30_000, 60_000, 120_000, 300_000];
let echecs = 0;
let prochain = 0;
let minuteur: ReturnType<typeof setTimeout> | null = null;

async function vider(): Promise<"fini" | "reseau" | "occupe"> {
  for (const e of await tousLesEnvois()) {
    if (!(await peutEnvoyer(e.qui))) continue;
    const partis = new Set<string>();
    const r = await fileDe(e).envoyer(
      async (x) => {
        const rep = await envoyerElement(e.qui, x);
        if ("ok" in rep && "fichier" in x.donnees && x.donnees.fichier) partis.add(x.donnees.fichier);
        if ("ok" in rep && "fichiers" in x.donnees) for (const f of x.donnees.fichiers ?? []) partis.add(f);
        return rep;
      },
      signaler,
      preparer,
    );
    await ramasser(e.qui, 60_000, partis);
    if (r !== "fini") return r;
  }
  return "fini";
}

/** « maintenant » : une saisie vient d'être notée, ou le réseau revient. Sinon on respecte l'attente en cours. */
export async function synchroniser({ maintenant = false }: { maintenant?: boolean } = {}): Promise<void> {
  if (sansReseau()) return;
  if (!maintenant && Date.now() < prochain) return programmer(prochain - Date.now());
  // Un seul envoi à la fois, même avec deux onglets.
  const r =
    typeof navigator !== "undefined" && navigator.locks
      ? await navigator.locks.request("staffing-hl-envoi", { ifAvailable: true }, (l) => (l ? vider() : Promise.resolve("occupe" as const)))
      : await vider();
  if (r === "fini") {
    echecs = 0;
    prochain = 0;
  } else {
    if (r === "reseau") echecs++;
    const attente = ATTENTES[Math.min(Math.max(echecs, 1) - 1, ATTENTES.length - 1)]!;
    prochain = Date.now() + attente;
    programmer(attente);
  }
  signaler();
}
function programmer(ms: number) {
  if (minuteur) clearTimeout(minuteur);
  minuteur = setTimeout(() => {
    minuteur = null;
    void synchroniser();
  }, ms);
}

// ---------------------------------------------------------------- Noter

export type Note =
  | { etat: "envoye"; reponse: Record<string, unknown> | null }
  | { etat: "garde"; nonConfirme: boolean }
  | { etat: "conflit" }
  /** « ici » : refusée par le téléphone, rien n'est gardé. */
  | { etat: "refus"; raison: string; ici?: boolean }
  | { etat: "impossible" };

/** Garde la saisie (avec sa clé) puis tente de l'envoyer. Ne dit « envoyé » qu'après la réponse de la base. */
export async function noter(p: Proprio, cible: string, donnees: Donnees, version: Version): Promise<Note> {
  const file = fileDe(p);
  let cle: string;
  try {
    const avant = await file.a("heures", cible);
    cle = await file.ajouter({ type: "heures", cible, donnees, version: avant ? avant.version : version });
  } catch {
    return { etat: "impossible" };
  }
  signaler();
  let reponse: Record<string, unknown> | null = null;
  const stop = quandConfirme((c) => {
    if (c.qui === p.qui && c.donnees.genre === donnees.genre && c.donnees.jour === donnees.jour) reponse = c.reponse;
  });
  try {
    await synchroniser({ maintenant: true });
  } catch {
    /* l'envoi repartira */
  } finally {
    stop();
  }
  const x = (await file.liste()).find((y) => y.cle === cle);
  if (!x) return { etat: "envoye", reponse };
  if (x.etat === "refuse") return { etat: "refus", raison: x.raison ?? "Refusé" };
  if (x.etat === "conflit") return { etat: "conflit" };
  return { etat: "garde", nonConfirme: x.essais > 0 };
}

/** La personne vient de renvoyer cette journée elle-même : la saisie refusée gardée pour elle n'a plus d'objet. */
export async function ecarterRefusee(p: Proprio, cible: string) {
  if (jamaisOuvert()) return;
  try {
    const x = await fileDe(p).a("heures", cible);
    if (x?.etat !== "refuse" && x?.etat !== "conflit") return;
    await fileDe(p).abandonner(x.cle);
    signaler();
  } catch {
    /* le téléphone ne répond pas : la saisie refusée reste affichée */
  }
}

/** « 2 saisies ne sont pas parties. » avant de quitter le compte ; les lectures s'effacent, les envois restent. */
export const phraseRestantes = (n: number) => (n > 1 ? `${n} saisies ne sont pas parties.` : "1 saisie n'est pas partie.");
export async function avantDeconnexion(uid: string | undefined): Promise<boolean> {
  if (!lireMemoire().actif && !compteGarde(uid)) return true;
  const n = (await tousLesEnvois()).filter((e) => e.qui === `c:${uid}`).reduce((t, e) => t + e.elements.length, 0);
  if (n && !window.confirm(`${phraseRestantes(n)} Se déconnecter quand même ? Elles restent sur cet appareil.`))
    return false;
  await effacerLectures();
  return true;
}
