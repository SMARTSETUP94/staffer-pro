/**
 * « Mes heures » : la journée déjà remplie avec le prévu, des réglages au quart d'heure, un seul bouton pour envoyer.
 * Partagé entre /dispos (jeton du téléphone) et /mes-heures (compte). Toutes les règles sont en base.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { ajouterJours, JOURS_COURT, lundiDe } from "@/lib/dispos";
import {
  aRetenir,
  brouillonDuJour,
  calculHeures,
  CODES,
  codeAvecHoraires,
  decaler,
  duAu,
  duree,
  etatJourPerso,
  heureTexte,
  horaires,
  jourCourt,
  jourLong,
  joursManquants,
  LIBELLE_ETAT,
  ligneNeuve,
  lignesAEnvoyer,
  marquerAttendus,
  nomCode,
  nomJour,
  pauseTexte,
  PAUSES,
  phraseDerniere,
  phraseSuivi,
  pluriel,
  QUARTS,
  repasPossible,
  totauxBrouillon,
  type AffaireRef,
  type Brouillon,
  type ContextePerso,
  type DerniereJournee,
  type EtatJour,
  type JourPerso,
  type LigneBrouillon,
  type SemainePerso,
} from "@/lib/heures-equipe";
import {
  horaireMission,
  insecable,
  nomChantier,
  prochaineJournee,
  quand,
  titreMission,
  type JourPlanning,
} from "@/lib/mon-planning";
import { abonnerJour, abonnerRetrait, lectureCourante } from "@/lib/hors-ligne/bulletin";
import { jamaisOuvert, sansReseau } from "@/lib/hors-ligne/etat";
import { abonner, fileDe, quandConfirme, type ElementEnvoi } from "@/lib/hors-ligne/envois";
import type { AdaptateurHeures } from "./adaptateurs-heures";

const CARTE = "rounded-xl border border-su-filet bg-su-carte px-4 py-3.5";
const BOUTON =
  "min-h-[48px] rounded-[10px] border border-su-filet bg-su-carte px-4 text-[15px] font-semibold text-su-texte focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-su-bleu";
const LIEN =
  "min-h-[44px] text-[15px] font-medium text-su-second underline focus-visible:outline-2 focus-visible:outline-su-bleu";
const TITRE = "font-sora text-2xl font-semibold leading-tight";

type Vue = "jour" | "semaine" | "choix" | "absence" | "envoye" | "garde";
const GARDE = "Gardé sur ce téléphone, pas encore envoyé";
const NON_CONFIRME = "Envoi non confirmé, il repartira";
const dire = (x: ElementEnvoi) =>
  x.etat === "refuse"
    ? `Refusé : ${x.raison}`
    : x.etat === "conflit"
      ? "Quelqu'un a changé cette journée : choisissez dans « saisies à envoyer »."
      : x.essais
        ? NON_CONFIRME
        : GARDE;
/** Le rappel au navigateur : ne pas recharger la page pendant une saisie. */
const saisieEnCours = (v: boolean) => {
  (window as unknown as { __staffingSaisie?: boolean }).__staffingSaisie = v;
};
/** Un jour dont la copie ne montre pas tout (un arrêt noté) ne se change qu'avec du réseau. */
const masque = (j: JourPerso) => !!(j as JourPerso & { masque?: boolean }).masque;

const empreinte = (j: JourPerso) =>
  JSON.stringify([j.envoye_le, j.lignes.map((l) => [l.id, l.statut, l.debut, l.fin, l.pause])]);
const titreLigne = (l: { affaire: AffaireRef | null; code: string | null }) =>
  l.affaire ? `${l.affaire.numero} ${l.affaire.nom}` : nomCode(l.code);
const estFige = (j: JourPerso) =>
  j.ferme || masque(j) || (j.lignes.length > 0 && j.lignes.every((l) => l.statut === "valide"));
const COULEUR_ETAT: Record<EtatJour, string> = {
  valide: "text-emerald-700",
  change: "text-su-profond",
  envoye: "text-su-profond",
  manque: "text-su-orange",
  revoir: "text-su-orange",
  auj: "text-su-second",
  "": "text-su-second",
};

export function MesHeures({
  adaptateur,
  rappelDispos,
  allerPlanning,
  avecPiedFixe = true,
  ouvrirChantier,
}: {
  adaptateur: AdaptateurHeures;
  /** Sur /dispos seulement : les dispos de la semaine prochaine ne sont pas données. */
  rappelDispos?: { limite: string; aller: () => void } | null;
  /** Ouvre « Mon planning », à côté. */
  allerPlanning?: () => void;
  avecPiedFixe?: boolean;
  /** « Mon chantier » ouvert : sur l'étape du jour. */
  ouvrirChantier?: (affaire: string) => void;
}) {
  const [prenom, setPrenom] = useState("");
  const [semaine, setSemaine] = useState<SemainePerso | null>(null);
  const [jour, setJour] = useState<string | null>(null);
  const [vue, setVue] = useState<Vue>("jour");
  const [brouillon, setBrouillon] = useState<Brouillon | null>(null);
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [charge, setCharge] = useState(true);
  const [envoi, setEnvoi] = useState(false);
  const [contexte, setContexte] = useState<ContextePerso | null>(null);
  const [derniere, setDerniere] = useState<DerniereJournee | null>(null);
  /** La prochaine journée prévue, lue au planning une fois les heures parties. */
  const [suite, setSuite] = useState<{ jour: JourPlanning; quand: string } | null>(null);
  const adRef = useRef(adaptateur);
  adRef.current = adaptateur;
  /** Les saisies gardées sur le téléphone, jour par jour (hors ligne seulement). */
  const [attente, setAttente] = useState<Record<string, ElementEnvoi>>({});
  const attenteRef = useRef(attente);
  const lireAttente = useCallback(async () => {
    const p = adRef.current.proprio;
    if (!p || jamaisOuvert()) return;
    const liste = await fileDe(p).liste().catch(() => []);
    const par: Record<string, ElementEnvoi> = {};
    for (const x of liste) if (x.donnees.genre === "moi") par[x.donnees.jour] = x;
    attenteRef.current = par;
    setAttente(par);
  }, []);
  useEffect(() => abonner(() => void lireAttente()), [lireAttente]);
  const lireLeContexte = useCallback(async () => {
    const c = await adRef.current.contexte();
    if (c) setContexte(c);
  }, []);
  useEffect(() => {
    void lireLeContexte();
    try {
      setDerniere(
        JSON.parse(
          localStorage.getItem(`heures-derniere:${adRef.current.cle}`) ?? "null",
        ) as DerniereJournee | null,
      );
    } catch {
      setDerniere(null);
    }
  }, [lireLeContexte, adaptateur.cle]);

  const cleStockage = useCallback((d: string) => `heures-brouillon:${adRef.current.cle}:${d}`, []);
  const ouvrirJour = useCallback(
    (s: SemainePerso, d: string) => {
      const j = s.jours.find((x) => x.jour === d);
      if (!j) return;
      let b = brouillonDuJour(j);
      try {
        const garde = JSON.parse(sessionStorage.getItem(cleStockage(d)) ?? "null") as {
          e: string;
          b: Brouillon;
        } | null;
        if (garde && garde.e === empreinte(j) && !estFige(j)) b = garde.b;
      } catch {
        /* stockage indisponible */
      }
      // Ce qui attend sur le téléphone est ce que la personne a noté en dernier.
      const x = attenteRef.current[d];
      if (x?.donnees.genre === "moi") b = x.donnees.brouillon;
      saisieEnCours(false);
      setJour(d);
      setBrouillon(b);
      setOuverte(null);
      setErreur(null);
    },
    [cleStockage],
  );

  const charger = useCallback(
    async (cible?: string) => {
      setCharge(true);
      setErreur(null);
      try {
        const r = await adRef.current.charger(cible);
        await lireAttente();
        setPrenom(r.prenom);
        setSemaine(r.semaine);
        const d =
          cible && r.semaine.jours.some((x) => x.jour === cible)
            ? cible
            : r.semaine.jours.some((x) => x.jour === r.semaine.aujourdhui)
              ? r.semaine.aujourdhui
              : r.semaine.lundi;
        ouvrirJour(r.semaine, d);
      } catch (e) {
        setErreur((e as Error).message);
      } finally {
        setCharge(false);
      }
    },
    [ouvrirJour, lireAttente],
  );
  useEffect(() => {
    void charger();
  }, [charger, adaptateur.cle]);
  // Une saisie partie en arrière-plan : la journée se relit dans Staffing.
  const jourRef = useRef(jour);
  jourRef.current = jour;
  useEffect(
    () =>
      quandConfirme((c) => {
        if (c.qui === adRef.current.proprio?.qui && c.donnees.genre === "moi")
          void charger(jourRef.current ?? c.donnees.jour);
      }),
    [charger],
  );

  // L'écran affiché, le téléphone garde aussi ce que liront les autres onglets.
  const affiche = !!semaine;
  useEffect(() => {
    if (affiche) void adaptateur.garderDAvance?.();
  }, [affiche, adaptateur]);

  // « Abandonner » : la journée à l'écran revient à ce que Staffing connaît, puis la semaine se relit.
  const semaineRef = useRef(semaine);
  semaineRef.current = semaine;
  useEffect(
    () =>
      abonnerRetrait((genre, d) => {
        if (genre !== "moi") return;
        void lireAttente().then(() => {
          const s = semaineRef.current;
          if (!s?.jours.some((x) => x.jour === d)) return;
          const montre = jourRef.current ?? d;
          if (montre === d) {
            ouvrirJour(s, d);
            setVue((v) => (v === "garde" ? "jour" : v));
          }
          if (!sansReseau()) void charger(montre);
        });
      }),
    [lireAttente, ouvrirJour, charger],
  );

  // Le réseau revient sur une page qui montre une copie : elle se relit.
  useEffect(() => {
    const retour = () => {
      if (lectureCourante())
        void charger(jourRef.current ?? undefined).then(() => adRef.current.garderDAvance?.());
    };
    window.addEventListener("online", retour);
    return () => window.removeEventListener("online", retour);
  }, [charger]);
  const bloquee = jour ? attente[jour]?.etat : undefined;
  // Gardée puis refusée (ou changée par un autre) entre-temps : retour à la journée, qui le dit.
  useEffect(() => {
    if (bloquee === "refuse" || bloquee === "conflit") setVue((v) => (v === "garde" ? "jour" : v));
  }, [bloquee]);

  const oublis = contexte?.manques ?? [];
  const vueSemaine = semaine ? marquerAttendus(semaine, oublis) : null;
  const courant = vueSemaine?.jours.find((x) => x.jour === jour) ?? null;
  const enAttente = courant ? attente[courant.jour] : undefined;
  const dejaGarde =
    enAttente?.donnees.genre === "moi" &&
    (enAttente.etat === "attente" || enAttente.etat === "envoi") &&
    JSON.stringify(brouillon) === JSON.stringify(enAttente.donnees.brouillon);
  // Déjà envoyée et rien de changé depuis : le bouton le dit, il ne demande pas de recommencer.
  const dejaEnvoye =
    !!courant?.envoye_le &&
    !!brouillon &&
    courant.lignes.length > 0 &&
    courant.lignes.every((l) => l.statut !== "rejete") &&
    JSON.stringify(brouillon) === JSON.stringify(brouillonDuJour(courant));
  const modifier = (f: (b: Brouillon) => Brouillon) => {
    if (!brouillon || !courant) return;
    const b = f(brouillon);
    saisieEnCours(true);
    setBrouillon(b);
    try {
      sessionStorage.setItem(
        cleStockage(courant.jour),
        JSON.stringify({ e: empreinte(courant), b }),
      );
    } catch {
      /* ignore */
    }
  };
  const changer = (cle: string, f: (l: LigneBrouillon) => LigneBrouillon) =>
    modifier((b) => ({ ...b, lignes: b.lignes.map((l) => (l.cle === cle ? f(l) : l)) }));

  const ajouter = (choix: { affaire?: AffaireRef; code?: string }) => {
    const cle = `ajout-${Date.now()}`;
    modifier((b) => {
      // « Je n'ai pas travaillé » ne va avec aucune autre ligne.
      const restent =
        choix.code === "non_travaille"
          ? b.lignes.filter((l) => l.statut === "valide")
          : b.lignes.filter(
              (l) =>
                l.code !== "non_travaille" &&
                // La raison donnée remplace le simple « Absent ».
                !(l.code === "absent" && !!choix.code && !codeAvecHoraires(choix.code)),
            );
      // La nouvelle ligne commence où la dernière finit.
      const fin = restent.filter((l) => l.debut && l.fin).at(-1)?.fin;
      return { ...b, lignes: [...restent, ligneNeuve(cle, choix, fin, contexte?.lieu)] };
    });
    setOuverte(!choix.code || CODES.find((c) => c.code === choix.code)?.horaires ? cle : null);
    setVue("jour");
  };

  const reprendre = () => {
    if (!derniere) return;
    const t = Date.now();
    modifier((b) => ({
      ...b,
      lignes: derniere.lignes.map((l, i) => ({ ...l, cle: `ajout-${t}-${i}` })),
    }));
  };

  const lireLaSuite = async () => {
    try {
      const p = await adRef.current.planning();
      const j = prochaineJournee(p, p.aujourdhui);
      setSuite(j ? { jour: j, quand: quand(j.jour, p.aujourdhui) } : null);
    } catch {
      // Rien de grave : les heures sont parties, le planning a sa page.
      setSuite(null);
    }
  };

  const envoyer = async () => {
    if (!brouillon || !courant) return;
    setEnvoi(true);
    setErreur(null);
    try {
      const saisie = {
        lignes: lignesAEnvoyer(brouillon),
        repas: repasPossible(brouillon) && brouillon.repas,
        mot: brouillon.mot.trim(),
      };
      let s: SemainePerso;
      if (adRef.current.noter) {
        const vu = (courant as JourPerso & { vu?: string }).vu;
        const r = await adRef.current.noter(courant.jour, vu, { ...saisie, brouillon });
        if (r.etat !== "envoye") {
          await lireAttente();
          if (r.etat === "garde") {
            saisieEnCours(false);
            try {
              sessionStorage.removeItem(cleStockage(courant.jour));
            } catch {
              /* ignore */
            }
            setVue("garde");
            window.scrollTo(0, 0);
          } else if (r.etat === "impossible")
            setErreur("Ce téléphone n'a pas pu garder la saisie. Elle reste à l'écran.");
          // Refus ou deux versions : la journée le dit elle-même, en tête. Refusée par le téléphone : rien n'attend,
          // la phrase s'affiche ici et la saisie reste à l'écran.
          else {
            if (r.etat === "refus" && r.ici) setErreur(r.raison);
            window.scrollTo(0, 0);
          }
          return;
        }
        await lireAttente();
        s = r.semaine;
      } else s = await adRef.current.envoyer(courant.jour, saisie.lignes, saisie.repas, saisie.mot);
      saisieEnCours(false);
      const d = aRetenir(courant.jour, brouillon);
      try {
        sessionStorage.removeItem(cleStockage(courant.jour));
        if (d) localStorage.setItem(`heures-derniere:${adRef.current.cle}`, JSON.stringify(d));
      } catch {
        /* ignore */
      }
      if (d) setDerniere(d);
      setSemaine(s);
      setContexte((c) => (c ? { ...c, manques: c.manques.filter((x) => x !== courant.jour) } : c));
      void lireLeContexte();
      const j = s.jours.find((x) => x.jour === courant.jour);
      if (j) setBrouillon(brouillonDuJour(j));
      setVue("envoye");
      void lireLaSuite();
      window.scrollTo(0, 0);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setEnvoi(false);
    }
  };

  const allerAu = (d: string) => {
    if (semaine) {
      ouvrirJour(semaine, d);
      setVue("jour");
      window.scrollTo(0, 0);
    }
  };

  /** Un jour d'une autre semaine se relit d'abord. */
  const completer = async (d: string) => {
    if (semaine?.jours.some((x) => x.jour === d)) return allerAu(d);
    await charger(d);
    setVue("jour");
    window.scrollTo(0, 0);
  };
  const completerRef = useRef(completer);
  completerRef.current = completer;
  useEffect(() => abonnerJour((d) => void completerRef.current(d)), []);

  if (!semaine || !vueSemaine || !brouillon || !courant) {
    return (
      <div className="py-10">
        {charge ? (
          <div className="flex justify-center">
            <Loader2
              className="h-6 w-6 animate-spin text-su-second"
              aria-label="Chargement de vos heures"
            />
          </div>
        ) : (
          <div className={`${CARTE} space-y-3`} role="alert">
            <p>{erreur ?? "Lecture des heures impossible."}</p>
            <button type="button" className={BOUTON} onClick={() => void charger()}>
              Réessayer
            </button>
          </div>
        )}
      </div>
    );
  }

  const fige = estFige(courant);
  // « Absent », noté par un chef ou la RH, ne se renvoie pas : il n'y a peut-être rien à envoyer.
  const rienAEnvoyer = !lignesAEnvoyer(brouillon).length;
  const tot = totauxBrouillon(brouillon);
  const rejet = courant.lignes.find((l) => l.statut === "rejete");
  const valideur = courant.lignes.find((l) => l.chef)?.chef;
  const toutValide =
    courant.lignes.length > 0 && courant.lignes.every((l) => l.statut === "valide");
  const autresOublis = oublis.filter((d) => d !== courant.jour);
  const lieux = [
    ["atelier", "À l'atelier"],
    ["terrain", "Sur place"],
    ...(contexte?.lieu === "bureau" ? [["bureau", "Au bureau"]] : []),
  ] as ["atelier" | "terrain" | "bureau", string][];

  return (
    <div className="space-y-3.5 text-su-texte">
      {erreur && (
        <p
          role="alert"
          className="rounded-xl border border-su-orange bg-su-carte px-4 py-3 text-[15px]"
        >
          {erreur}
        </p>
      )}

      {vue === "jour" && (
        <>
          <div className="flex items-baseline justify-between gap-3">
            <h1 className={TITRE}>Bonjour {prenom}</h1>
            <button
              type="button"
              className="min-h-[44px] text-[15px] font-medium text-su-profond underline"
              onClick={() => setVue("semaine")}
            >
              Ma semaine
            </button>
          </div>
          <div role="group" aria-label="Les jours de la semaine" className="grid grid-cols-7 gap-1">
            {vueSemaine.jours.map((j, i) => {
              const etat = etatJourPerso(j, semaine.aujourdhui);
              const on = j.jour === courant.jour;
              return (
                <button
                  key={j.jour}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${jourLong(j.jour)}${etat ? `, ${LIBELLE_ETAT[etat]}` : ""}`}
                  onClick={() => ouvrirJour(semaine, j.jour)}
                  className={`flex min-h-[64px] min-w-0 flex-col items-center justify-center rounded-[10px] border ${on ? "border-su-bleu bg-su-bleu text-su-carte" : "border-su-filet bg-su-carte"}`}
                >
                  <span className="text-xs">{JOURS_COURT[i]}</span>
                  <span className="text-[17px] font-semibold leading-tight">
                    {Number(j.jour.slice(8))}
                  </span>
                  <span
                    className={`text-[10px] font-semibold ${on ? "text-su-carte" : COULEUR_ETAT[etat]}`}
                  >
                    {LIBELLE_ETAT[etat] || "\u00a0"}
                  </span>
                </button>
              );
            })}
          </div>
          {autresOublis.length > 0 && (
            <section
              aria-label="Jours sans heures"
              className="flex items-center justify-between gap-3 rounded-xl border border-su-orange bg-su-carte px-4 py-2.5"
            >
              <span className="min-w-0 text-[15px]">
                <strong className="font-semibold">
                  {pluriel(autresOublis.length, "jour")} sans heures
                </strong>
                <span className="block text-sm text-su-second">
                  {autresOublis.slice(0, 3).map(jourCourt).join(", ")}
                  {autresOublis.length > 3 ? "…" : ""}
                </span>
              </span>
              <button
                type="button"
                className={`${BOUTON} flex-none`}
                onClick={() => void completer(autresOublis[0]!)}
              >
                Compléter
              </button>
            </section>
          )}
          <h2 className="pt-0.5 font-sora text-lg font-semibold">{jourLong(courant.jour)}</h2>
          {rejet && (
            <p className="rounded-xl border border-su-orange bg-su-carte px-4 py-3 text-[15px]">
              <strong>Votre chef demande une correction.</strong> {rejet.motif}
            </p>
          )}
          {toutValide && (
            <p className="rounded-xl border border-su-filet bg-su-carte px-4 py-3 text-[15px]">
              Validé{valideur ? ` par ${valideur}` : ""}. Une erreur ? Voyez avec votre chef.
            </p>
          )}
          {courant.suivi?.length ? (
            <section
              aria-label="Ce qui a été changé"
              className="space-y-1.5 rounded-xl border border-su-bleu bg-su-carte px-4 py-3 text-[15px]"
            >
              {courant.suivi.map((s, i) => (
                <p key={i}>
                  {phraseSuivi(s)}
                  {s.motif && <span className="block text-su-second">« {s.motif} »</span>}
                </p>
              ))}
            </section>
          ) : null}
          {enAttente && (
            <p
              role={bloquee === "refuse" || bloquee === "conflit" ? "alert" : "status"}
              className={`rounded-xl border bg-su-carte px-4 py-3 text-[15px] font-medium ${bloquee === "refuse" || bloquee === "conflit" ? "border-su-orange text-su-orange" : "border-su-bleu"}`}
            >
              {dire(enAttente)}
            </p>
          )}
          {masque(courant) && (
            <p className="rounded-xl border border-su-filet bg-su-carte px-4 py-3 text-[15px]">
              Une absence est notée ce jour-là. Pour la changer, il faut du réseau.
            </p>
          )}
          {!toutValide && courant.ferme && (
            <p className="rounded-xl border border-su-filet bg-su-carte px-4 py-3 text-[15px]">
              {courant.jour > semaine.aujourdhui
                ? "Cette journée n'est pas encore passée."
                : "Cette journée est fermée. Voyez avec la RH."}
            </p>
          )}

          {brouillon.lignes.map((l) => {
            const c = calculHeures(l.debut, l.fin, l.pause);
            const lectureSeule = fige || l.statut === "valide";
            const sous = [
              l.etape,
              l.lieu && l.affaire
                ? l.lieu === "atelier"
                  ? "à l'atelier"
                  : l.lieu === "terrain"
                    ? "sur place"
                    : "au bureau"
                : null,
              l.chef ? `chef : ${l.chef}` : null,
            ]
              .filter(Boolean)
              .join(" · ");
            const nom = titreLigne(l);
            return (
              <section key={l.cle} aria-label={nom} className={`${CARTE} space-y-2.5`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <strong className="block text-[17px] font-semibold">{nom}</strong>
                    {sous && <span className="block text-[15px] text-su-second">{sous}</span>}
                    {l.statut === "valide" && (
                      <span className="block text-sm font-semibold text-emerald-700">Validé</span>
                    )}
                  </div>
                  {l.debut && (
                    <span className="whitespace-nowrap font-sora text-2xl font-semibold leading-none">
                      {duree(c.total)}
                    </span>
                  )}
                </div>
                {ouverte !== l.cle && (
                  <div className="flex items-center justify-between gap-3">
                    <span>
                      {l.debut
                        ? horaires(l.debut, l.fin, l.pause)
                        : l.code === "absent"
                          ? "Déjà noté, rien à envoyer."
                          : "Journée sans horaire"}
                      {l.sur === false && (
                        <span className="block text-sm text-su-second">
                          Horaire supposé : à vérifier.
                        </span>
                      )}
                    </span>
                    {!lectureSeule &&
                      (l.debut ? (
                        <button
                          type="button"
                          className={BOUTON}
                          aria-label={`Changer ${nom}`}
                          onClick={() => setOuverte(l.cle)}
                        >
                          Changer
                        </button>
                      ) : l.code === "absent" ? (
                        <button
                          type="button"
                          className={`${BOUTON} flex-none`}
                          onClick={() => setVue("absence")}
                        >
                          Dire pourquoi
                        </button>
                      ) : (
                        <button
                          type="button"
                          className={LIEN}
                          aria-label={`Retirer ${nom}`}
                          onClick={() =>
                            modifier((b) => ({
                              ...b,
                              lignes: b.lignes.filter((x) => x.cle !== l.cle),
                            }))
                          }
                        >
                          Retirer
                        </button>
                      ))}
                  </div>
                )}
                {ouverte === l.cle && l.debut && l.fin && !lectureSeule && (
                  <div className="space-y-2">
                    {(
                      [
                        ["Début", "debut"],
                        ["Fin", "fin"],
                        ["Pause", "pause"],
                      ] as const
                    ).map(([libelle, champ]) => {
                      const poser = (v: string) =>
                        changer(l.cle, (x) => ({
                          ...x,
                          [champ]: champ === "pause" ? Number(v) : v,
                          sur: undefined,
                        }));
                      const regler = (q: number) =>
                        changer(l.cle, (x) =>
                          champ === "pause"
                            ? {
                                ...x,
                                pause: Math.min(300, Math.max(0, x.pause + 15 * q)),
                                sur: undefined,
                              }
                            : { ...x, [champ]: decaler(x[champ]!, q), sur: undefined },
                        );
                      return (
                        <div key={champ} className="flex items-center gap-2">
                          <span className="flex-1 font-medium">{libelle}</span>
                          <button
                            type="button"
                            aria-label={`${libelle} : un quart d'heure de moins`}
                            onClick={() => regler(-1)}
                            className={`${BOUTON} h-12 w-12 px-0 text-[22px]`}
                          >
                            −
                          </button>
                          {/* Toucher l'heure ouvre la roulette du téléphone : pas besoin de vingt appuis. */}
                          <select
                            aria-label={libelle}
                            value={champ === "pause" ? l.pause : l[champ]!}
                            onChange={(e) => poser(e.target.value)}
                            className="h-12 w-[92px] cursor-pointer appearance-none rounded-xl bg-transparent text-center text-lg font-semibold tabular-nums underline decoration-dotted decoration-1 underline-offset-4 [text-align-last:center] focus-visible:outline-2 focus-visible:outline-offset-2"
                          >
                            {champ === "pause"
                              ? (PAUSES.includes(l.pause) ? PAUSES : [l.pause, ...PAUSES]).map(
                                  (p) => (
                                    <option key={p} value={p}>
                                      {pauseTexte(p)}
                                    </option>
                                  ),
                                )
                              : (QUARTS.includes(l[champ]!) ? QUARTS : [l[champ]!, ...QUARTS]).map(
                                  (q) => (
                                    <option key={q} value={q}>
                                      {heureTexte(q)}
                                    </option>
                                  ),
                                )}
                          </select>
                          <button
                            type="button"
                            aria-label={`${libelle} : un quart d'heure de plus`}
                            onClick={() => regler(1)}
                            className={`${BOUTON} h-12 w-12 px-0 text-[22px]`}
                          >
                            +
                          </button>
                        </div>
                      );
                    })}
                    {l.ajoutee && l.affaire && (
                      <div role="group" aria-label="Lieu" className="flex gap-2">
                        {lieux.map(([v, libelle]) => (
                          <button
                            key={v}
                            type="button"
                            aria-pressed={l.lieu === v}
                            onClick={() => changer(l.cle, (x) => ({ ...x, lieu: v }))}
                            className={`${BOUTON} flex-1 px-2 ${l.lieu === v ? "border-su-bleu bg-su-bleu text-su-carte" : ""}`}
                          >
                            {libelle}
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="flex justify-between gap-3">
                      <button
                        type="button"
                        className={LIEN}
                        onClick={() =>
                          modifier((b) => ({
                            ...b,
                            lignes: b.lignes.filter((x) => x.cle !== l.cle),
                          }))
                        }
                      >
                        Retirer
                      </button>
                      <button
                        type="button"
                        className={`${BOUTON} border-su-bleu text-su-profond`}
                        onClick={() => setOuverte(null)}
                      >
                        C'est bon
                      </button>
                    </div>
                  </div>
                )}
                {ouvrirChantier && l.affaire && courant.jour === semaine.aujourdhui && (
                  <button
                    type="button"
                    className={`${BOUTON} w-full border-su-bleu text-su-profond`}
                    onClick={() => ouvrirChantier(l.affaire!.id)}
                  >
                    Plans et consignes
                  </button>
                )}
                {c.nuit > 0 && (
                  <span className="block text-sm font-medium text-su-profond">
                    Dont {duree(c.nuit)} de nuit, compté tout seul
                  </span>
                )}
                {l.code === "absent" && !lectureSeule && (
                  <span className="block text-[15px] text-su-second">
                    Un arrêt maladie n'est lu que par la RH et la direction.
                  </span>
                )}
                {l.code === "maladie" && (
                  <span className="block text-[15px] text-su-second">
                    Envoyez votre arrêt de travail à la RH sous 48 heures.
                  </span>
                )}
              </section>
            );
          })}

          {brouillon.lignes.length === 0 && !fige && (
            <p className="text-su-second">
              Rien n'est prévu au planning ce jour-là. Ajoutez le chantier où vous étiez.
            </p>
          )}
          {brouillon.lignes.length === 0 && !fige && derniere && derniere.jour !== courant.jour && (
            <button
              type="button"
              className={`${BOUTON} w-full border-su-bleu py-2 text-left text-su-profond`}
              onClick={reprendre}
            >
              Comme {phraseDerniere(derniere)}
            </button>
          )}
          {brouillon.lignes.length === 0 && fige && (
            <p className="text-su-second">Aucune heure ce jour-là.</p>
          )}

          {!fige && (
            <>
              <div className="flex gap-2">
                <button
                  type="button"
                  className={`${BOUTON} flex-1 font-medium`}
                  onClick={() => setVue("choix")}
                >
                  Autre chantier
                </button>
                <button
                  type="button"
                  className={`${BOUTON} flex-1 font-medium`}
                  onClick={() => setVue("absence")}
                >
                  Pas sur un chantier
                </button>
              </div>
              {!rienAEnvoyer && (
                <section className={`${CARTE} py-1.5`}>
                  <label className="flex min-h-[56px] items-center gap-3">
                    <input
                      type="checkbox"
                      className="h-6 w-6 flex-none accent-su-bleu"
                      checked={repasPossible(brouillon) && brouillon.repas}
                      disabled={!repasPossible(brouillon)}
                      onChange={(e) => modifier((b) => ({ ...b, repas: e.target.checked }))}
                    />
                    <span className="flex flex-col">
                      <span className="font-medium">Pas de repas fourni sur place</span>
                      <span className="text-sm text-su-second">
                        {repasPossible(brouillon)
                          ? "Cochez si vous avez payé votre repas."
                          : "Possible à partir de 7 h de travail, hors nuit."}
                      </span>
                    </span>
                  </label>
                  <label className="flex flex-col gap-1 border-t border-su-vide pb-3 pt-2.5 font-medium">
                    Un mot pour le chef, si besoin
                    <input
                      type="text"
                      maxLength={300}
                      value={brouillon.mot}
                      onChange={(e) => modifier((b) => ({ ...b, mot: e.target.value }))}
                      className="min-h-[46px] w-full rounded-[10px] border border-su-filet bg-su-carte px-3 text-base font-normal"
                    />
                  </label>
                </section>
              )}
              <div
                className={
                  avecPiedFixe
                    ? "fixed inset-x-0 bottom-0 z-10 border-t border-su-filet bg-su-carte px-4 pb-[max(16px,env(safe-area-inset-bottom))] pt-3"
                    : "sticky bottom-0 bg-background py-3"
                }
              >
                <div className="mx-auto max-w-[560px]">
                  <button
                    type="button"
                    disabled={envoi || (dejaEnvoye && !enAttente) || rienAEnvoyer || dejaGarde}
                    onClick={() => void envoyer()}
                    className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-su-bleu px-5 text-base font-semibold text-su-carte hover:bg-su-profond disabled:opacity-60"
                  >
                    {envoi && <Loader2 className="h-4 w-4 animate-spin" />}
                    {dejaGarde
                      ? "Gardé, pas encore envoyé"
                      : dejaEnvoye && !enAttente
                        ? `Déjà envoyé${tot.total > 0 ? ` : ${duree(tot.total)}` : ""}`
                        : tot.total > 0
                          ? `C'est ça, envoyer ${duree(tot.total)}`
                        : rienAEnvoyer && brouillon.lignes.length > 0
                          ? "Rien à envoyer"
                          : "C'est ça, envoyer"}
                  </button>
                </div>
              </div>
            </>
          )}
        </>
      )}

      {vue === "semaine" && (
        <>
          <div className="flex items-end justify-between gap-3">
            <div>
              <h1 className={TITRE}>Ma semaine</h1>
              <span className="text-[15px] text-su-second">{duAu(semaine.lundi)}</span>
            </div>
            <span className="whitespace-nowrap font-sora text-[28px] font-semibold leading-none">
              {duree(semaine.total)}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <button
              type="button"
              className={LIEN}
              disabled={charge}
              onClick={() => void charger(ajouterJours(semaine.lundi, -7))}
            >
              Semaine précédente
            </button>
            {semaine.lundi < lundiDe(semaine.aujourdhui) && (
              <button
                type="button"
                className={LIEN}
                disabled={charge}
                onClick={() => void charger(ajouterJours(semaine.lundi, 7))}
              >
                Semaine suivante
              </button>
            )}
          </div>
          <div className="overflow-hidden rounded-xl border border-su-filet bg-su-carte">
            {vueSemaine.jours.map((j) => {
              const etat = etatJourPerso(j, semaine.aujourdhui);
              const lignes = j.lignes.length ? j.lignes : j.prevu;
              const quoi = lignes.length
                ? lignes.map((l) => titreLigne(l)).join(", ") +
                  (j.lignes.length || lignes.every((l) => l.code === "absent") ? "" : " (prévu)")
                : "Rien de prévu";
              const h = j.lignes.reduce((a, l) => a + Number(l.heures), 0);
              return (
                <button
                  key={j.jour}
                  type="button"
                  onClick={() => allerAu(j.jour)}
                  className="flex min-h-[64px] w-full items-center gap-3 border-b border-su-vide px-4 py-2 text-left last:border-0"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <strong className="text-base font-semibold">{jourLong(j.jour)}</strong>
                    <span className="truncate text-[15px] text-su-second">{quoi}</span>
                  </span>
                  <span className="flex flex-col items-end">
                    <span className="whitespace-nowrap text-[17px] font-semibold">
                      {j.lignes.length ? duree(h) : ""}
                    </span>
                    <span className={`text-xs font-semibold ${COULEUR_ETAT[etat]}`}>
                      {LIBELLE_ETAT[etat]}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-[15px] text-su-second">
            Touchez un jour pour le compléter ou le corriger.
          </p>
          <button type="button" className={`${LIEN} w-full`} onClick={() => setVue("jour")}>
            Retour
          </button>
        </>
      )}

      {vue === "choix" && (
        <ChoixChantier
          chercher={adaptateur.chantiers}
          onPrendre={(affaire) => ajouter({ affaire })}
          onRetour={() => setVue("jour")}
        />
      )}

      {vue === "absence" && (
        <>
          <h1 className={TITRE}>Pas sur un chantier, {nomJour(courant.jour)} ?</h1>
          <p className="text-su-second">Choisissez, le bon code part tout seul à la RH.</p>
          <div className="space-y-2">
            {CODES.map((m) => (
              <button
                key={m.code}
                type="button"
                onClick={() => ajouter({ code: m.code })}
                className="flex min-h-[64px] w-full flex-col justify-center rounded-xl border border-su-filet bg-su-carte px-4 py-2 text-left"
              >
                <strong className="text-base font-semibold">{m.nom}</strong>
                <span className="text-[15px] text-su-second">{m.sous}</span>
              </button>
            ))}
          </div>
          <button type="button" className={`${LIEN} w-full`} onClick={() => setVue("jour")}>
            Retour
          </button>
        </>
      )}

      {vue === "garde" && (
        <>
          <h1 className={TITRE}>{enAttente?.essais ? NON_CONFIRME : GARDE}</h1>
          <section className={`${CARTE} flex items-center justify-between gap-3`}>
            <span className="min-w-0">
              <strong className="block font-semibold">{jourLong(courant.jour)}</strong>
              {brouillon.lignes.map((l) => (
                <span key={l.cle} className="block text-[15px] text-su-second">
                  {titreLigne(l)}
                  {l.debut ? `, ${horaires(l.debut, l.fin, l.pause)}` : ""}
                </span>
              ))}
            </span>
            <span className="whitespace-nowrap font-sora text-2xl font-semibold">
              {duree(tot.total)}
            </span>
          </section>
          <p className="text-su-second">Rouvre Staffing quand le réseau revient.</p>
          <button type="button" className={`${LIEN} w-full`} onClick={() => setVue("jour")}>
            Revoir ma journée
          </button>
        </>
      )}

      {vue === "envoye" && (
        <>
          <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden className="mt-4">
            <circle cx="32" cy="32" r="32" className="fill-su-bleu" />
            <path
              d="M19 33l9 9 17-19"
              fill="none"
              stroke="currentColor"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="text-su-carte"
            />
          </svg>
          <h1 className={TITRE}>C'est envoyé, merci {prenom}</h1>
          <section className={`${CARTE} flex items-center justify-between gap-3`}>
            <span className="min-w-0">
              <strong className="block font-semibold">{jourLong(courant.jour)}</strong>
              {courant.lignes.map((l) => (
                <span key={l.id} className="block text-[15px] text-su-second">
                  {titreLigne(l)}
                  {l.debut ? `, ${horaires(l.debut, l.fin, l.pause)}` : ""}
                </span>
              ))}
            </span>
            <span className="whitespace-nowrap font-sora text-2xl font-semibold">
              {duree(courant.lignes.reduce((a, l) => a + Number(l.heures), 0))}
            </span>
          </section>
          <p className="text-su-second">
            Votre chef valide en fin de semaine. Vous pouvez corriger jusque-là.
          </p>
          {suite && (
            <section aria-label="La suite au planning" className={`${CARTE} space-y-3`}>
              <div className="space-y-2">
                <strong className="block font-sora text-lg font-semibold">{suite.quand}</strong>
                {suite.jour.missions.map((m) => (
                  <p key={m.id} className="text-[15px]">
                    <span className="block font-semibold">
                      {insecable([titreMission(m), horaireMission(m)].filter(Boolean).join(", "))}
                    </span>
                    <span className="block text-su-second">
                      {[nomChantier(m.affaire), m.lieu].filter(Boolean).join(", ")}
                    </span>
                  </p>
                ))}
              </div>
              {allerPlanning && (
                <button type="button" className={`${BOUTON} w-full`} onClick={allerPlanning}>
                  Voir mon planning
                </button>
              )}
            </section>
          )}
          {joursManquants(vueSemaine)
            .slice(0, 3)
            .map((j) => (
              <section
                key={j.jour}
                className="space-y-3 rounded-xl border border-su-orange bg-su-carte px-4 py-3.5"
              >
                <span className="block">
                  <strong className="font-semibold">Il manque {jourCourt(j.jour)}.</strong>
                  {j.prevu.some((p) => p.affaire) &&
                    ` Au planning : ${j.prevu
                      .filter((p) => p.affaire)
                      .map((p) => titreLigne(p))
                      .join(", ")}.`}
                </span>
                <button
                  type="button"
                  className="min-h-[48px] w-full rounded-[10px] bg-su-texte text-[15px] font-semibold text-su-carte"
                  onClick={() => allerAu(j.jour)}
                >
                  Compléter {nomJour(j.jour)}
                </button>
              </section>
            ))}
          {rappelDispos && contexte?.intermittent !== false && (
            <section className={`${CARTE} space-y-3`}>
              <span className="block">
                <strong className="font-semibold">Et la semaine prochaine ?</strong> Vos dispos sont
                à donner avant {rappelDispos.limite}.
              </span>
              <button
                type="button"
                className={`${BOUTON} w-full border-su-bleu text-su-profond`}
                onClick={rappelDispos.aller}
              >
                Donner mes dispos
              </button>
            </section>
          )}
          <button type="button" className={`${LIEN} w-full`} onClick={() => setVue("jour")}>
            Revoir ma journée
          </button>
        </>
      )}
    </div>
  );
}

function ChoixChantier({
  chercher,
  onPrendre,
  onRetour,
}: {
  chercher: (q?: string) => Promise<AffaireRef[]>;
  onPrendre: (a: AffaireRef) => void;
  onRetour: () => void;
}) {
  const [q, setQ] = useState("");
  const [liste, setListe] = useState<AffaireRef[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const recherche = useMemo(() => (q.trim().length >= 3 ? q.trim() : ""), [q]);
  const chercherRef = useRef(chercher);
  chercherRef.current = chercher;
  useEffect(() => {
    let annule = false;
    const t = setTimeout(
      () => {
        chercherRef
          .current(recherche || undefined)
          .then((l) => {
            if (!annule) {
              setListe(l);
              setErreur(null);
            }
          })
          .catch((e: Error) => {
            if (!annule) setErreur(e.message);
          });
      },
      recherche ? 300 : 0,
    );
    return () => {
      annule = true;
      clearTimeout(t);
    };
  }, [recherche]);
  return (
    <>
      <h1 className={TITRE}>Sur quel chantier ?</h1>
      <label className="flex flex-col gap-1.5 font-medium">
        Numéro ou nom
        <input
          type="search"
          value={q}
          maxLength={60}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ex. 7020 ou vitrine"
          className="min-h-[50px] w-full rounded-[10px] border border-su-filet bg-su-carte px-3.5 text-base font-normal"
        />
      </label>
      {erreur && (
        <p role="alert" className="text-su-orange">
          {erreur}
        </p>
      )}
      {!liste && !erreur && <Loader2 className="mx-auto h-5 w-5 animate-spin text-su-second" />}
      <div className="space-y-2">
        {liste?.map((a) => (
          <button
            key={a.id}
            type="button"
            onClick={() => onPrendre(a)}
            className="flex min-h-[64px] w-full flex-col justify-center rounded-xl border border-su-filet bg-su-carte px-4 py-2 text-left"
          >
            <strong className="text-base font-semibold">{a.nom}</strong>
            <span className="text-[15px] text-su-second">{a.numero}</span>
          </button>
        ))}
        {liste?.length === 0 && (
          <p className="text-su-second">
            {recherche
              ? "Aucun chantier trouvé."
              : "Aucun chantier au planning ces jours-ci : tapez au moins 3 lettres ou chiffres."}
          </p>
        )}
      </div>
      <button type="button" className={`${LIEN} w-full`} onClick={onRetour}>
        Retour
      </button>
    </>
  );
}
