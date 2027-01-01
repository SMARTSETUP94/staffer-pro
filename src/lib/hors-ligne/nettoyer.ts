/**
 * Ce qui a le droit d'aller sur le téléphone : jamais un taux, un salaire, un montant, la raison d'une absence,
 * une adresse personnelle ni le portable d'un collègue. Et, relue plus tard, « aujourd'hui » vient du téléphone.
 */
import { ajouterJours, lundiDe } from "@/lib/dispos";
import type { JourEquipe, JourPerso, SemainePerso } from "@/lib/heures-equipe";
import type { MonPlanning } from "@/lib/mon-planning";

/** Un arrêt, ou toute autre raison, ne se range que comme « absent ». */
const RAISONS = new Set(["maladie", "autre"]);
const masquer = <T extends string | null | undefined>(code: T) => (code && RAISONS.has(code) ? "absent" : code);
const INTERDITS = /taux|salaire|montant|forfait|tarif|remuneration|telephone|mobile|portable|adresse_perso|motif_absence|matricule/i;

/** Filet : les lectures n'en contiennent pas ; si une base en ajoutait un, il ne serait pas rangé. */
function sansChampsInterdits<T>(x: T): T {
  if (Array.isArray(x)) return x.map(sansChampsInterdits) as T;
  if (x && typeof x === "object")
    return Object.fromEntries(
      Object.entries(x as Record<string, unknown>)
        .filter(([k]) => !INTERDITS.test(k))
        .map(([k, v]) => [k, sansChampsInterdits(v)]),
    ) as T;
  return x;
}

/** Ma semaine. Un jour où j'ai moi-même noté un arrêt reste lisible mais ne se change qu'avec du réseau. */
export type JourGarde = JourPerso & { masque?: boolean; vu?: string };
export function nettoyerSemaine(s: SemainePerso): SemainePerso {
  return sansChampsInterdits({
    ...s,
    jours: s.jours.map((j) => ({
      ...j,
      ...(j.lignes.some((l) => RAISONS.has(l.code ?? "")) ? { masque: true } : {}),
      lignes: j.lignes.map((l) => ({ ...l, code: masquer(l.code) })),
      prevu: j.prevu.map((p) => ({ ...p, code: masquer(p.code) })),
      ...(j.suivi ? { suivi: j.suivi.map((g) => ({ ...g, ou: g.ou === "arrêt maladie" ? "absence" : g.ou })) } : {}),
    })),
  });
}
export function nettoyerPlanning(p: MonPlanning): MonPlanning {
  return sansChampsInterdits({
    ...p,
    jours: p.jours.map((j) => (j.absence ? { ...j, absence: { ...j.absence, code: masquer(j.absence.code)! } } : j)),
  });
}
/** La journée d'une équipe : raisons remplacées par « Absent », renforts retirés (ils demandent du réseau). */
export function nettoyerJourEquipe(j: JourEquipe): JourEquipe {
  const { renforts: _r, ...reste } = j;
  return sansChampsInterdits({ ...reste, lignes: j.lignes.map((l) => ({ ...l, code: masquer(l.code) })) });
}

/** « Aujourd'hui » du téléphone, à l'heure de Paris : la copie date peut-être d'hier. */
export function semaineAujourdhui(s: SemainePerso, aujourdhui: string): SemainePerso {
  return {
    ...s,
    aujourdhui,
    jours: s.jours.map((j) => {
      const ferme = j.jour > aujourdhui || j.jour < ajouterJours(aujourdhui, -45) || (j.ferme && j.jour <= s.aujourdhui);
      return { ...j, ferme };
    }),
  };
}
/** La semaine à montrer quand on n'en demande pas une : celle d'aujourd'hui, au téléphone. */
export const semaineDe = (jour: string) => lundiDe(jour);

/** Un lundi sans réseau : la semaine lue comme « prochaine » devient celle-ci. */
export function planningAujourdhui(p: MonPlanning, aujourdhui: string): MonPlanning & { suiteNonLue?: boolean } {
  const lundi = lundiDe(aujourdhui);
  if (lundi <= p.du) return { ...p, aujourdhui };
  return { ...p, aujourdhui, du: lundi, suiteNonLue: true };
}
