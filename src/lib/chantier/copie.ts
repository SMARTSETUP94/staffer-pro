/**
 * Les copies de « Mon chantier » sur le téléphone, et leur préparation : la lecture de chaque chantier (avec les
 * lectures du lot 2.26) et ses plans (tiroir « fichiers »), 60 Mo au plus, le chantier le plus proche d'abord.
 */
import {
  balayerPlans,
  coffre,
  garderLecture,
  lireLecture,
  type Fichier,
  type Lecture,
} from "@/lib/hors-ligne/coffre";
import type { AccesChantier } from "./acces";
import {
  choisirFichiers,
  cleFichier,
  comparerDocuments,
  perime,
  PLACE_MAX,
  type Changement,
  type Garde,
  type Manque,
} from "./regles";
import type { PageChantier } from "./types";

const quoi = (affaire: string) => `chantier:${affaire}`;

export async function lireCopie(
  qui: string,
  affaire: string,
): Promise<{ page: PageChantier; le: number } | null> {
  const l = await lireLecture<PageChantier>(qui, quoi(affaire));
  if (!l) return null;
  if (perime(l.valeur.jusqu_au)) {
    await oublierChantier(qui, affaire);
    return null;
  }
  return { page: l.valeur, le: l.le };
}

/** Tout ce qui est gardé pour cette personne sur ce chantier. */
export async function oublierChantier(qui: string, affaire: string) {
  try {
    for (const q of [quoi(affaire), `chantier-change:${affaire}`])
      await coffre().effacer("lectures", `${qui}|${q}`);
    await balayerPlans();
  } catch {
    /* rien à effacer */
  }
}

export async function chantiersGardes(qui: string): Promise<PageChantier[]> {
  try {
    return (await coffre().tous<Lecture>("lectures"))
      .filter((l) => l.qui === qui && l.quoi.startsWith("chantier:"))
      .map((l) => l.valeur as PageChantier);
  } catch {
    return [];
  }
}

/** Le lendemain du dernier jour, la copie s'en va ; les photos pas encore parties restent. */
export async function effacerPerimes(maintenant = Date.now()) {
  try {
    for (const l of await coffre().tous<Lecture>("lectures"))
      if (l.quoi.startsWith("chantier:") && perime((l.valeur as PageChantier).jusqu_au, maintenant))
        await oublierChantier(l.qui, l.quoi.slice("chantier:".length));
  } catch {
    /* rien à effacer */
  }
}

// ---------------------------------------------------------------- Les plans

const idFichier = (qui: string, affaire: string, doc: string) => `${qui}|doc:${affaire}|${doc}`;

async function plansGardes(qui: string): Promise<Fichier[]> {
  try {
    return (await coffre().tous<Fichier>("fichiers")).filter(
      (f) => f.qui === qui && f.genre === "document",
    );
  } catch {
    return [];
  }
}

export async function lirePlan(
  qui: string,
  affaire: string,
  doc: string,
  version: string,
): Promise<Blob | null> {
  try {
    const f = await coffre().lire<Fichier>("fichiers", idFichier(qui, affaire, doc));
    return f && f.version === version ? f.blob : null;
  } catch {
    return null;
  }
}

/** Les plans de cette page pas (ou pas à jour) sur le téléphone. */
export async function plansManquants(qui: string, page: PageChantier): Promise<number> {
  const gardes = new Set(
    (await plansGardes(qui)).map((f) => cleFichier(f.affaire, f.doc ?? "", f.version ?? "")),
  );
  return page.documents.filter((d) => !gardes.has(cleFichier(page.affaire.id, d.id, d.version)))
    .length;
}

// ---------------------------------------------------------------- Ce qui a changé

export async function changementsGardes(qui: string, affaire: string): Promise<Changement[]> {
  return (await lireLecture<Changement[]>(qui, `chantier-change:${affaire}`))?.valeur ?? [];
}
export async function noterVus(qui: string, affaire: string) {
  await garderLecture(qui, `chantier-change:${affaire}`, []);
  signaler();
}

/** Garde la lecture d'un chantier ; ce qui a changé dans ses plans s'ajoute à ce qui n'a pas encore été vu. */
export async function garderPage(qui: string, page: PageChantier) {
  const avant = await lireLecture<PageChantier>(qui, quoi(page.affaire.id));
  // Les listes « À emporter » pas relues (réseau coupé entre les deux) : celles déjà gardées restent.
  if (!page.listes && avant?.valeur.listes) page.listes = avant.valeur.listes;
  if (avant) {
    const neufs = comparerDocuments(avant.valeur.documents, page.documents);
    if (neufs.length) {
      const deja = (await changementsGardes(qui, page.affaire.id)).filter(
        (c) => !neufs.some((n) => n.nom === c.nom),
      );
      await garderLecture(qui, `chantier-change:${page.affaire.id}`, [...deja, ...neufs]);
    }
  }
  await garderLecture(qui, quoi(page.affaire.id), page);
}

/** La page avec ses listes « À emporter », quand la base les connaît (lot 2.36). */
export async function avecListes(acces: AccesChantier, page: PageChantier): Promise<PageChantier> {
  const listes = await acces.listes?.(page.affaire.id);
  return listes ? { ...page, listes } : page;
}

// ---------------------------------------------------------------- Préparer

export type EtatPrepa = { manquants: Manque[]; enCours: boolean };
const etats = new Map<string, EtatPrepa>();
const ecoutes = new Set<() => void>();
export const abonnerPrepa = (f: () => void) => {
  ecoutes.add(f);
  return () => void ecoutes.delete(f);
};
const signaler = () => ecoutes.forEach((f) => f());
export const etatPrepa = (qui: string, affaire: string) => etats.get(`${qui}|${affaire}`) ?? null;
const poser = (qui: string, affaire: string, e: EtatPrepa | null) => {
  if (e) etats.set(`${qui}|${affaire}`, e);
  else etats.delete(`${qui}|${affaire}`);
};

const premierJour = (p: PageChantier) =>
  p.etapes
    .flatMap((e) => e.mes_jours ?? [])
    .filter((j) => j >= p.aujourdhui)
    .sort()[0] ?? "9999";

let file: Promise<unknown> = Promise.resolve();
/** Une préparation à la fois : deux écrans ne téléchargent pas deux fois. */
export function preparer(
  acces: AccesChantier,
  proches: string[],
  place = PLACE_MAX,
): Promise<void> {
  const p = file.then(() => faire(acces, proches, place));
  file = p.catch(() => undefined);
  return p;
}

async function faire(acces: AccesChantier, proches: string[], place: number) {
  const { qui } = acces;
  await effacerPerimes();
  const autres = (await chantiersGardes(qui))
    .filter((p) => !proches.includes(p.affaire.id))
    .sort((a, b) => premierJour(a).localeCompare(premierJour(b)))
    .map((p) => p.affaire.id);
  const ordre = [...proches, ...autres];
  for (const a of ordre)
    poser(qui, a, { manquants: etats.get(`${qui}|${a}`)?.manquants ?? [], enCours: true });
  signaler();
  const pages: PageChantier[] = [];
  try {
    for (const affaire of ordre) {
      const r = await acces.lire(affaire);
      if (r.acces !== "ouvert") {
        // Retiré du planning, document éteint, interrupteur refermé : la copie s'efface tout de suite.
        await oublierChantier(qui, affaire);
        poser(qui, affaire, null);
        continue;
      }
      await garderPage(qui, await avecListes(acces, r));
      pages.push(r);
    }
  } catch (e) {
    for (const a of ordre) {
      const etat = etats.get(`${qui}|${a}`);
      if (etat) poser(qui, a, { ...etat, enCours: false });
    }
    signaler();
    throw e;
  }
  const gardes = await plansGardes(qui);
  const plan = choisirFichiers(
    pages.map((p) => ({ affaire: p.affaire.id, documents: p.documents })),
    gardes.map((f): Garde => ({ affaire: f.affaire, doc: f.doc ?? "", version: f.version ?? "" })),
    place,
  );
  // D'abord la place : les plans retirés, remplacés ou qui ne tiennent plus.
  for (const f of gardes)
    if (!plan.garder.has(cleFichier(f.affaire, f.doc ?? "", f.version ?? "")))
      await coffre()
        .effacer("fichiers", f.id)
        .catch(() => undefined);
  const manquants: Record<string, Manque[]> = structuredClone(plan.manquants);
  let coupe = false;
  for (const { affaire, doc } of plan.telecharger) {
    try {
      if (coupe) throw new Error("coupé");
      const blob = await acces.fichier(doc.id);
      const f: Fichier = {
        id: idFichier(qui, affaire, doc.id),
        qui,
        genre: "document",
        affaire,
        doc: doc.id,
        version: doc.version,
        mime: doc.mime,
        taille: blob.size,
        le: Date.now(),
        blob,
      };
      await coffre().ecrire("fichiers", f);
    } catch (e) {
      if ((e as { reseau?: boolean }).reseau) coupe = true;
      (manquants[affaire] ??= []).push({ id: doc.id, nom: doc.nom, raison: "reseau" });
    }
    signaler();
  }
  for (const p of pages)
    poser(qui, p.affaire.id, { manquants: manquants[p.affaire.id] ?? [], enCours: false });
  await balayerPlans();
  signaler();
}
