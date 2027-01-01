/**
 * « Mes heures » et « Mon planning » avec une copie sur le téléphone. Interrupteur fermé : les appels passent tels quels.
 */
import type { AdaptateurHeures, Noter } from "@/components/heures/adaptateurs-heures";
import { ErreurHeures } from "@/components/heures/adaptateurs-heures";
import { ajouterJours, lundiDe } from "@/lib/dispos";
import { aujourdhuiParisIso, type AffaireRef, type ContextePerso, type SemainePerso } from "@/lib/heures-equipe";
import type { MonPlanning } from "@/lib/mon-planning";
import { effacerLectures, garderLecture, lireLecture } from "./coffre";
import { avecDelai, estPanne, sansReseau } from "./etat";
import { ecarterRefusee, noter, type Proprio } from "./envois";
import { signalerLecture } from "./bulletin";
import { nettoyerPlanning, nettoyerSemaine, planningAujourdhui, semaineAujourdhui } from "./nettoyer";

const PAS_LUE = "Pas de réseau : cette page n'a pas encore été lue sur ce téléphone.";
const horsLigne = (m = PAS_LUE) => Object.assign(new ErreurHeures(m), { reseau: true });

type Semaine = { prenom: string; semaine: SemainePerso };

export function adaptateurHorsLigne(
  base: AdaptateurHeures,
  proprio: Proprio,
  ouvert: () => Promise<boolean>,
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
  const garder = (r: Semaine) =>
    garderLecture(qui, `semaine:${r.semaine.lundi}`, { prenom: r.prenom, semaine: nettoyerSemaine(r.semaine) });

  return {
    ...base,
    proprio,
    charger: async (jour) => {
      if (!(await ouvert())) return base.charger(jour);
      const r = await reseau(() => base.charger(jour));
      if (r) {
        proprio.nom = r.prenom || proprio.nom;
        signalerLecture(null);
        await garder(r);
        // La semaine suivante aussi, pour le lundi matin.
        if (!jour) void base.charger(ajouterJours(r.semaine.lundi, 7)).then(garder, () => undefined);
        return r;
      }
      const aujourdhui = aujourdhuiParisIso();
      const copie = await lireLecture<Semaine>(qui, `semaine:${lundiDe(jour ?? aujourdhui)}`);
      if (!copie) throw horsLigne();
      signalerLecture({ quoi: "heures", le: new Date(copie.le).toISOString() });
      return { prenom: copie.valeur.prenom, semaine: semaineAujourdhui(copie.valeur.semaine, aujourdhui) };
    },
    chantiers: async (recherche) => {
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
    },
    contexte: async () => {
      if (!(await ouvert())) return base.contexte();
      const r = sansReseau() ? null : await avecDelai(base.contexte(), 8000).catch(() => null);
      if (r) await garderLecture(qui, "contexte", r);
      return r ?? (await lireLecture<ContextePerso>(qui, "contexte"))?.valeur ?? null;
    },
    planning: async () => {
      if (!(await ouvert())) return base.planning();
      const r = await reseau(() => base.planning());
      if (r) {
        signalerLecture(null);
        await garderLecture(qui, "planning", nettoyerPlanning(r));
        return r;
      }
      const copie = await lireLecture<MonPlanning>(qui, "planning");
      if (!copie) throw horsLigne();
      signalerLecture({ quoi: "planning", le: copie.valeur.lu_le });
      return planningAujourdhui(copie.valeur, aujourdhuiParisIso());
    },
    noter: async (jour, vu, saisie): Promise<Noter> => {
      if (!(await ouvert())) {
        const semaine = await base.envoyer(jour, saisie.lignes, saisie.repas, saisie.mot);
        await ecarterRefusee(proprio, `moi:${jour}`);
        return { etat: "envoye", semaine };
      }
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
