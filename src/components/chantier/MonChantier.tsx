/**
 * « Mon chantier » : où, comment entrer, qui appeler, les étapes de ses jours, les plans visibles, et ce qu'on a envoyé.
 * Partagé entre /dispos (jeton du téléphone) et /mon-chantier (compte). Ni prix, ni devis, ni note interne : la base
 * n'en rend pas.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, FileText, Loader2 } from "lucide-react";
import { aujourdhuiParisIso, heureTexte, jourCourt, jourLong } from "@/lib/heures-equipe";
import { lienCarte, insecable } from "@/lib/mon-planning";
import { ETAPE_LABELS } from "@/lib/logistique/etapes";
import {
  abonner,
  fileDe,
  quandConfirme,
  synchroniser,
  type ElementEnvoi,
  type Proprio,
} from "@/lib/hors-ligne/envois";
import type { AccesChantier } from "@/lib/chantier/acces";
import {
  abonnerPrepa,
  avecListes,
  changementsGardes,
  etatPrepa,
  garderPage,
  lireCopie,
  lirePlan,
  noterVus,
  oublierChantier,
  plansManquants,
  preparer,
} from "@/lib/chantier/copie";
import { estChantier } from "@/lib/chantier/envois";
import { noterCoche, noterEtape } from "@/lib/chantier/noter";
import { appliquer, type Liste, type Quoi } from "@/lib/etape/regles";
import type { DonneesCoche } from "@/lib/etape/envoi";
import { ListeEmporter } from "@/components/logistique/etape/ListeEmporter";
import {
  pageFermee,
  phraseChangement,
  phrasePret,
  phraseVersion,
  type Changement,
} from "@/lib/chantier/regles";
import {
  lienTel,
  nomMoment,
  nomMotif,
  type Contact,
  type DocumentChantier,
  type Envoye,
  type EtapeChantier,
  type PageChantier,
} from "@/lib/chantier/types";
import { heureDe } from "@/components/hors-ligne/HorsLigne";
import { useSansReseau } from "@/components/hors-ligne/useSansReseau";
import { FeuillePhoto, FeuilleProbleme, type Etape } from "./FeuillesEnvoi";
import { Visionneuse } from "./Visionneuse";
import { Permanence, RelaisEnTete } from "@/components/permanence/Permanence";

const CARTE = "rounded-xl border border-su-filet bg-su-carte px-4 py-3.5";
const FORME =
  "min-h-[48px] rounded-[10px] border px-4 text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-su-bleu";
const BOUTON = `${FORME} border-su-filet bg-su-carte`;
const BOUTON_BLEU = `${FORME} border-su-bleu bg-su-carte text-su-profond`;

const nomEtape = (t: string) => (ETAPE_LABELS as Record<string, string>)[t] ?? t;
const horaire = (e: EtapeChantier) =>
  e.debut && e.fin
    ? `${heureTexte(e.debut)} à ${heureTexte(e.fin)}`
    : e.debut
      ? `À partir de ${heureTexte(e.debut)}`
      : (e.horaires ?? "Horaire à confirmer");
const dates = (e: EtapeChantier) =>
  e.au && e.au !== e.du ? `${jourCourt(e.du)} au ${jourCourt(e.au)}` : jourLong(e.du);

export function MonChantier({
  acces,
  affaireId,
  proprio,
  retour,
  piedFixe = true,
  surPage,
}: {
  acces: AccesChantier;
  affaireId: string;
  proprio: Proprio;
  retour: () => void;
  /** Sur un compte à l'ordinateur, les deux boutons restent dans la page (le menu est à gauche). */
  piedFixe?: boolean;
  /** Le chantier affiché, pour « En cas d'accident ». */
  surPage?: (page: PageChantier | null) => void;
}) {
  const sansReseau = useSansReseau();
  const [page, setPage] = useState<PageChantier | null>(null);
  const [copieDu, setCopieDu] = useState<number | null>(null);
  const [etat, setEtat] = useState<"lecture" | "ouvert" | "ferme" | "absent">("lecture");
  const [manquants, setManquants] = useState<number | null>(null);
  const [prepa, setPrepa] = useState(() => etatPrepa(acces.qui, affaireId));
  const [changements, setChangements] = useState<Changement[]>([]);
  const [attente, setAttente] = useState<ElementEnvoi[]>([]);
  const [ouvert, setOuvert] = useState<{ doc: DocumentChantier; contenu: Blob } | null>(null);
  const [ouverture, setOuverture] = useState<string | null>(null);
  const [feuille, setFeuille] = useState<"photo" | "probleme" | "cote" | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  /** Les cases à peine touchées, le temps que le téléphone les garde ou les envoie. */
  const [tapees, setTapees] = useState<Tapee[]>([]);
  const acc = useRef(acces);
  acc.current = acces;
  useEffect(() => {
    surPage?.(page);
    return () => surPage?.(null);
  }, [page, surPage]);

  const lireCopieDAbord = useCallback(async () => {
    const c = await lireCopie(acc.current.qui, affaireId);
    if (c) {
      setPage(c.page);
      setCopieDu(c.le);
      setEtat("ouvert");
    } else setEtat((e) => (e === "lecture" ? "absent" : e));
  }, [affaireId]);

  const lire = useCallback(async () => {
    const a = acc.current;
    try {
      const r = await a.lire(affaireId);
      if (r.acces !== "ouvert") {
        await oublierChantier(a.qui, affaireId);
        setPage(null);
        setEtat("ferme");
        return;
      }
      const avec = await avecListes(a, r);
      await garderPage(a.qui, avec);
      setPage(avec);
      setCopieDu(null);
      setEtat("ouvert");
      // Les nouvelles versions remplacent les anciennes.
      await preparer(a, [affaireId]).catch(() => undefined);
    } catch (e) {
      if (!(e as { reseau?: boolean }).reseau) setErreur((e as Error).message);
      await lireCopieDAbord();
    }
  }, [affaireId, lireCopieDAbord]);

  const relireEtat = useCallback(async () => {
    const a = acc.current;
    setPrepa(etatPrepa(a.qui, affaireId));
    const c = await lireCopie(a.qui, affaireId);
    if (c) {
      setManquants(await plansManquants(a.qui, c.page));
      setChangements(await changementsGardes(a.qui, affaireId));
    }
  }, [affaireId]);

  const lireAttente = useCallback(async () => {
    const l = await fileDe(proprio)
      .liste()
      .catch(() => []);
    setAttente(l.filter((x) => (estChantier(x.donnees) || x.donnees.genre === "coche" || x.donnees.genre === "permanence") && x.donnees.affaire.id === affaireId));
  }, [proprio, affaireId]);

  useEffect(() => {
    void lire().then(relireEtat);
    void lireAttente();
    const retourReseau = () => void lire().then(relireEtat);
    const visible = () => document.visibilityState === "visible" && retourReseau();
    window.addEventListener("online", retourReseau);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("online", retourReseau);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [lire, relireEtat, lireAttente, acces.qui]);
  useEffect(() => abonnerPrepa(() => void relireEtat()), [relireEtat]);

  /** L'échéance passée : la page, le plan ouvert et les copies s'en vont. Les photos en attente restent. */
  const expirer = useCallback(async () => {
    setOuvert(null);
    setFeuille(null);
    setPage(null);
    setEtat("ferme");
    await oublierChantier(acc.current.qui, affaireId);
  }, [affaireId]);
  const echue = useCallback(
    () => !!page && pageFermee(page, copieDu !== null || navigator.onLine === false),
    [page, copieDu],
  );
  // Une page restée ouverte : relue toutes les trente secondes et au réveil du téléphone.
  useEffect(() => {
    const verifier = () => {
      if (echue()) void expirer();
    };
    verifier();
    const t = setInterval(verifier, 30_000);
    document.addEventListener("visibilitychange", verifier);
    window.addEventListener("offline", verifier);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", verifier);
      window.removeEventListener("offline", verifier);
    };
  }, [echue, expirer]);
  useEffect(() => abonner(() => void lireAttente()), [lireAttente]);
  // Un envoi parti : la page le montre comme reçu.
  useEffect(
    () =>
      quandConfirme((c) => {
        if (c.qui === proprio.qui && (estChantier(c.donnees) || c.donnees.genre === "coche" || c.donnees.genre === "permanence") && c.donnees.affaire.id === affaireId)
          void lire().then(lireAttente);
      }),
    [proprio.qui, affaireId, lire, lireAttente],
  );

  const ouvrir = async (d: DocumentChantier) => {
    if (echue()) return void expirer();
    setOuverture(d.id);
    setErreur(null);
    try {
      let contenu = await lirePlan(acces.qui, affaireId, d.id, d.version);
      if (!contenu) contenu = await acces.fichier(d.id);
      setOuvert({ doc: d, contenu });
    } catch (e) {
      setErreur(
        (e as { reseau?: boolean }).reseau
          ? `${d.nom} n'est pas sur ce téléphone : retrouve du réseau.`
          : (e as Error).message,
      );
    } finally {
      setOuverture(null);
    }
  };

  const Retour = (
    <button
      type="button"
      className="flex min-h-[48px] items-center gap-1 text-[15px] font-semibold text-su-profond"
      onClick={retour}
    >
      <ChevronLeft className="h-5 w-5" aria-hidden /> Mon planning
    </button>
  );

  if (!page)
    return (
      <div className="space-y-3 text-su-texte">
        {Retour}
        {etat === "lecture" ? (
          <div className="flex justify-center py-10">
            <Loader2
              className="h-6 w-6 animate-spin text-su-second"
              aria-label="Chargement du chantier"
            />
          </div>
        ) : (
          <p className={CARTE} role="status">
            {etat === "ferme"
              ? acces.qui.startsWith("t:")
                ? "Ce chantier n'est pas accessible : les plans s'ouvrent la veille de ton premier jour et se ferment le soir du dernier."
                : "Ce chantier n'est pas accessible avec ton compte."
              : "Pas de réseau : ce chantier n'a pas été préparé sur ce téléphone."}
          </p>
        )}
      </div>
    );

  const horsLigne = sansReseau || copieDu !== null;
  const auj = aujourdhuiParisIso();
  const etapes: Etape[] = page.etapes.map((e) => ({
    id: e.id,
    libelle: `${nomEtape(e.type)}, ${jourCourt(e.du)}`,
  }));
  const duJour = page.etapes.find((e) => e.du <= auj && auj <= (e.au ?? e.du))?.id ?? "";
  const enAttenteEtape = new Set(
    attente
      .filter((x) => x.donnees.genre === "etape")
      .map((x) => (x.donnees as { etape_id: string }).etape_id),
  );
  const clesRecues = new Set(page.envoyes.map((e) => e.cle));
  // Les cases cochées sans réseau s'affichent tout de suite, avec « pas encore envoyé ».
  const coches = attente.filter((x) => x.donnees.genre === "coche" && (x.etat === "attente" || x.etat === "envoi"));
  const listeDe = (etape: string): Liste | undefined => {
    let l = page.listes?.find((x) => x.etape_id === etape);
    for (const x of coches) {
      const d = x.donnees as DonneesCoche;
      if (l && d.etape_id === etape && x.version === l.generation) l = appliquer(l, d.ligne, d.quoi, d.valeur, proprio.nom, d.mot);
    }
    for (const t of tapees) if (l && t.etape === etape) l = appliquer(l, t.ligne, t.quoi, t.valeur, proprio.nom, t.mot);
    return l;
  };
  const enAttenteLignes = new Set(coches.map((x) => (x.donnees as DonneesCoche).ligne));

  return (
    <div className={`space-y-3.5 text-su-texte ${piedFixe ? "pb-24" : ""}`}>
      {Retour}
      <div>
        <h1 className="font-sora text-2xl font-semibold leading-tight">
          {page.affaire.numero} {page.affaire.nom}
        </h1>
        {copieDu !== null && (
          <p className="text-[15px] font-medium text-su-orange">Copie lue à {heureDe(copieDu)}</p>
        )}
      </div>

      <section aria-label="Prêt hors ligne" className={`${CARTE} space-y-2`}>
        {prepa?.enCours ? (
          <p className="flex items-center gap-2 text-[15px]">
            <Loader2 className="h-4 w-4 animate-spin" /> Préparation hors ligne…
          </p>
        ) : (
          manquants !== null && (
            <p
              role="status"
              className={`text-[15px] font-semibold ${manquants ? "text-su-orange" : ""}`}
            >
              {phrasePret(manquants)}
            </p>
          )
        )}
        {!prepa?.enCours &&
          prepa?.manquants
            .filter((m) => m.raison !== "reseau")
            .map((m) => (
              <p key={m.id} className="break-words text-[15px] text-su-second">
                {m.nom} :{" "}
                {m.raison === "gros" ? "trop gros pour ce téléphone" : "pas assez de place"}
              </p>
            ))}
        {!!manquants && !sansReseau && !prepa?.enCours && (
          <button
            type="button"
            className={`${BOUTON} w-full`}
            onClick={() =>
              void preparer(acces, [affaireId])
                .then(relireEtat)
                .catch(() => undefined)
            }
          >
            Préparer maintenant
          </button>
        )}
      </section>

      {changements.length > 0 && (
        <section
          aria-label="Plans changés"
          className="space-y-2 rounded-xl border-2 border-su-orange bg-su-carte px-4 py-3"
        >
          <h2 className="font-semibold">Les plans ont changé</h2>
          <ul className="space-y-1 text-[15px]">
            {changements.map((c) => (
              <li key={`${c.genre}-${c.nom}`} className="break-words">
                {phraseChangement(c)}
              </li>
            ))}
          </ul>
          <button
            type="button"
            className={`${BOUTON} w-full`}
            onClick={() => void noterVus(acces.qui, affaireId).then(() => setChangements([]))}
          >
            C'est noté
          </button>
        </section>
      )}
      {erreur && (
        <p
          role="alert"
          className="rounded-xl border border-su-orange bg-su-carte px-4 py-3 text-[15px]"
        >
          {erreur}
        </p>
      )}
      {page.permanence && <RelaisEnTete page={page.permanence} affaire={page.affaire} proprio={proprio} attente={attente} />}

      <section aria-label="Y aller" className={`${CARTE} space-y-2`}>
        {page.adresse ? (
          <div className="flex items-center justify-between gap-3">
            <span className="min-w-0 break-words text-base font-medium">{page.adresse}</span>
            <a
              href={lienCarte(page.adresse)}
              target="_blank"
              rel="noreferrer"
              aria-label={`Y aller : ${page.adresse}`}
              className={`${BOUTON_BLEU} inline-flex flex-none items-center`}
            >
              Carte
            </a>
          </div>
        ) : (
          <p className="text-[15px] text-su-second">Adresse à confirmer.</p>
        )}
        {page.acces_site && <Ligne titre="Accès">{page.acces_site}</Ligne>}
        {page.tenue && <Ligne titre="Tenue">{page.tenue}</Ligne>}
        {page.contact && <Appel titre="Contact sur place" contact={page.contact} />}
      </section>

      {page.permanence && (
        <Permanence page={page.permanence} affaire={page.affaire} proprio={proprio} attente={attente} etapes={etapes} etapeDuJour={duJour} contact={page.contact} />
      )}

      <section aria-label="Étapes" className="space-y-2">
        <h2 className="font-sora text-lg font-semibold">Mes étapes</h2>
        {!page.etapes.length && (
          <p className={`${CARTE} text-[15px] text-su-second`}>Aucune étape prévue.</p>
        )}
        {page.etapes.map((e) => (
          <article
            key={e.id}
            aria-label={`${nomEtape(e.type)}, ${dates(e)}`}
            className={`${CARTE} space-y-1.5`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <strong className="text-[17px] font-semibold">{nomEtape(e.type)}</strong>
              <span className="text-[15px] font-medium">{insecable(horaire(e))}</span>
            </div>
            <p className="text-[15px] text-su-second">{dates(e)}</p>
            {e.lieu && e.lieu !== page.adresse && (
              <Ligne titre="Lieu">
                <a href={lienCarte(e.lieu)} target="_blank" rel="noreferrer" className="underline">
                  {e.lieu}
                </a>
              </Ligne>
            )}
            {e.acces && <Ligne titre="Accès">{e.acces}</Ligne>}
            {e.vehicule && <Ligne titre="Véhicule">{e.vehicule}</Ligne>}
            {e.responsable && <Ligne titre="Responsable">{e.responsable}</Ligne>}
            {e.contact && <Appel titre="Contact" contact={e.contact} />}
            {e.consigne && (
              <p className="whitespace-pre-line break-words rounded-lg bg-su-fond px-3 py-2 text-[15px]">
                {e.consigne}
              </p>
            )}
            {listeDe(e.id) && (
              <Emporter
                liste={listeDe(e.id)!}
                attente={enAttenteLignes}
                tete={{ titre: `À emporter · ${page.affaire.numero} ${nomEtape(e.type)}`, sousTitre: `${page.affaire.nom} · ${dates(e)}`, numero: page.affaire.numero, date: e.du }}
                onCocher={async (ligne, quoi, valeur, mot) => {
                  const liste = listeDe(e.id)!;
                  const tapee: Tapee = { etape: e.id, ligne: ligne.id, quoi, valeur, ...(mot ? { mot } : {}) };
                  setTapees((t) => [...t, tapee]);
                  const n = await noterCoche(
                    proprio,
                    { genre: "coche", jour: auj, affaire: page.affaire, etape_id: e.id, libelle: `${nomEtape(e.type)}, ${jourCourt(e.du)}`,
                      nom: `${ligne.quantite} × ${ligne.nom}`, ligne: ligne.id, quoi, valeur, ...(mot ? { mot } : {}) },
                    liste.generation,
                  );
                  if (n.etat === "refus") setErreur(n.raison);
                  if (n.etat === "impossible") setErreur("Ce téléphone n'a pas pu le garder.");
                  if (n.etat === "envoye")
                    setPage((p) => p && { ...p, listes: p.listes?.map((x) => (x.etape_id === e.id ? appliquer(x, ligne.id, quoi, valeur, proprio.nom, mot) : x)) ?? [] });
                  await lireAttente();
                  setTapees((t) => t.filter((x) => x !== tapee));
                }}
              />
            )}
            {e.statut === "fait" ? (
              <p className="text-[15px] font-semibold text-emerald-700">
                Fait
                {e.fait ? ` à ${heureDe(e.fait.le)}${e.fait.par ? ` par ${e.fait.par}` : ""}` : ""}
              </p>
            ) : enAttenteEtape.has(e.id) ? (
              <p className="text-[15px] font-medium">
                « Fait » gardé sur ce téléphone, pas encore confirmé
              </p>
            ) : (
              e.peut_valider && (
                <button
                  type="button"
                  className={`${BOUTON_BLEU} w-full`}
                  onClick={async () => {
                    const n = await noterEtape(
                      proprio,
                      {
                        genre: "etape",
                        jour: auj,
                        affaire: page.affaire,
                        etape_id: e.id,
                        libelle: `${nomEtape(e.type)}, ${jourCourt(e.du)}`,
                        fait_le: new Date().toISOString(),
                      },
                      e.version,
                    );
                    if (n.etat === "refus") setErreur(n.raison);
                    if (n.etat === "impossible") setErreur("Ce téléphone n'a pas pu le garder.");
                    void synchroniser();
                  }}
                >
                  Fait
                </button>
              )
            )}
          </article>
        ))}
      </section>

      <section aria-label="Plans et documents" className="space-y-2">
        <h2 className="font-sora text-lg font-semibold">Plans et documents</h2>
        {!page.documents.length && (
          <p className={`${CARTE} text-[15px] text-su-second`}>
            Aucun document montré sur ce chantier.
          </p>
        )}
        {page.documents.map((d) => (
          <button
            key={d.id}
            type="button"
            className={`${CARTE} flex w-full items-center gap-3 text-left`}
            onClick={() => void ouvrir(d)}
          >
            {ouverture === d.id ? (
              <Loader2 className="h-5 w-5 flex-none animate-spin" />
            ) : (
              <FileText className="h-5 w-5 flex-none text-su-second" aria-hidden />
            )}
            <span className="min-w-0 flex-1">
              <span className="block break-words text-base font-semibold">{d.nom}</span>
              {horsLigne && (
                <span className="block text-sm text-su-orange">{phraseVersion(d)}</span>
              )}
            </span>
          </button>
        ))}
      </section>

      {(page.envoyes.length > 0 || attente.some((x) => x.donnees.genre === "photo" || x.donnees.genre === "probleme")) && (
        <section aria-label="Ce que j'ai envoyé" className="space-y-2">
          <h2 className="font-sora text-lg font-semibold">Ce que j'ai envoyé</h2>
          {attente
            .filter((x) => (x.donnees.genre === "photo" || x.donnees.genre === "probleme") && !clesRecues.has(x.cle))
            .map((x) => (
              <p key={x.cle} className={`${CARTE} text-[15px]`}>
                <strong className="block">
                  {x.donnees.genre === "photo" ? "Photo" : "Problème"}
                </strong>
                <span className="text-su-second">
                  {x.etat === "refuse" ? x.raison : "Gardé sur ce téléphone, pas encore envoyé"}
                </span>
              </p>
            ))}
          {page.envoyes.map((e) => (
            <Recu key={e.id} e={e} />
          ))}
        </section>
      )}

      <div
        className={`${piedFixe ? "fixed inset-x-0 bottom-0" : "sticky bottom-0"} z-10 border-t border-su-filet bg-su-carte px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3`}
      >
        <div className="mx-auto grid max-w-[560px] grid-cols-2 gap-2">
          <button
            type="button"
            className={`${FORME} border-su-bleu bg-su-bleu text-su-carte`}
            onClick={() => setFeuille("photo")}
          >
            Prendre une photo
          </button>
          <button
            type="button"
            className={`${FORME} border-su-orange bg-su-carte text-su-orange`}
            onClick={() => setFeuille("probleme")}
          >
            Signaler un problème
          </button>
        </div>
      </div>

      {ouvert && (
        <Visionneuse
          document={ouvert.doc}
          contenu={ouvert.contenu}
          horsLigne={horsLigne}
          onFermer={() => setOuvert(null)}
          onProbleme={() => {
            setOuvert(null);
            setFeuille("cote");
          }}
        />
      )}
      {feuille === "photo" && (
        <FeuillePhoto
          proprio={proprio}
          affaire={page.affaire}
          etapes={etapes}
          etapeDuJour={duJour}
          onFermer={() => setFeuille(null)}
        />
      )}
      {(feuille === "probleme" || feuille === "cote") && (
        <FeuilleProbleme
          proprio={proprio}
          affaire={page.affaire}
          etapes={etapes}
          etapeDuJour={duJour}
          contact={page.contact}
          {...(feuille === "cote" ? { motifDepart: "cote" as const } : {})}
          onFermer={() => setFeuille(null)}
        />
      )}
    </div>
  );
}

type Tapee = { etape: string; ligne: string; quoi: Quoi; valeur: boolean; mot?: string };
/** « À emporter » d'une étape, repliée jusqu'au toucher. */
function Emporter({
  liste,
  tete,
  attente,
  onCocher,
}: {
  liste: Liste;
  tete: React.ComponentProps<typeof ListeEmporter>["tete"];
  attente: ReadonlySet<string>;
  onCocher: NonNullable<React.ComponentProps<typeof ListeEmporter>["onCocher"]>;
}) {
  const [ouvert, setOuvert] = useState(false);
  const charges = liste.lignes.filter((l) => l.charge).length;
  return (
    <div className="space-y-2">
      <button type="button" aria-expanded={ouvert} className={`${BOUTON} w-full`} onClick={() => setOuvert((o) => !o)}>
        À emporter · {charges} sur {liste.lignes.length} chargée{charges > 1 ? "s" : ""}
      </button>
      {ouvert && <ListeEmporter liste={liste} tete={tete} onCocher={onCocher} enAttente={attente} />}
    </div>
  );
}
function Ligne({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <p className="break-words text-[15px]">
      <span className="text-su-second">{titre}</span> {children}
    </p>
  );
}
function Appel({ titre, contact }: { titre: string; contact: Contact }) {
  return (
    <Ligne titre={titre}>
      {contact.nom}
      {contact.tel && (
        <>
          {contact.nom ? ", " : ""}
          <a
            href={lienTel(contact.tel)}
            className="inline-block py-1.5 font-semibold text-su-profond underline"
          >
            {contact.tel}
          </a>
        </>
      )}
    </Ligne>
  );
}
function Recu({ e }: { e: Envoye }) {
  const quoi =
    e.genre === "photo"
      ? ["Photo", nomMoment(e.moment)].filter(Boolean).join(", ")
      : `Problème : ${nomMotif(e.motif)}`;
  return (
    <article aria-label={quoi} className={`${CARTE} space-y-1 text-[15px]`}>
      <div className="flex flex-wrap justify-between gap-x-3">
        <strong>{quoi}</strong>
        <span className="text-su-second">
          {jourCourt(e.pris_le.slice(0, 10))}, {heureDe(e.pris_le)}
        </span>
      </div>
      {e.texte && <p className="break-words">{e.texte}</p>}
      <p className={e.traite_le ? "font-semibold text-emerald-700" : "text-su-second"}>
        {e.traite_le ? "Traité" : "Reçu par Staffing"}
      </p>
      {e.reponse && (
        <p className="rounded-lg bg-su-fond px-3 py-2">
          {e.repondu_par ? `${e.repondu_par} : ` : ""}
          {e.reponse}
        </p>
      )}
    </article>
  );
}
