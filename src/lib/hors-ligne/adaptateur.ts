/**
 * « Mes heures » et « Mon planning » avec une copie sur le téléphone. Interrupteur fermé : les appels passent tels quels.
 */
import type { AdaptateurHeures, ApiRepond, Noter } from "@/components/heures/adaptateurs-heures";
import { ErreurHeures } from "@/components/heures/adaptateurs-heures";
import { ajouterJours, lundiDe } from "@/lib/dispos";
import {
  aujourdhuiParisIso,
  creneauxSeChevauchent,
  type AffaireRef,
  type ContextePerso,
  type SemainePerso,
} from "@/lib/heures-equipe";
import type { MonPlanning } from "@/lib/mon-planning";
import { effacerLectures, garderLecture, lireLecture } from "./coffre";
import { avecDelai, estPanne, sansReseau } from "./etat";
import { ecarterRefusee, fileDe, noter, signaler, synchroniser, type Proprio } from "./envois";
import { signatureBouge, type PageRepond } from "@/lib/planning-repond";
import { signalerLecture } from "./bulletin";
import { nettoyerPlanning, nettoyerSemaine, planningAujourdhui, semaineAujourdhui } from "./nettoyer";

const PAS_LUE = "Pas de réseau : cette page n'a pas encore été lue sur ce téléphone.";
const horsLigne = (m = PAS_LUE) => Object.assign(new ErreurHeures(m), { reseau: true });

type Semaine = { prenom: string; semaine: SemainePerso };
/** Une lecture gardée depuis moins de cinq minutes ne se refait pas d'avance : la base compte les appels. */
export const FRAICHEUR = 5 * 60_000;

export function adaptateurHorsLigne(
  base: AdaptateurHeures,
  proprio: Proprio,
  ouvert: () => Promise<boolean>,
  /** « Mon chantier » : une fois le planning gardé, préparer les chantiers proches. */
  apresPlanning?: () => Promise<void>,
): AdaptateurHeures {
  const qui = proprio.qui;
  /** Le réseau d'abord, quelques secondes ; sans réponse, la copie. Un refus de la base efface les copies. */
  async function reseau<T>(appel: () => Promise<T>): Promise<T | undefined> {
    if (sansReseau()) return undefined;
    try {
      return await avecDelai(appel(), 8000);
    } catch (e) {
      if (estPanne(e)) return undefined;
      if ((e as ErreurHeures).ferme) await effacerLectures({ qui });
      throw e;
    }
  }
  const garder = (r: Semaine) => {
    proprio.nom = r.prenom || proprio.nom;
    return garderLecture(qui, `semaine:${r.semaine.lundi}`, { prenom: r.prenom, semaine: nettoyerSemaine(r.semaine) });
  };

  /** Les lectures de l'écran encore en route : la lecture d'avance les attend pour ne pas les refaire. */
  const enRoute = new Set<Promise<unknown>>();
  function suivre<T>(p: Promise<T>): Promise<T> {
    enRoute.add(p);
    const fin = () => void enRoute.delete(p);
    p.then(fin, fin);
    return p;
  }
  /** Ce que lisent les autres onglets. Rien ne s'affiche : ni erreur, ni bandeau « lu à ». */
  async function lireDAvance() {
    await Promise.allSettled([...enRoute]);
    const lundi = lundiDe(aujourdhuiParisIso());
    const suivant = ajouterJours(lundi, 7);
    const lectures: [string, () => Promise<unknown>][] = [
      [`semaine:${lundi}`, () => base.charger().then(garder)],
      [`semaine:${suivant}`, () => base.charger(suivant).then(garder)],
      ["planning", async () => garderLecture(qui, "planning", nettoyerPlanning(await base.planning()))],
      ["chantiers", async () => garderLecture(qui, "chantiers", await base.chantiers())],
      [
        "contexte",
        async () => {
          const c = await base.contexte();
          if (c) await garderLecture(qui, "contexte", c);
        },
      ],
    ];
    for (const [quoi, lire] of lectures) {
      if (sansReseau()) return;
      const deja = await lireLecture(qui, quoi);
      if (deja && Date.now() - deja.le < FRAICHEUR) continue;
      try {
        await avecDelai(lire(), 8000);
      } catch (e) {
        if ((e as ErreurHeures).ferme) return effacerLectures({ qui });
        if (estPanne(e)) return;
      }
    }
  }
  /** Une fois par ouverture de page. */
  let davance: Promise<void> | null = null;

  /** Ce qui attend d'être envoyé n'est plus annoncé. */
  async function sansLesVus(p: PageRepond): Promise<PageRepond> {
    const attente = new Set(
      (await fileDe(proprio).liste()).flatMap((x) => (x.donnees.genre === "vu" ? x.donnees.changements.map(signatureBouge) : [])),
    );
    return attente.size ? { ...p, changements: p.changements.filter((c) => !attente.has(signatureBouge(c))) } : p;
  }
  const repond = base.repond;
  /** « Ton planning a bougé » se lit comme le planning ; « J'ai vu » passe par la file d'envoi. Le reste demande du réseau. */
  const repondGarde: ApiRepond | undefined = repond && {
    ...repond,
    lire: () => suivre((async () => {
      if (!(await ouvert())) return repond.lire();
      const r = await reseau(() => repond.lire());
      if (r) {
        await garderLecture(qui, "repond", r);
        return sansLesVus(r);
      }
      const copie = await lireLecture<PageRepond>(qui, "repond");
      if (!copie) throw horsLigne();
      return sansLesVus(copie.valeur);
    })()),
    vu: async (changements) => {
      if (!(await ouvert())) return repond.vu(changements);
      try {
        await fileDe(proprio).ajouter({ type: "vu", cible: "planning", donnees: { genre: "vu", jour: aujourdhuiParisIso(), changements } });
      } catch {
        return repond.vu(changements);
      }
      signaler();
      await synchroniser({ maintenant: true }).catch(() => undefined);
      return null;
    },
  };

  return {
    ...base,
    ...(repondGarde ? { repond: repondGarde } : {}),
    proprio,
    garderDAvance: async () => {
      if (davance || sansReseau() || !(await ouvert())) return;
      await (davance ??= lireDAvance().catch(() => undefined));
      void apresPlanning?.();
    },
    charger: (jour) => suivre((async () => {
      if (!(await ouvert())) return base.charger(jour);
      const r = await reseau(() => base.charger(jour));
      if (r) {
        signalerLecture(null);
        await garder(r);
        // La semaine suivante aussi, pour le lundi matin.
        if (!jour) void suivre(base.charger(ajouterJours(r.semaine.lundi, 7)).then(garder)).catch(() => undefined);
        return r;
      }
      const aujourdhui = aujourdhuiParisIso();
      const copie = await lireLecture<Semaine>(qui, `semaine:${lundiDe(jour ?? aujourdhui)}`);
      if (!copie) throw horsLigne();
      signalerLecture({ quoi: "heures", le: new Date(copie.le).toISOString() });
      return { prenom: copie.valeur.prenom, semaine: semaineAujourdhui(copie.valeur.semaine, aujourdhui) };
    })()),
    chantiers: (recherche) => suivre((async () => {
      if (!(await ouvert())) return base.chantiers(recherche);
      const r = await reseau(() => base.chantiers(recherche));
      if (r) {
        if (!recherche) await garderLecture(qui, "chantiers", r);
        return r;
      }
      const copie = await lireLecture<AffaireRef[]>(qui, "chantiers");
      if (!copie) throw horsLigne("Pas de réseau : la liste des chantiers n'a pas été lue sur ce téléphone.");
      const t = (recherche ?? "").trim().toLowerCase();
      return copie.valeur.filter((a) => !t || `${a.numero} ${a.nom}`.toLowerCase().includes(t));
    })()),
    contexte: () => suivre((async () => {
      if (!(await ouvert())) return base.contexte();
      const r = sansReseau() ? null : await avecDelai(base.contexte(), 8000).catch(() => null);
      if (r) await garderLecture(qui, "contexte", r);
      return r ?? (await lireLecture<ContextePerso>(qui, "contexte"))?.valeur ?? null;
    })()),
    planning: () => suivre((async () => {
      if (!(await ouvert())) return base.planning();
      const r = await reseau(() => base.planning());
      if (r) {
        signalerLecture(null);
        await garderLecture(qui, "planning", nettoyerPlanning(r));
        void apresPlanning?.();
        return r;
      }
      const copie = await lireLecture<MonPlanning>(qui, "planning");
      if (!copie) throw horsLigne();
      signalerLecture({ quoi: "planning", le: copie.valeur.lu_le });
      return planningAujourdhui(copie.valeur, aujourdhuiParisIso());
    })()),
    noter: async (jour, vu, saisie): Promise<Noter> => {
      if (!(await ouvert())) {
        const semaine = await base.envoyer(jour, saisie.lignes, saisie.repas, saisie.mot);
        await ecarterRefusee(proprio, `moi:${jour}`);
        return { etat: "envoye", semaine };
      }
      // Sans réseau, la base ne pourrait le dire qu'au retour : le téléphone le dit tout de suite et ne garde rien.
      if (creneauxSeChevauchent(saisie.lignes) && !(await reseau(() => base.charger(jour))))
        return { etat: "refus", raison: "Deux créneaux se chevauchent", ici: true };
      const r = await noter(proprio, `moi:${jour}`, { genre: "moi", jour, ...saisie }, vu ?? 0);
      if (r.etat === "impossible" && !sansReseau())
        // Le téléphone ne sait pas garder : la saisie part directement, comme sans le hors ligne.
        return { etat: "envoye", semaine: await base.envoyer(jour, saisie.lignes, saisie.repas, saisie.mot) };
      if (r.etat !== "envoye") return r;
      const semaine = (r.reponse?.["semaine"] as SemainePerso | undefined) ?? (await base.charger(jour)).semaine;
      const deja = await lireLecture<Semaine>(qui, `semaine:${semaine.lundi}`);
      await garder({ prenom: deja?.valeur.prenom ?? proprio.nom, semaine });
      return { etat: "envoye", semaine };
    },
  };
}
