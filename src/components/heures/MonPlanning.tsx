/**
 * « Mon planning » : où aller, à quelle heure et avec qui, cette semaine et la suivante.
 * La même lecture que Planning logistique, Planning atelier et Planning bureau d'études : rien n'est recopié, rien ne se modifie ici.
 * Partagé entre /dispos (jeton du téléphone) et /mon-planning (compte).
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { ajouterJours } from "@/lib/dispos";
import { duAu, heureTexte, jourCourt, jourLong } from "@/lib/heures-equipe";
import {
  aRetenirPlanning,
  changements,
  couleurMission,
  horaireMission,
  insecable,
  joursAMontrer,
  LIBELLE_CHANGEMENT,
  lienCarte,
  morceauxTelephone,
  nomChantier,
  phraseAbsence,
  phraseEquipe,
  plansDuJour,
  titreMission,
  type Changement,
  type JourPlanning,
  type Mission,
  type MonPlanning as Planning,
  type Vu,
} from "@/lib/mon-planning";
import type { AdaptateurHeures } from "./adaptateurs-heures";
import { lectureCourante } from "@/lib/hors-ligne/bulletin";
import { EtatChantier, type LienChantier } from "@/components/chantier/EtatChantier";
import type { PageRepond } from "@/lib/planning-repond";
import type { ApiRepond } from "./adaptateurs-heures";
import { Conges, PlanningBouge, ReponseEtape } from "./PlanningRepond";
import { VoyageMission, type InfosEtape } from "./VoyageMission";
import { sondeEtape } from "@/lib/etape/client";

export type OuvrirPermis = (affaireId: string, depart: { jour: string; etapeId: string | null }) => void;

/** « Mon planning répond » sous les étapes à venir ; absent tant que la base ne le sait pas. */
type Reponses = { page: PageRepond; api: ApiRepond; surPage: (p: PageRepond) => void };
type Voyages = { infos: Record<string, InfosEtape>; jeton: string | null };

const CARTE = "rounded-xl border border-su-filet bg-su-carte px-4 py-3.5";
const FORME =
  "min-h-[48px] rounded-[10px] border bg-su-carte px-4 text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-su-bleu";
const BOUTON = `${FORME} border-su-filet text-su-texte`;
const BOUTON_BLEU = `${FORME} border-su-bleu text-su-profond`;
const LIEN =
  "min-h-[44px] text-[15px] font-medium text-su-second underline focus-visible:outline-2 focus-visible:outline-su-bleu";
/** Même rythme pour tous : la page se relit seule quand elle est affichée, et dès qu'on y revient. */
const RELECTURE = 120_000;

const heure = (iso: string) =>
  heureTexte(
    new Intl.DateTimeFormat("fr-FR", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Europe/Paris",
    }).format(new Date(iso)),
  );

export function MonPlanning({
  adaptateur,
  rappelDispos,
  large = false,
  chantier,
  permis,
  depart,
}: {
  adaptateur: AdaptateurHeures;
  /** Voyage et « À emporter » (lot 2.36). Le jeton du téléphone, ou null pour un compte. Absent : rien n'est lu. */
  depart?: { jeton: string | null };
  /** « Mon chantier » ouvert pour la personne : « Plans et consignes » sous chaque journée à venir. */
  chantier?: LienChantier;
  /** Sur /dispos seulement : les dispos de la semaine prochaine ne sont pas données. */
  rappelDispos?: { limite: string; aller: () => void } | null;
  /** Sur un compte, à l'ordinateur : les deux semaines côte à côte. */
  large?: boolean;
  /** « Permis de feu » sous les journées où la personne est chef d'équipe ou référent. */
  permis?: OuvrirPermis;
}) {
  const [planning, setPlanning] = useState<Planning | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [charge, setCharge] = useState(true);
  const [semaine, setSemaine] = useState<0 | 1>(0);
  const [passes, setPasses] = useState(false);
  const [vu, setVu] = useState<Vu | null>(null);
  const [repond, setRepond] = useState<PageRepond | null>(null);
  const adRef = useRef(adaptateur);
  adRef.current = adaptateur;
  const [infos, setInfos] = useState<Record<string, InfosEtape>>({});
  const avecDepart = !!depart,
    jetonDepart = depart?.jeton ?? null;
  const cleVu = `planning-vu:${adaptateur.cle}`;

  const lire = useCallback(async () => {
    setCharge(true);
    try {
      const p = await adRef.current.planning();
      setErreur(null);
      setPlanning(p);
      // Un seul appel de plus, et seulement si la base sait répondre. Une panne ne cache rien du planning.
      const api = adRef.current.repond;
      if (p.repond && api) await api.lire().then(setRepond, () => undefined);
      else setRepond(null);
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setCharge(false);
    }
  }, []);
  useEffect(() => {
    try {
      setVu(JSON.parse(localStorage.getItem(cleVu) ?? "null") as Vu | null);
    } catch {
      setVu(null);
    }
    void lire();
    const relire = () => {
      if (document.visibilityState === "visible") void lire();
    };
    const t = setInterval(relire, RELECTURE);
    document.addEventListener("visibilitychange", relire);
    // Le réseau revient sur une page qui montre une copie : elle se relit.
    const retour = () => {
      if (lectureCourante()) void lire().then(() => adRef.current.garderDAvance?.());
    };
    window.addEventListener("online", retour);
    return () => {
      window.removeEventListener("online", retour);
      clearInterval(t);
      document.removeEventListener("visibilitychange", relire);
    };
  }, [lire, cleVu]);

  // L'écran affiché, le téléphone garde aussi ce que liront les autres onglets.
  const affiche = !!planning;
  // Avec le planning (et à chaque relecture) : le voyage et les listes d'aujourd'hui et de demain.
  useEffect(() => {
    if (!avecDepart || !planning) return;
    let vivant = true;
    void sondeEtape<{ etapes: Record<string, InfosEtape> }>("etape_moi", { _jeton: jetonDepart }).then(
      (r) => vivant && setInfos(r?.etapes ?? {}),
      () => undefined,
    );
    return () => {
      vivant = false;
    };
  }, [avecDepart, jetonDepart, planning]);
  useEffect(() => {
    if (affiche) void adaptateur.garderDAvance?.();
  }, [affiche, adaptateur]);

  // Avec « Mon planning répond », c'est la base qui dit ce qui a bougé ; sinon, cet appareil, comme avant.
  const change = planning && !planning.repond ? changements(vu, planning) : [];
  const retenir = useCallback(
    (p: Planning) => {
      const v = aRetenirPlanning(p);
      try {
        localStorage.setItem(cleVu, JSON.stringify(v));
      } catch {
        /* stockage indisponible : la page marche sans */
      }
      setVu(v);
    },
    [cleVu],
  );
  // Rien n'a changé : la dernière lecture devient la référence. Sinon elle attend « C'est noté ».
  const aucun = change.length === 0;
  useEffect(() => {
    if (planning && aucun) retenir(planning);
  }, [planning, aucun, retenir]);

  if (!planning)
    return (
      <div className="py-10">
        {charge ? (
          <div className="flex justify-center">
            <Loader2
              className="h-6 w-6 animate-spin text-su-second"
              aria-label="Chargement de votre planning"
            />
          </div>
        ) : (
          <div className={`${CARTE} space-y-3`} role="alert">
            <p>{erreur ?? "Lecture du planning impossible."}</p>
            <button type="button" className={BOUTON} onClick={() => void lire()}>
              Réessayer
            </button>
          </div>
        )}
      </div>
    );

  const debut = planning.du;
  const api = adaptateur.repond;
  const reponses: Reponses | null = planning.repond && repond && api ? { page: repond, api, surPage: setRepond } : null;
  return (
    <div className="space-y-3.5 text-su-texte">
      {erreur && (
        <p
          role="alert"
          className="rounded-xl border border-su-orange bg-su-carte px-4 py-3 text-[15px]"
        >
          {erreur} Planning lu à {heure(planning.lu_le)}.
        </p>
      )}
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h1 className="font-sora text-2xl font-semibold leading-tight">Mon planning</h1>
        <button type="button" className={LIEN} disabled={charge} onClick={() => void lire()}>
          À jour à {heure(planning.lu_le)}
          <span className="sr-only">, relire maintenant</span>
        </button>
      </div>
      <div
        role="group"
        aria-label="Semaine"
        className={`grid grid-cols-2 gap-2 ${large ? "lg:hidden" : ""}`}
      >
        {([0, 1] as const).map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={semaine === n}
            onClick={() => setSemaine(n)}
            className={`min-h-[52px] rounded-[10px] border px-2 py-1.5 leading-tight ${semaine === n ? "border-su-bleu bg-su-bleu text-su-carte" : "border-su-filet bg-su-carte"}`}
          >
            <span className="block text-[15px] font-semibold">
              {n === 0 ? "Cette semaine" : "Semaine prochaine"}
            </span>
            <span className="block text-[13px]">{duAu(ajouterJours(debut, 7 * n))}</span>
          </button>
        ))}
      </div>
      {!aucun && <Changements liste={change} onNote={() => retenir(planning)} />}
      {reponses && (
        <PlanningBouge
          liste={reponses.page.changements}
          onVu={async () => {
            const r = await reponses.api.vu(reponses.page.changements);
            setRepond(r ?? { ...reponses.page, changements: [] });
          }}
        />
      )}
      <div className={large ? "grid grid-cols-1 items-start gap-6 lg:grid-cols-2" : ""}>
        {([0, 1] as const).map((n) => (
          <section
            key={n}
            aria-label={n === 0 ? "Cette semaine" : "Semaine prochaine"}
            className={`space-y-3.5 ${semaine === n ? "" : large ? "max-lg:hidden" : "hidden"}`}
          >
            {large && (
              <h2 className="font-sora text-lg font-semibold max-lg:hidden">
                {n === 0 ? "Cette semaine" : "Semaine prochaine"}
                <span className="block text-[15px] font-normal text-su-second">
                  {duAu(ajouterJours(debut, 7 * n))}
                </span>
              </h2>
            )}
            <Semaine
              planning={planning}
              semaine={n}
              passes={passes}
              onPasses={() => setPasses(true)}
              {...(chantier ? { chantier } : {})}
              {...(permis ? { permis } : {})}
              {...(reponses ? { reponses } : {})}
              {...(avecDepart ? { voyages: { infos, jeton: jetonDepart } } : {})}
            />
            {n === 1 && rappelDispos && planning.intermittent && (
              <section className={`${CARTE} space-y-3`}>
                <span className="block">
                  Vos dispos de la semaine prochaine sont à donner avant {rappelDispos.limite}.
                </span>
                <button
                  type="button"
                  className={`${BOUTON_BLEU} w-full`}
                  onClick={rappelDispos.aller}
                >
                  Donner mes dispos
                </button>
              </section>
            )}
          </section>
        ))}
      </div>
      {reponses && (
        <Conges
          peut={reponses.page.conge}
          demandes={reponses.page.demandes}
          aujourdhui={reponses.page.aujourdhui}
          api={reponses.api}
          surPage={reponses.surPage}
        />
      )}
      <p className="text-[15px] text-su-second">
        Un souci avec une date ou un horaire ? Prévenez la logistique ou votre chef : le planning se
        corrige dans Staffing et change ici aussitôt.
      </p>
    </div>
  );
}

function Changements({ liste, onNote }: { liste: Changement[]; onNote: () => void }) {
  return (
    <section
      aria-label="Ce qui a changé"
      className="space-y-2 rounded-xl border-2 border-su-orange bg-su-carte px-4 py-3"
    >
      <h2 className="font-semibold">Ce qui a changé depuis votre dernière visite</h2>
      <ul className="space-y-1.5 text-[15px]">
        {liste.map((c, i) => (
          <li key={i}>
            <strong className="font-semibold">
              {LIBELLE_CHANGEMENT[c.genre]}, {jourCourt(c.jour)}.
            </strong>{" "}
            {insecable(c.texte)}
          </li>
        ))}
      </ul>
      <button type="button" className={`${BOUTON} w-full`} onClick={onNote}>
        C'est noté
      </button>
    </section>
  );
}

function Semaine({
  planning,
  semaine,
  passes,
  onPasses,
  chantier,
  permis,
  reponses,
  voyages,
}: {
  voyages?: Voyages;
  planning: Planning;
  semaine: 0 | 1;
  passes: boolean;
  onPasses: () => void;
  chantier?: LienChantier;
  permis?: OuvrirPermis;
  reponses?: Reponses;
}) {
  const jours = joursAMontrer(planning, semaine);
  const finis = jours.filter((j) => j.jour < planning.aujourdhui && j.missions.length > 0);
  const montres = jours.filter(
    (j) => j.jour >= planning.aujourdhui || (passes && j.missions.length > 0),
  );
  const rien = montres.every(
    (j) => !j.missions.length && !j.absence && !j.ferie && !plansDuJour(planning, j.jour).length,
  );
  // Une étape de plusieurs jours : ses consignes sont écrites une fois, le premier jour affiché.
  const dites = new Map<string, string>();
  for (const j of montres)
    for (const m of j.missions) if (!dites.has(m.id)) dites.set(m.id, j.jour);
  // La réponse porte sur l'étape : une seule fois, au premier jour à venir affiché.
  const aRepondre = new Map<string, string>();
  for (const j of montres)
    if (j.jour >= planning.aujourdhui)
      for (const m of j.missions) if (!aRepondre.has(m.id)) aRepondre.set(m.id, j.jour);
  return (
    <>
      {finis.length > 0 && !passes && (
        <button type="button" className={LIEN} onClick={onPasses}>
          Revoir le début de la semaine
        </button>
      )}
      {semaine === 1 && (planning as Planning & { suiteNonLue?: boolean }).suiteNonLue ? (
        <p className={CARTE}>
          La semaine prochaine n'est pas lue sur ce téléphone.
          <span className="block text-[15px] text-su-second">Demande du réseau.</span>
        </p>
      ) : rien ? (
        <p className={CARTE}>
          {semaine === 0
            ? "Rien d'autre n'est prévu cette semaine."
            : "Rien n'est encore prévu la semaine prochaine."}
          <span className="block text-[15px] text-su-second">
            Dès que vous êtes placé au planning, cela s'affiche ici.
          </span>
        </p>
      ) : (
        montres.map((j) => (
          <Jour key={j.jour} jour={j} planning={planning} dites={dites} {...(chantier ? { chantier } : {})} {...(permis ? { permis } : {})}
            {...(reponses ? { reponses, aRepondre } : {})} {...(voyages ? { voyages } : {})} />
        ))
      )}
    </>
  );
}

function Jour({
  jour: j,
  planning,
  dites,
  chantier,
  permis,
  reponses,
  aRepondre,
  voyages,
}: {
  voyages?: Voyages;
  jour: JourPlanning;
  planning: Planning;
  dites: ReadonlyMap<string, string>;
  chantier?: LienChantier;
  permis?: OuvrirPermis;
  reponses?: Reponses;
  aRepondre?: ReadonlyMap<string, string>;
}) {
  const auj = j.jour === planning.aujourdhui,
    demain = j.jour === ajouterJours(planning.aujourdhui, 1);
  const plans = plansDuJour(planning, j.jour);
  const infos = [j.ferie ? "Jour férié" : null, j.absence ? phraseAbsence(j.absence) : null].filter(
    Boolean,
  );
  return (
    <section aria-label={jourLong(j.jour)} className="space-y-2">
      <h3 className="flex flex-wrap items-baseline justify-between gap-x-3 pt-1 font-sora text-lg font-semibold">
        {jourLong(j.jour)}
        {(auj || demain) && (
          <span
            className={`font-sans text-sm font-semibold ${auj ? "text-su-profond" : "text-su-second"}`}
          >
            {auj ? "Aujourd'hui" : "Demain"}
          </span>
        )}
      </h3>
      {infos.length > 0 && <p className="text-[15px]">{infos.join(" · ")}</p>}
      {j.missions.length > 0 && j.absence && (
        <p className="rounded-xl border border-su-orange bg-su-carte px-4 py-3 text-[15px]">
          Une absence est notée ce jour-là, et vous êtes au planning : prévenez votre chef.
        </p>
      )}
      {j.missions.map((m) => (
        <UneMission
          key={m.id}
          mission={m}
          atelier={planning.atelier}
          comme={dites.get(m.id) === j.jour ? null : (dites.get(m.id) ?? null)}
          {...(chantier && j.jour >= planning.aujourdhui ? { chantier } : {})}
          {...(permis && j.jour >= planning.aujourdhui && (m.chef || m.referent?.moi)
            ? { permis: () => permis(m.affaire.id, { jour: j.jour, etapeId: /^[0-9a-f-]{36}$/.test(m.id) ? m.id : null }) }
            : {})}
          {...(reponses && aRepondre?.get(m.id) === j.jour ? { reponses } : {})}
          {...((auj || demain) && !m.atelier && voyages?.infos[m.id]
            ? { voyage: <VoyageMission infos={voyages.infos[m.id]!} jeton={voyages.jeton} cible={{ etape_id: m.id, numero: m.affaire.numero, date: j.jour,
                titre: `${m.affaire.numero} ${titreMission(m)}`, sousTitre: `${m.affaire.nom} · ${jourLong(j.jour)}` }} /> }
            : {})}
        />
      ))}
      {plans.map((e) => (
        <p key={e.affaire.id} className="text-[15px]">
          Plans : {nomChantier(e.affaire)}
          <span className="text-su-second">, jusqu'au {jourCourt(e.au)}</span>
        </p>
      ))}
      {!j.missions.length && !infos.length && !plans.length && (
        <p className="text-[15px] text-su-second">Rien de prévu.</p>
      )}
    </section>
  );
}

function Texte({ children }: { children: string }) {
  return (
    <>
      {morceauxTelephone(children).map((x, i) =>
        x.tel ? (
          <a
            key={i}
            href={`tel:${x.tel}`}
            className="inline-block py-1.5 font-semibold text-su-profond underline"
          >
            {x.texte}
          </a>
        ) : (
          <span key={i}>{x.texte}</span>
        ),
      )}
    </>
  );
}

function UneMission({
  mission: m,
  atelier,
  comme,
  chantier,
  permis,
  reponses,
  voyage,
}: {
  voyage?: ReactNode;
  mission: Mission;
  atelier?: string | null;
  /** Le jour où les consignes de cette étape sont déjà écrites, plus haut. */
  comme: string | null;
  chantier?: LienChantier;
  permis?: () => void;
  reponses?: Reponses;
}) {
  const [tout, setTout] = useState(false);
  const h = horaireMission(m);
  const role = [
    m.chef ? "Vous êtes chef d'équipe." : null,
    m.referent?.moi ? "Vous êtes le référent du jour." : null,
  ].filter(Boolean);
  const equipe: [string, ReactNode][] = [];
  if (m.avec.length) equipe.push(["Avec", phraseEquipe(m.avec)]);
  if (m.referent?.nom) equipe.push(["Référent du jour", m.referent.nom]);
  const details: [string, ReactNode][] = [];
  if (m.contact)
    details.push([
      "Contact sur place",
      <Texte key="c">{[m.contact.nom, m.contact.tel].filter(Boolean).join(", ")}</Texte>,
    ]);
  if (m.acces) details.push(["Accès", <Texte key="a">{m.acces}</Texte>]);
  if (m.vehicule) details.push(["Véhicule", m.vehicule]);
  if (m.tenue) details.push(["Tenue", m.tenue]);
  if (m.responsable) details.push(["Responsable", m.responsable]);
  const court = !!comme && !tout && (!!m.horaires || !!m.consigne || details.length > 0);
  const lignes = court ? equipe : [...equipe, ...details];
  return (
    <article
      aria-label={`${titreMission(m)}, ${nomChantier(m.affaire)}`}
      className={`${CARTE} space-y-2`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        {/* La couleur du planning en repère, le mot en noir : lisible au soleil. */}
        <span className="inline-flex items-center gap-2 text-[15px] font-semibold">
          <span
            aria-hidden
            className={`h-3 w-3 flex-none ${m.atelier ? "rounded-[3px] bg-su-texte" : `rounded-full ${couleurMission(m)}`}`}
          />
          {titreMission(m)}
        </span>
        {h && <span className="font-sora text-[17px] font-semibold">{insecable(h)}</span>}
      </div>
      <strong className="block text-[17px] font-semibold leading-snug">
        {nomChantier(m.affaire)}
      </strong>
      {m.horaires && !court && <p className="whitespace-pre-line break-words text-[15px]">{m.horaires}</p>}
      {m.atelier ? (
        atelier && (
          <a
            href={lienCarte(atelier)}
            target="_blank"
            rel="noreferrer"
            className="inline-block py-1 text-[15px] text-su-second underline"
          >
            {atelier}
          </a>
        )
      ) : m.lieu ? (
        <div className="flex items-center justify-between gap-3">
          <span className="min-w-0 break-words">{m.lieu}</span>
          <a
            href={lienCarte(m.lieu)}
            target="_blank"
            rel="noreferrer"
            aria-label={`Y aller : ${m.lieu}`}
            className={`${BOUTON_BLEU} inline-flex flex-none items-center`}
          >
            Y aller
          </a>
        </div>
      ) : (
        <p className="text-[15px] text-su-second">Lieu à confirmer.</p>
      )}
      {role.length > 0 && <p className="text-[15px] font-medium">{role.join(" ")}</p>}
      {m.consigne && !court && (
        <p className="whitespace-pre-line break-words rounded-lg bg-su-fond px-3 py-2 text-[15px]">
          <Texte>{m.consigne}</Texte>
        </p>
      )}
      {lignes.length > 0 && (
        <dl className="space-y-1 text-[15px]">
          {lignes.map(([k, v]) => (
            <div key={k} className="break-words">
              <dt className="inline text-su-second">{k}</dt> <dd className="inline">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {court && (
        <button type="button" className={LIEN} onClick={() => setTout(true)}>
          Mêmes consignes que {jourCourt(comme)}
        </button>
      )}
      {voyage}
      {chantier && (
        <>
          <button type="button" className={`${BOUTON_BLEU} w-full`} onClick={() => chantier.ouvrir(m.affaire.id)}>
            Plans et consignes
          </button>
          <EtatChantier lien={chantier} affaire={m.affaire.id} />
        </>
      )}
      {permis && (
        <button type="button" className={`${BOUTON_BLEU} w-full`} onClick={permis}>
          Permis de feu
        </button>
      )}
      {reponses && !m.atelier && reponses.page.etapes[m.id] && (
        <ReponseEtape
          etape={m.id}
          nom={`${titreMission(m)}, ${nomChantier(m.affaire)}`}
          sur={reponses.page.etapes[m.id]!}
          mode={reponses.page.mode}
          api={reponses.api}
          surPage={reponses.surPage}
        />
      )}
    </article>
  );
}
