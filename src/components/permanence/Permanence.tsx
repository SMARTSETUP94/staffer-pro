/**
 * Sur « Mon chantier », les jours de permanence (lot 2.37) : la ronde, « J'ai dépanné », « Pour le suivant » et, en
 * tête, le mot laissé par le précédent. Gardé sur le téléphone d'abord : tout marche sans réseau.
 */
import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { jourCourt, jourLong, type AffaireRef } from "@/lib/heures-equipe";
import type { ElementEnvoi, Note, Proprio } from "@/lib/hors-ligne/envois";
import { fileDe, signaler } from "@/lib/hors-ligne/envois";
import { noterPermanence } from "@/lib/chantier/noter";
import { ramasser } from "@/lib/chantier/envois";
import type { Contact } from "@/lib/chantier/types";
import { aujourdhuiParisIso } from "@/lib/heures-equipe";
import {
  jourPermanence,
  nomPourquoi,
  pointsSansReponse,
  POURQUOI,
  RAPPEL_RELAIS,
  relaisEnTete,
  relaisRecents,
  repondrePoint,
  type PagePermanence,
  type Pourquoi,
  type Relais,
  type ReponsePoint,
  type Ronde,
} from "@/lib/permanence/regles";
import type { DonneesPermanence } from "@/lib/permanence/envoi";
import { photoRelais } from "@/lib/permanence/photo";
import { ChoisirPhoto, direNote, Feuille, FeuilleProbleme, usePhoto, type Etape } from "@/components/chantier/FeuillesEnvoi";
import { Signature } from "@/components/rh/Signature";

const CARTE = "rounded-xl border border-su-filet bg-su-carte px-4 py-3.5";
const FORME =
  "min-h-[48px] rounded-[10px] border px-3 text-[15px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-su-bleu disabled:opacity-60";
const BOUTON = `${FORME} border-su-filet bg-su-carte`;
const BOUTON_BLEU = `${FORME} border-su-bleu bg-su-carte text-su-profond`;
const PRINCIPAL = "flex min-h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-su-bleu px-5 text-base font-semibold text-su-carte disabled:opacity-60";
const CHAMP = "mt-1 block min-h-[48px] w-full rounded-[10px] border border-su-filet bg-su-carte px-3 text-base font-normal";

type Commun = {
  page: PagePermanence;
  affaire: AffaireRef;
  proprio: Proprio;
  /** Les gestes de ce chantier gardés sur le téléphone. */
  attente: ElementEnvoi[];
};

const attendus = (attente: ElementEnvoi[]) =>
  attente.filter((x) => x.donnees.genre === "permanence" && (x.etat === "attente" || x.etat === "envoi")) as (ElementEnvoi & { donnees: DonneesPermanence })[];

const maintenant = () => new Date().toISOString();

// ---------------------------------------------------------------- En tête : le mot du précédent

export function RelaisEnTete({ page, affaire, proprio, attente }: Commun) {
  const [lus, setLus] = useState<string[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const enAttente = attendus(attente).flatMap((x) => (x.donnees.geste === "lu" ? [x.donnees.relais_id] : []));
  const aLire = relaisEnTete(page.relais).filter((r) => !lus.includes(r.id) && !enAttente.includes(r.id));
  // Leurs photos sont gardées dès la lecture, pour la suite sans réseau.
  const cles = aLire.filter((r) => r.photo).map((r) => r.id).join();
  useEffect(() => {
    for (const id of cles.split(",").filter(Boolean)) void photoRelais(proprio.qui, id);
  }, [cles, proprio.qui]);
  if (!aLire.length && !erreur) return null;
  return (
    <section aria-label="Le mot du précédent" className="space-y-2">
      {erreur && <p role="alert" className="text-[15px] text-su-orange">{erreur}</p>}
      {aLire.map((r) => (
        <article key={r.id} aria-label={`Pour toi, de ${r.prenom}`} className="space-y-2 rounded-xl border-2 border-su-bleu bg-su-carte px-4 py-3.5">
          <h2 className="font-sora text-base font-semibold">Pour toi, de {r.prenom} · {jourCourt(r.jour)}</h2>
          <p className="whitespace-pre-line break-words text-base">{r.texte}</p>
          {r.photo && <Photo qui={proprio.qui} id={r.id} />}
          <button
            type="button"
            className={`${BOUTON_BLEU} w-full`}
            onClick={async () => {
              setLus((l) => [...l, r.id]);
              const n = await noterPermanence(proprio, `lu:${r.id}`, {
                genre: "permanence", geste: "lu", jour: aujourdhuiParisIso(), affaire, quand: maintenant(), relais_id: r.id,
              });
              if (n.etat === "refus" || n.etat === "impossible") {
                setLus((l) => l.filter((x) => x !== r.id));
                setErreur(direNote(n));
              }
            }}
          >
            J'ai lu
          </button>
        </article>
      ))}
    </section>
  );
}

function Photo({ qui, id }: { qui: string; id: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [etat, setEtat] = useState<"" | "lecture" | "absente">("");
  if (url) return <img src={url} alt="La photo jointe au relais" className="max-h-[50vh] w-full rounded-lg object-contain" />;
  return (
    <div>
      <button
        type="button"
        className={BOUTON}
        disabled={etat === "lecture"}
        onClick={async () => {
          setEtat("lecture");
          const u = await photoRelais(qui, id);
          setUrl(u);
          setEtat(u ? "" : "absente");
        }}
      >
        Voir la photo
      </button>
      {etat === "absente" && <p role="status" className="mt-1 text-[15px] text-su-second">Pas sur ce téléphone : retrouve du réseau.</p>}
    </div>
  );
}

// ---------------------------------------------------------------- La ronde, le dépannage, le relais

export function Permanence({
  page,
  affaire,
  proprio,
  attente,
  etapes,
  etapeDuJour,
  contact,
}: Commun & { etapes: Etape[]; etapeDuJour: string; contact: Contact | null }) {
  const jour = jourPermanence(page.jours, new Date());
  const auj = aujourdhuiParisIso();
  const [feuille, setFeuille] = useState<"depannage" | "relais" | null>(null);
  const [retires, setRetires] = useState<string[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const gestes = attendus(attente);
  const dejaRecus = useMemo(() => new Set([...page.depannages.map((d) => d.cle), ...page.relais.map((r) => r.cle)]), [page]);
  const depEnAttente = gestes.filter((x) => x.donnees.geste === "depannage" && !dejaRecus.has(x.cle));
  const relaisEnAttente = gestes.filter((x) => x.donnees.geste === "relais" && !dejaRecus.has(x.cle));
  const retraitsEnAttente = gestes.flatMap((x) => (x.donnees.geste === "retirer" ? [x.donnees.relais_id] : []));
  const relais = relaisRecents(page.relais, auj).filter((r) => !retires.includes(r.id) && !retraitsEnAttente.includes(r.id));
  const montrerDepannages = jour !== null || page.depannages.length > 0 || depEnAttente.length > 0;
  const montrerRelais = jour !== null || relais.length > 0 || relaisEnAttente.length > 0;

  const retirer = async (r: Relais) => {
    setRetires((l) => [...l, r.id]);
    const n = await noterPermanence(proprio, `retirer:${r.id}`, {
      genre: "permanence", geste: "retirer", jour: auj, affaire, quand: maintenant(), relais_id: r.id,
    });
    if (n.etat === "refus" || n.etat === "impossible") {
      setRetires((l) => l.filter((x) => x !== r.id));
      setErreur(direNote(n));
    }
  };
  /** Écrit mais pas encore parti : le retirer, c'est ne pas l'envoyer. */
  const abandonner = async (cle: string) => {
    await fileDe(proprio).abandonner(cle);
    await ramasser(proprio.qui, 0);
    signaler();
  };

  return (
    <>
      {erreur && <p role="alert" className="rounded-xl border border-su-orange bg-su-carte px-4 py-3 text-[15px]">{erreur}</p>}
      {jour && <RondeDuJour key={jour} jour={jour} page={page} affaire={affaire} proprio={proprio} attente={attente} etapes={etapes} etapeDuJour={etapeDuJour} contact={contact} />}
      {montrerDepannages && (
        <section aria-label="Dépannages" className="space-y-2">
          <h2 className="font-sora text-lg font-semibold">Dépannages</h2>
          {jour && (
            <button type="button" className={PRINCIPAL} onClick={() => setFeuille("depannage")}>
              J'ai dépanné
            </button>
          )}
          {depEnAttente.map((x) => (
            <p key={x.cle} className={`${CARTE} text-[15px]`}>
              <strong className="block break-words">{(x.donnees as { quoi: string }).quoi}</strong>
              <span className="text-su-second">Gardé sur ce téléphone, pas encore envoyé</span>
            </p>
          ))}
          {page.depannages.map((d) => (
            <p key={d.id} className={`${CARTE} text-[15px]`}>
              <strong className="block break-words">{d.quoi}</strong>
              <span className="text-su-second">{jourCourt(d.jour)} · {nomPourquoi(d.pourquoi)} · Reçu par Staffing</span>
            </p>
          ))}
        </section>
      )}
      {montrerRelais && (
        <section aria-label="Pour le suivant" className="space-y-2">
          <h2 className="font-sora text-lg font-semibold">Pour le suivant</h2>
          {jour && (
            <button type="button" className={`${BOUTON_BLEU} w-full`} onClick={() => setFeuille("relais")}>
              Écrire au suivant
            </button>
          )}
          {relaisEnAttente.map((x) => (
            <div key={x.cle} className={`${CARTE} space-y-1.5 text-[15px]`}>
              <p className="break-words">{(x.donnees as { texte: string }).texte}</p>
              <p className="text-su-second">Gardé sur ce téléphone, pas encore envoyé</p>
              <button type="button" className={BOUTON} onClick={() => void abandonner(x.cle)}>Retirer</button>
            </div>
          ))}
          {relais.map((r) => (
            <article key={r.id} aria-label={`Relais de ${r.prenom}, ${jourCourt(r.jour)}`} className={`${CARTE} space-y-1.5 text-[15px]`}>
              <p className="text-su-second">{r.mien ? "Toi" : r.prenom} · {jourCourt(r.jour)}</p>
              <p className="whitespace-pre-line break-words">{r.texte}</p>
              {r.photo && <Photo qui={proprio.qui} id={r.id} />}
              {r.mien && !r.vu && (
                <button type="button" className={BOUTON} onClick={() => void retirer(r)}>Retirer</button>
              )}
            </article>
          ))}
        </section>
      )}
      {feuille === "depannage" && jour && <FeuilleDepannage proprio={proprio} affaire={affaire} jour={jour} onFermer={() => setFeuille(null)} />}
      {feuille === "relais" && jour && <FeuilleRelais proprio={proprio} affaire={affaire} jour={jour} onFermer={() => setFeuille(null)} />}
    </>
  );
}

function RondeDuJour({
  jour,
  page,
  affaire,
  proprio,
  attente,
  etapes,
  etapeDuJour,
  contact,
}: Commun & { jour: string; etapes: Etape[]; etapeDuJour: string; contact: Contact | null }) {
  /** Le dernier geste de cet écran : montré tout de suite, avant la réponse. */
  const [locale, setLocale] = useState<Ronde | null>(null);
  const [probleme, setProbleme] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const enAttente = attendus(attente)
    .filter((x) => x.donnees.geste === "ronde" && x.donnees.jour === jour)
    .pop()?.donnees as Extract<DonneesPermanence, { geste: "ronde" }> | undefined;
  const ronde: Ronde | undefined =
    locale ?? (enAttente ? { jour, finie: enAttente.finie, points: enAttente.points, prenom: proprio.nom } : page.rondes.find((r) => r.jour === jour));
  const reponses = ronde?.points ?? [];
  const finie = ronde?.finie ?? false;
  const reste = pointsSansReponse(page.points, reponses);

  const garder = async (points: ReponsePoint[], fin: boolean) => {
    const avant = locale;
    setLocale({ jour, finie: fin, points, prenom: ronde?.prenom ?? proprio.nom });
    setErreur(null);
    const n: Note = await noterPermanence(proprio, `ronde:${affaire.id}:${jour}`, {
      genre: "permanence", geste: "ronde", jour, affaire, quand: maintenant(), points, finie: fin,
    });
    if (n.etat === "refus" || n.etat === "impossible") {
      setLocale(avant);
      setErreur(direNote(n));
    }
  };

  return (
    <section aria-labelledby="ronde-titre" className={`${CARTE} space-y-3`}>
      <h2 id="ronde-titre" className="font-sora text-lg font-semibold">La ronde · {jourCourt(jour)}</h2>
      {!page.points.length && <p className="text-[15px] text-su-second">La liste de la ronde n'est pas encore écrite.</p>}
      {erreur && <p role="alert" className="text-[15px] text-su-orange">{erreur}</p>}
      {finie && (
        <div className="space-y-2">
          <p role="status" className="text-[15px] font-semibold text-emerald-700">Ronde finie par {ronde!.prenom}, {jourLong(jour).toLowerCase()}</p>
          {reste.length > 0 && <p className="text-[15px] text-su-orange">La liste a changé : rouvre la ronde pour les nouveaux points.</p>}
          <button type="button" className={`${BOUTON} w-full`} onClick={() => void garder(reponses, false)}>Rouvrir la ronde</button>
        </div>
      )}
      <ul className="divide-y divide-su-filet">
        {page.points.map((p) => {
          const r = reponses.find((x) => x.id === p.id);
          return (
            <li key={p.id} className="space-y-1.5 py-2.5">
              <p className="break-words text-base font-medium">{p.texte}</p>
              {finie ? (
                <p className="break-words text-[15px] text-su-second">{!r ? "Pas vérifié" : r.etat === "bon" ? "C'est bon" : `Problème : ${r.mot ?? ""}`}</p>
              ) : (
                <>
                  <div role="group" aria-label={p.texte} className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      aria-pressed={r?.etat === "bon"}
                      className={r?.etat === "bon" ? `${FORME} border-emerald-700 bg-emerald-700 text-white` : BOUTON}
                      onClick={() => void garder(repondrePoint(page.points, reponses, { id: p.id, texte: p.texte, etat: "bon" }), false)}
                    >
                      C'est bon
                    </button>
                    <button
                      type="button"
                      aria-pressed={r?.etat === "probleme"}
                      className={r?.etat === "probleme" ? `${FORME} border-su-orange bg-su-orange text-su-carte` : BOUTON}
                      onClick={() => setProbleme(p.id)}
                    >
                      Problème
                    </button>
                  </div>
                  {r?.etat === "probleme" && <p className="break-words text-[15px] text-su-orange">{r.mot}</p>}
                </>
              )}
            </li>
          );
        })}
      </ul>
      {!finie && page.points.length > 0 && (
        <div className="space-y-1">
          <button type="button" className={PRINCIPAL} disabled={reste.length > 0} aria-describedby="ronde-reste" onClick={() => void garder(reponses, true)}>
            Ronde finie
          </button>
          <p id="ronde-reste" className="text-center text-sm text-su-second">
            {reste.length ? `Encore ${reste.length} point${reste.length > 1 ? "s" : ""}.` : ""}
          </p>
        </div>
      )}
      {enAttente && <p className="text-[15px] font-medium">Gardé sur ce téléphone, pas encore envoyé</p>}
      {probleme &&
        (() => {
          const p = page.points.find((x) => x.id === probleme)!;
          const r = reponses.find((x) => x.id === probleme);
          return (
            <FeuilleProbleme
              proprio={proprio}
              affaire={affaire}
              etapes={etapes}
              etapeDuJour={etapeDuJour}
              contact={contact}
              ronde={{
                point: p.texte,
                ...(r?.mot ? { motDepart: r.mot } : {}),
                surEnvoi: (cle, mot) =>
                  void garder(repondrePoint(page.points, reponses, { id: p.id, texte: p.texte, etat: "probleme", mot, envoi: cle }), false),
              }}
              onFermer={() => setProbleme(null)}
            />
          );
        })()}
    </section>
  );
}

// ---------------------------------------------------------------- Les feuilles

type Ecrire = { proprio: Proprio; affaire: AffaireRef; jour: string; onFermer: () => void };

function Fin({ dit, fini, envoi, libelle, actif, envoyer, onFermer }: {
  dit: string | null; fini: boolean; envoi: boolean; libelle: string; actif: boolean; envoyer: () => void; onFermer: () => void;
}) {
  return (
    <>
      {dit && <p role="status" className="rounded-xl border border-su-bleu bg-su-carte px-4 py-3 text-[15px] font-medium">{dit}</p>}
      {fini ? (
        <button type="button" className={PRINCIPAL} onClick={onFermer}>Revenir au chantier</button>
      ) : (
        <button type="button" className={PRINCIPAL} disabled={!actif || envoi} onClick={envoyer}>
          {envoi && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          {libelle}
        </button>
      )}
    </>
  );
}

function FeuilleDepannage({ proprio, affaire, jour, onFermer }: Ecrire) {
  const [quoi, setQuoi] = useState("");
  const [pourquoi, setPourquoi] = useState<Pourquoi | null>(null);
  const [servi, setServi] = useState("");
  const [par, setPar] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [tour] = useState(0);
  const un = usePhoto(proprio, tour), deux = usePhoto(proprio, tour);
  const [envoi, setEnvoi] = useState(false);
  const [dit, setDit] = useState<string | null>(null);
  const [fini, setFini] = useState(false);
  const envoyer = async () => {
    if (!pourquoi) return;
    setEnvoi(true);
    const n = await noterPermanence(
      proprio,
      `dep:${crypto.randomUUID()}`,
      {
        genre: "permanence", geste: "depannage", jour, affaire, quand: maintenant(),
        quoi: quoi.trim(), pourquoi, servi: servi.trim(), demande_par: par.trim(), ...(signature ? { signature } : {}),
      },
      [un.photo?.blob, deux.photo?.blob].filter((b): b is Blob => !!b),
    );
    setEnvoi(false);
    setDit(direNote(n));
    setFini(n.etat === "envoye" || n.etat === "garde");
  };
  return (
    <Feuille titre="J'ai dépanné" onFermer={onFermer}>
      {!fini && (
        <>
          <label className="block text-[15px] font-semibold">
            Quoi
            <textarea value={quoi} maxLength={500} rows={3} onChange={(e) => setQuoi(e.target.value)} className={`${CHAMP} p-3`} />
          </label>
          <fieldset className="space-y-1.5">
            <legend className="text-[15px] font-semibold">Pourquoi</legend>
            {POURQUOI.map((p) => (
              <label key={p.id} className="block cursor-pointer">
                <input type="radio" name="depannage-pourquoi" className="peer sr-only" checked={pourquoi === p.id} onChange={() => setPourquoi(p.id)} />
                <span className="flex min-h-[48px] items-center rounded-[10px] border border-su-filet bg-su-carte px-3 text-[15px] font-semibold peer-checked:border-su-bleu peer-checked:bg-su-bleu peer-checked:text-su-carte peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-su-bleu">
                  {p.nom}
                </span>
              </label>
            ))}
          </fieldset>
          <label className="block text-[15px] font-semibold">
            Ce qui a servi (facultatif, sans prix)
            <input value={servi} maxLength={300} onChange={(e) => setServi(e.target.value)} className={CHAMP} />
          </label>
          <label className="block text-[15px] font-semibold">
            Qui l'a demandé sur place (facultatif)
            <input value={par} maxLength={120} onChange={(e) => setPar(e.target.value)} className={CHAMP} />
          </label>
          <ChoisirPhoto p={un} libelle="Ajouter une photo (facultatif)" />
          {un.photo && <ChoisirPhoto p={deux} libelle="Ajouter une deuxième photo" />}
          <div className="space-y-1">
            <p className="text-[15px] font-semibold">Sa signature, si cette personne est là</p>
            <Signature onChange={setSignature} libelle="Signature de la personne qui l'a demandé" />
          </div>
        </>
      )}
      <Fin dit={dit} fini={fini} envoi={envoi} libelle="Envoyer le dépannage" actif={quoi.trim().length >= 2 && !!pourquoi} envoyer={() => void envoyer()} onFermer={onFermer} />
    </Feuille>
  );
}

function FeuilleRelais({ proprio, affaire, jour, onFermer }: Ecrire) {
  const [texte, setTexte] = useState("");
  const [tour] = useState(0);
  const p = usePhoto(proprio, tour);
  const [envoi, setEnvoi] = useState(false);
  const [dit, setDit] = useState<string | null>(null);
  const [fini, setFini] = useState(false);
  const envoyer = async () => {
    setEnvoi(true);
    const n = await noterPermanence(
      proprio,
      `relais:${crypto.randomUUID()}`,
      { genre: "permanence", geste: "relais", jour, affaire, quand: maintenant(), texte: texte.trim() },
      p.photo ? [p.photo.blob] : [],
    );
    setEnvoi(false);
    setDit(direNote(n));
    setFini(n.etat === "envoye" || n.etat === "garde");
  };
  return (
    <Feuille titre="Pour le suivant" onFermer={onFermer}>
      {!fini && (
        <>
          <p className="text-[15px] text-su-second" id="relais-rappel">{RAPPEL_RELAIS}</p>
          <label className="block text-[15px] font-semibold">
            Le mot pour le suivant
            <textarea value={texte} maxLength={500} rows={4} aria-describedby="relais-rappel relais-reste" onChange={(e) => setTexte(e.target.value)} className={`${CHAMP} p-3`} />
          </label>
          <p id="relais-reste" className="text-right text-sm text-su-second">{500 - texte.length} signes restants</p>
          <ChoisirPhoto p={p} libelle="Ajouter une photo (facultatif)" />
        </>
      )}
      <Fin dit={dit} fini={fini} envoi={envoi} libelle="Laisser ce mot" actif={texte.trim().length > 0} envoyer={() => void envoyer()} onFermer={onFermer} />
    </Feuille>
  );
}
