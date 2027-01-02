/**
 * « Mon planning répond » : « Ton planning a bougé », « Je viens » ou « Signaler un souci », « Demander un congé ».
 * Les règles sont dans la base ; un refus s'affiche tel quel. Sans réseau, seul « J'ai vu » part plus tard.
 */
import { useId, useState } from "react";
import { insecable } from "@/lib/mon-planning";
import {
  PHRASE_REPONSE,
  phraseBouge,
  phraseDemande,
  STATUT_DEMANDE,
  type Bouge,
  type Demande,
  type PageRepond,
  type SurEtape,
} from "@/lib/planning-repond";
import { useSansReseau } from "@/components/hors-ligne/useSansReseau";
import type { ApiRepond, ReponseGeste } from "./adaptateurs-heures";

const CARTE = "rounded-xl border border-su-filet bg-su-carte px-4 py-3.5";
const FORME =
  "min-h-[48px] rounded-[10px] border bg-su-carte px-4 text-[15px] font-semibold disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-su-bleu";
const BOUTON = `${FORME} border-su-filet text-su-texte`;
const BOUTON_BLEU = `${FORME} border-su-bleu text-su-profond`;
const PLEIN = `${FORME} border-su-bleu !bg-su-bleu text-su-carte`;
const CHAMP =
  "min-h-[48px] w-full min-w-0 rounded-[10px] border border-su-filet bg-su-carte px-3 text-base text-su-texte focus-visible:outline-2 focus-visible:outline-su-bleu";
const SANS = "Demande du réseau.";

/** Un geste envoyé à la base : la page revient à jour, ou la phrase du refus. */
function useGeste(surPage: (p: PageRepond) => void) {
  const [encours, setEncours] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  const faire = async (geste: () => Promise<ReponseGeste>) => {
    setEncours(true);
    setRefus(null);
    try {
      const r = await geste();
      if ("erreur" in r) {
        setRefus(r.erreur);
        return false;
      }
      surPage(r);
      return true;
    } catch (e) {
      setRefus((e as Error).message);
      return false;
    } finally {
      setEncours(false);
    }
  };
  return { encours, refus, faire };
}
const Refus = ({ texte }: { texte: string | null }) =>
  texte ? (
    <p role="alert" className="text-[15px] font-medium text-su-orange">
      {texte}
    </p>
  ) : null;

export function PlanningBouge({
  liste,
  onVu,
}: {
  liste: Bouge[];
  onVu: () => Promise<void>;
}) {
  const [encours, setEncours] = useState(false);
  const [refus, setRefus] = useState<string | null>(null);
  if (!liste.length) return null;
  return (
    <section
      aria-label="Ton planning a bougé"
      className="space-y-2 rounded-xl border-2 border-su-orange bg-su-carte px-4 py-3"
    >
      <h2 className="font-semibold">Ton planning a bougé</h2>
      <ul className="space-y-1.5 text-[15px]">
        {liste.map((b, i) => {
          const p = phraseBouge(b);
          return (
            <li key={i} className="break-words">
              <strong className="font-semibold">{p.genre} :</strong> {insecable(p.texte)}
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        className={`${BOUTON} w-full`}
        disabled={encours}
        onClick={async () => {
          setEncours(true);
          setRefus(null);
          try {
            await onVu();
          } catch (e) {
            setRefus((e as Error).message);
          } finally {
            setEncours(false);
          }
        }}
      >
        J'ai vu
      </button>
      <Refus texte={refus} />
    </section>
  );
}

/** Sous une étape à venir : intermittent ou prestataire répond ; un salarié signale un souci. */
export function ReponseEtape({
  etape,
  nom,
  sur,
  mode,
  api,
  surPage,
}: {
  etape: string;
  /** « Montage, 7101 Vitrine » : pour dire de quelle étape il s'agit au lecteur d'écran. */
  nom: string;
  sur: SurEtape;
  mode: PageRepond["mode"];
  api: ApiRepond;
  surPage: (p: PageRepond) => void;
}) {
  const sansReseau = useSansReseau();
  const [saisie, setSaisie] = useState<"non" | "souci" | null>(null);
  const [mot, setMot] = useState("");
  const { encours, refus, faire } = useGeste(surPage);
  const champ = useId();
  const etat = sur.etat;
  const bloque = encours || sansReseau;
  const envoyer = async (reponse: "oui" | "non" | "souci", texte: string) => {
    if (await faire(() => api.repondre(etape, reponse, texte))) {
      setSaisie(null);
      setMot("");
    }
  };
  if (sur.commence)
    return etat ? <p className="text-[15px] font-medium">{PHRASE_REPONSE[etat === "a_redemander" ? "oui" : etat]}</p> : null;
  return (
    <div role="group" aria-label={`Ma réponse : ${nom}`} className="space-y-2 border-t border-su-filet pt-2">
      <p
        role="status"
        className={`text-[15px] font-medium ${etat === "a_redemander" ? "text-su-orange" : ""}`}
      >
        {etat ? PHRASE_REPONSE[etat] : mode === "reponse" ? "Tu viens ?" : ""}
        {sur.mot && <span className="block break-words font-normal text-su-second">« {sur.mot} »</span>}
      </p>
      {!saisie && (
        <div className="flex flex-wrap gap-2">
          {mode === "reponse" ? (
            <>
              <button
                type="button"
                aria-pressed={etat === "oui"}
                className={`${etat === "oui" ? PLEIN : BOUTON_BLEU} flex-1`}
                disabled={bloque}
                onClick={() => void envoyer("oui", "")}
              >
                Je viens
              </button>
              <button
                type="button"
                aria-pressed={etat === "non"}
                className={`${BOUTON} flex-1`}
                disabled={bloque}
                onClick={() => {
                  setMot(etat === "non" ? (sur.mot ?? "") : "");
                  setSaisie("non");
                }}
              >
                Je ne peux pas
              </button>
            </>
          ) : (
            <button
              type="button"
              className={`${BOUTON} w-full`}
              disabled={bloque}
              onClick={() => {
                setMot(sur.mot ?? "");
                setSaisie("souci");
              }}
            >
              Signaler un souci
            </button>
          )}
        </div>
      )}
      {saisie && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            void envoyer(saisie, mot);
          }}
        >
          <label htmlFor={champ} className="block text-[15px] font-medium">
            {saisie === "non" ? "Un mot court (facultatif)" : "Le souci, en un mot"}
            <span className="block text-sm font-normal text-su-second">N'écris rien sur ta santé.</span>
          </label>
          <input
            id={champ}
            className={CHAMP}
            value={mot}
            maxLength={200}
            required={saisie === "souci"}
            autoFocus
            onChange={(e) => setMot(e.target.value)}
          />
          <div className="flex gap-2">
            <button type="submit" className={`${BOUTON_BLEU} flex-1`} disabled={bloque}>
              {saisie === "non" ? "Dire que je ne peux pas" : "Envoyer le souci"}
            </button>
            <button type="button" className={`${BOUTON} flex-none`} onClick={() => setSaisie(null)}>
              Annuler
            </button>
          </div>
        </form>
      )}
      {sansReseau && <p className="text-sm text-su-second">{SANS}</p>}
      <Refus texte={refus} />
    </div>
  );
}

export function Conges({
  peut,
  demandes,
  aujourdhui,
  api,
  surPage,
}: {
  peut: boolean;
  demandes: Demande[];
  aujourdhui: string;
  api: ApiRepond;
  surPage: (p: PageRepond) => void;
}) {
  const sansReseau = useSansReseau();
  const [ouvert, setOuvert] = useState(false);
  const { encours, refus, faire } = useGeste(surPage);
  if (!peut && !demandes.length) return null;
  return (
    <section aria-label="Mes congés" className={`${CARTE} space-y-3`}>
      <h2 className="font-sora text-lg font-semibold">Mes congés</h2>
      {demandes.length > 0 && (
        <ul className="space-y-2">
          {demandes.map((d) => (
            <li key={d.id} className="space-y-1 rounded-lg bg-su-fond px-3 py-2 text-[15px]">
              <span className="block font-medium">{phraseDemande(d)}</span>
              <span className="block break-words">
                {STATUT_DEMANDE[d.statut]}
                {d.statut === "refusee" && d.reponse_mot ? ` : ${d.reponse_mot}` : ""}
              </span>
              {d.statut === "demandee" && (
                <button
                  type="button"
                  className={`${BOUTON} w-full`}
                  disabled={encours || sansReseau}
                  aria-label={`Retirer ma demande : ${phraseDemande(d)}`}
                  onClick={() => void faire(() => api.retirer(d.id))}
                >
                  Retirer ma demande
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {peut && !ouvert && (
        <button type="button" className={`${BOUTON_BLEU} w-full`} disabled={sansReseau} onClick={() => setOuvert(true)}>
          Demander un congé
        </button>
      )}
      {peut && ouvert && (
        <NouveauConge
          aujourdhui={aujourdhui}
          bloque={encours || sansReseau}
          onAnnuler={() => setOuvert(false)}
          onEnvoyer={async (d) => {
            if (await faire(() => api.demander(d))) setOuvert(false);
          }}
        />
      )}
      {peut && sansReseau && <p className="text-sm text-su-second">{SANS}</p>}
      <Refus texte={refus} />
      <p className="text-sm text-su-second">Ton solde n'est pas dans Staffing : demande-le à la RH.</p>
    </section>
  );
}

function NouveauConge({
  aujourdhui,
  bloque,
  onEnvoyer,
  onAnnuler,
}: {
  aujourdhui: string;
  bloque: boolean;
  onEnvoyer: (d: Parameters<ApiRepond["demander"]>[0]) => Promise<void>;
  onAnnuler: () => void;
}) {
  const [du, setDu] = useState("");
  const [au, setAu] = useState("");
  const [demi, setDemi] = useState<"" | "AM" | "PM">("");
  const [type, setType] = useState<"conges" | "rtt">("conges");
  const [mot, setMot] = useState("");
  // Une clé par demande : un double appui ou un réseau hésitant n'en crée pas deux.
  const [cle, setCle] = useState(() => crypto.randomUUID());
  const ids = useId();
  const unJour = !!du && du === au;
  const change = <T,>(f: (v: T) => void) => (v: T) => {
    f(v);
    setCle(crypto.randomUUID());
  };
  return (
    <form
      aria-label="Demander un congé"
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        void onEnvoyer({ du, au, demi: unJour && demi ? demi : null, type, mot, cle });
      }}
    >
      <fieldset className="flex gap-2">
        <legend className="sr-only">Type</legend>
        {(
          [
            ["conges", "Congé"],
            ["rtt", "RTT"],
          ] as const
        ).map(([v, libelle]) => (
          <label
            key={v}
            className={`flex min-h-[48px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-[10px] border px-3 font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-su-bleu ${type === v ? "border-su-bleu text-su-profond" : "border-su-filet"}`}
          >
            <input type="radio" name={`${ids}-type`} value={v} checked={type === v} onChange={() => change(setType)(v)} />
            {libelle}
          </label>
        ))}
      </fieldset>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
        <label className="block min-w-0 text-[15px] font-medium">
          Du
          <input
            type="date"
            className={CHAMP}
            required
            min={aujourdhui}
            value={du}
            onChange={(e) => {
              const v = e.target.value;
              change(setDu)(v);
              if (!au || au < v) setAu(v);
            }}
          />
        </label>
        <label className="block min-w-0 text-[15px] font-medium">
          Au
          <input type="date" className={CHAMP} required min={du || aujourdhui} value={au} onChange={(e) => change(setAu)(e.target.value)} />
        </label>
      </div>
      {unJour && (
        <label className="block text-[15px] font-medium">
          Demi-journée
          <select className={CHAMP} value={demi} onChange={(e) => change(setDemi)(e.target.value as "" | "AM" | "PM")}>
            <option value="">Toute la journée</option>
            <option value="AM">Le matin</option>
            <option value="PM">L'après-midi</option>
          </select>
        </label>
      )}
      <label className="block text-[15px] font-medium">
        Un mot (facultatif)
        <span className="block text-sm font-normal text-su-second">N'écris rien sur ta santé.</span>
        <input className={CHAMP} value={mot} maxLength={200} onChange={(e) => change(setMot)(e.target.value)} />
      </label>
      <p className="text-[15px] text-su-second">Pour un arrêt maladie, préviens ton chef et la RH.</p>
      <div className="flex gap-2">
        <button type="submit" className={`${BOUTON_BLEU} flex-1`} disabled={bloque}>
          Envoyer la demande
        </button>
        <button type="button" className={`${BOUTON} flex-none`} onClick={onAnnuler}>
          Annuler
        </button>
      </div>
    </form>
  );
}
