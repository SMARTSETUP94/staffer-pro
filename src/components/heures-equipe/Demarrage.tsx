/** Démarrer les heures : ce qui reste à faire, les téléphones à accepter avec leur fiche, les régimes à ranger. */
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dateCourte, personnesPrenom, pluriel, type PersonneEquipe } from "@/lib/heures-equipe";
import { REGIMES } from "@/lib/heures-mois";
import { Etats, rpcHeures, useLectureHeures, useRafraichirHeures } from "./commun";

type Demarrage = {
  debut: string;
  telephone: "ferme" | "ouvert";
  chefs_a_connecter: string[];
  telephones_confirmes: number;
  telephones_en_attente: number;
  regimes_intermittents: number;
  regimes_autres: number;
  sans_chef: number;
};
export type TelephoneReconnu = {
  intervenant_id: string;
  personne: string;
  telephone: string;
  demande: boolean;
  reliee: boolean;
  propositions: {
    employe_id: string;
    fiche: string;
    metier: string | null;
    sur: boolean;
    pourquoi: string;
    deja: boolean;
    /** Cette fiche a déjà un téléphone et des heures : il faut le code affiché sur l'écran de la personne. */
    code?: boolean;
  }[];
};
type PersonneRegime = PersonneEquipe & {
  regime_connu: boolean;
  contrat: string | null;
  propose: string | null;
};

function useAgir() {
  const rafraichir = useRafraichirHeures();
  const [occupe, setOccupe] = useState(false);
  const agir = async (f: () => Promise<unknown>, ok: string) => {
    setOccupe(true);
    try {
      await f();
      toast.success(ok);
      await rafraichir();
      return true;
    } catch (e) {
      toast.error((e as Error).message, { duration: 8000 });
      return false;
    } finally {
      setOccupe(false);
    }
  };
  return { occupe, agir };
}
const BLOC = "space-y-3 rounded-xl border border-border bg-card p-4";
const CHOIX = "h-11 w-full min-w-0 rounded-lg border border-input bg-card px-2 text-sm";

/** RH et administrateurs : la liste de contrôle. Chaque ligne se règle dans l'application, jamais toute seule. */
export function ResteAFaire() {
  const q = useLectureHeures<Demarrage>(["demarrage"], "heures_demarrage");
  const d = q.data;
  if (!d) return null;
  const regimes = d.regimes_intermittents + d.regimes_autres;
  const points: { fait: boolean; titre: string; detail: string }[] = [
    {
      fait: d.telephone === "ouvert",
      titre:
        d.telephone === "ouvert"
          ? "L'accès par téléphone est ouvert"
          : "Ouvrir l'accès par téléphone",
      detail:
        d.telephone === "ouvert"
          ? `${pluriel(d.telephones_confirmes, "téléphone")} confirmé${d.telephones_confirmes > 1 ? "s" : ""}.`
          : "Le bouton est plus bas, dans « Tous les téléphones ». Avant cela, personne ne peut demander ses heures.",
    },
    {
      fait: d.telephones_en_attente === 0,
      titre: d.telephones_en_attente
        ? `${pluriel(d.telephones_en_attente, "téléphone")} à accepter`
        : "Aucun téléphone en attente",
      detail: d.telephones_en_attente ? "Juste en dessous, avec la fiche proposée." : "",
    },
    {
      fait: d.chefs_a_connecter.length === 0,
      titre: d.chefs_a_connecter.length
        ? `Jamais connecté : ${personnesPrenom(d.chefs_a_connecter)}`
        : "Tous les chefs ont ouvert leur compte",
      detail: d.chefs_a_connecter.length
        ? "Les heures de son équipe attendent. Renvoyez l'invitation, ou choisissez un remplaçant plus bas."
        : "",
    },
    {
      fait: regimes === 0,
      titre: regimes ? `${pluriel(regimes, "personne")} à ranger` : "Tous les régimes sont rangés",
      detail: regimes
        ? d.regimes_intermittents
          ? `Dont ${pluriel(d.regimes_intermittents, "intermittent")}, à ranger d'un geste en bas de page.`
          : "En bas de page."
        : "",
    },
    {
      fait: d.sans_chef === 0,
      titre: d.sans_chef
        ? `${pluriel(d.sans_chef, "ligne")} sans chef pour valider`
        : "Chaque heure reçue a son chef",
      detail: d.sans_chef
        ? "Souvent du temps de bureau sans chantier : la RH ou un administrateur le valide dans « Valider la semaine »."
        : "",
    },
  ];
  const restent = points.filter((p) => !p.fait).length;
  return (
    <section aria-label="Pour démarrer" className={BLOC}>
      <h2 className="text-base font-semibold">
        {restent ? `Pour démarrer : ${pluriel(restent, "point")} à régler` : "Tout est prêt"}
      </h2>
      <p className="text-sm text-muted-foreground">
        Les heures se comptent dans Staffing à partir du {dateCourte(d.debut)}.
      </p>
      <ul className="divide-y divide-border">
        {points.map((p) => (
          <li key={p.titre} className="flex items-start gap-3 py-2.5">
            <span
              className={`mt-0.5 w-16 flex-none rounded-full text-center px-2 py-0.5 text-xs font-medium ${p.fait ? "bg-emerald-500/15 text-emerald-800" : "bg-amber-500/20 text-amber-900"}`}
            >
              {p.fait ? "Fait" : "À faire"}
            </span>
            <span className="min-w-0">
              <span className="block font-medium">{p.titre}</span>
              {p.detail && <span className="block text-sm text-muted-foreground">{p.detail}</span>}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Relier et confirmer en un geste. « Reconnu » : le numéro ET le nom sont ceux de la fiche. */
export function TelephonesReconnus({ total }: { total: boolean }) {
  const q = useLectureHeures<TelephoneReconnu[]>(["reconnus"], "heures_telephones_reconnus");
  const { occupe, agir } = useAgir();
  const [choix, setChoix] = useState<Record<string, string>>({});
  const [coches, setCoches] = useState<Set<string>>(new Set());
  const [codes, setCodes] = useState<Record<string, string>>({});
  const liste = q.data ?? [];
  const sure = (x: TelephoneReconnu) => x.propositions.find((p) => p.sur);
  const reconnus = liste.filter(sure);
  const autres = liste.filter((x) => !sure(x));
  // Présélectionnée seulement si le nom est le même et qu'une seule fiche le porte ; sinon, quelqu'un choisit.
  const ficheDe = (x: TelephoneReconnu) =>
    choix[x.intervenant_id] ??
    (x.propositions.length === 1 && (x.reliee || x.propositions[0]!.pourquoi.startsWith("même nom"))
      ? x.propositions[0]!.employe_id
      : "");
  const retenueDe = (x: TelephoneReconnu) =>
    x.propositions.find((p) => p.employe_id === ficheDe(x));
  // Un code se demande à la personne : ces lignes s'acceptent une par une, jamais en lot.
  const sansCode = autres.filter((x) => !retenueDe(x)?.code);
  const memeNom = sansCode.filter((x) => retenueDe(x)?.deja === false);
  const selection = sansCode
    .filter((x) => coches.has(x.intervenant_id) && ficheDe(x))
    .map((x) => ({ intervenant_id: x.intervenant_id, employe_id: ficheDe(x) }));
  if (!liste.length) return null;
  const accepter = (l: { intervenant_id: string; employe_id: string; code?: string }[]) =>
    agir(
      () => rpcHeures("heures_telephones_accepter", { _liste: l }),
      `${pluriel(l.length, "téléphone")} accepté${l.length > 1 ? "s" : ""}.`,
    );
  return (
    <section aria-label="Téléphones à accepter" className={BLOC}>
      <h2 className="text-base font-semibold">Téléphones à accepter</h2>
      {reconnus.length > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 flex-1 basis-56 text-sm text-muted-foreground">
              Reconnus : le numéro et le nom sont ceux de la fiche.
            </p>
            <Button
              className="h-11"
              disabled={occupe}
              onClick={() =>
                void accepter(
                  reconnus.map((x) => ({
                    intervenant_id: x.intervenant_id,
                    employe_id: sure(x)!.employe_id,
                  })),
                )
              }
            >
              Accepter {reconnus.length > 1 ? `les ${reconnus.length} reconnus` : "le reconnu"}
            </Button>
          </div>
          <ul className="divide-y divide-border">
            {reconnus.map((x) => (
              <li key={x.intervenant_id} className="py-2">
                <span className="block font-medium">
                  {x.personne}{" "}
                  {x.demande && (
                    <span className="text-sm font-semibold text-amber-800">demande l'accès</span>
                  )}
                </span>
                <span className="block text-[13px] text-muted-foreground">
                  {x.telephone} · fiche {sure(x)!.fiche}
                  {sure(x)!.metier ? `, ${sure(x)!.metier}` : ""} · {sure(x)!.pourquoi}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {autres.length > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <p className="min-w-0 flex-1 basis-56 text-sm text-muted-foreground">
              {!sansCode.length
                ? "Un nouveau téléphone : il s'ouvre avec le code affiché sur l'écran de la personne."
                : total
                  ? "À vérifier : lisez le numéro, choisissez la fiche si besoin, cochez, puis acceptez."
                  : "À vérifier par la RH ou un administrateur : la raison est écrite sous chaque fiche."}
            </p>
            {total && sansCode.length > 0 && (
              <span className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  className="h-11"
                  disabled={occupe || !memeNom.length}
                  onClick={() => setCoches(new Set(memeNom.map((x) => x.intervenant_id)))}
                >
                  Cocher les mêmes noms ({memeNom.length})
                </Button>
                <Button
                  className="h-11"
                  disabled={occupe || !selection.length}
                  onClick={async () => {
                    if (await accepter(selection)) setCoches(new Set());
                  }}
                >
                  Accepter la sélection{selection.length ? ` (${selection.length})` : ""}
                </Button>
              </span>
            )}
          </div>
          <ul className="divide-y divide-border">
            {autres.map((x) => {
              const id = ficheDe(x);
              const retenue = retenueDe(x);
              const peut = !!id && (total || x.reliee);
              const code = (codes[x.intervenant_id] ?? "").replace(/\D/g, "");
              return (
                <li
                  key={x.intervenant_id}
                  className="grid grid-cols-[2.75rem_minmax(0,1fr)] gap-x-1 gap-y-2 py-2.5 sm:grid-cols-[2.75rem_minmax(0,1fr)_minmax(0,1.3fr)] sm:items-center"
                >
                  <label className="flex h-11 w-11 items-center justify-center">
                    <input
                      type="checkbox"
                      className="h-5 w-5 accent-primary disabled:opacity-40"
                      aria-label={`Accepter ${x.personne}`}
                      disabled={occupe || !peut || !total || retenue?.code}
                      checked={peut && !retenue?.code && coches.has(x.intervenant_id)}
                      onChange={(e) =>
                        setCoches((c) => {
                          const n = new Set(c);
                          if (e.target.checked) n.add(x.intervenant_id);
                          else n.delete(x.intervenant_id);
                          return n;
                        })
                      }
                    />
                  </label>
                  <span className="min-w-0">
                    <span className="block font-medium">{x.personne}</span>
                    <span className="block text-[13px] text-muted-foreground">
                      {x.telephone}
                      {x.demande ? " · demande l'accès" : ""}
                    </span>
                  </span>
                  {x.propositions.length === 0 ? (
                    <span className="col-start-2 text-sm text-muted-foreground sm:col-start-3">
                      Aucune fiche à ce nom : à créer dans « Employés ».
                    </span>
                  ) : (
                    <span className="col-start-2 min-w-0 space-y-1 sm:col-start-3">
                      <select
                        aria-label={`Fiche de ${x.personne}`}
                        disabled={occupe || !total || x.reliee}
                        value={id}
                        onChange={(e) =>
                          setChoix((c) => ({ ...c, [x.intervenant_id]: e.target.value }))
                        }
                        className={CHOIX}
                      >
                        <option value="">Choisir la fiche…</option>
                        {x.propositions.map((p) => (
                          <option key={p.employe_id} value={p.employe_id}>
                            {p.fiche}
                            {p.metier ? `, ${p.metier}` : ""}
                          </option>
                        ))}
                      </select>
                      <span className="block text-[13px] text-amber-800">
                        {retenue
                          ? `${retenue.pourquoi}${retenue.deja ? " · remplacera son ancien téléphone" : ""}`
                          : x.propositions[0]!.pourquoi}
                      </span>
                    </span>
                  )}
                  {retenue?.code && peut && (
                    <form
                      className="flex flex-wrap items-center gap-2 rounded-lg bg-muted/60 p-2.5 [grid-column:2/-1]"
                      onSubmit={(e) => {
                        e.preventDefault();
                        void accepter([{ intervenant_id: x.intervenant_id, employe_id: id, code }]);
                      }}
                    >
                      <span className="min-w-0 flex-1 basis-56 text-sm">
                        {x.demande
                          ? "Nouveau téléphone, et des heures déjà notées. Demandez-lui le code affiché sur son écran."
                          : "Nouveau téléphone, et des heures déjà notées. Son code s'affichera quand il demandera ses heures."}
                      </span>
                      <Input
                        className="h-11 w-24 text-center text-lg tabular-nums tracking-[0.15em]"
                        inputMode="numeric"
                        autoComplete="off"
                        maxLength={5}
                        placeholder="0000"
                        aria-label={`Code affiché sur l'écran de ${x.personne}`}
                        value={codes[x.intervenant_id] ?? ""}
                        onChange={(e) =>
                          setCodes((c) => ({ ...c, [x.intervenant_id]: e.target.value }))
                        }
                      />
                      <Button
                        type="submit"
                        className="h-11"
                        disabled={occupe || code.length !== 4}
                        aria-label={`Accepter ${x.personne} avec son code`}
                      >
                        Accepter
                      </Button>
                    </form>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

/** Le régime de chacun, pour le calcul du mois. Une proposition ne vaut rien tant qu'on n'a pas cliqué. */
export function Regimes() {
  const [voir, setVoir] = useState(false);
  const q = useLectureHeures<PersonneRegime[]>(["regimes"], "heures_regimes_lire");
  const { occupe, agir } = useAgir();
  const [choix, setChoix] = useState<Record<string, string>>({});
  const tous = q.data ?? [];
  const aRanger = tous.filter((p) => !p.regime_connu);
  const inter = aRanger.filter((p) => p.propose === "intermittent");
  const autres = aRanger.filter((p) => p.propose !== "intermittent");
  const prets = autres
    .map((p) => ({ employe_id: p.employe_id, regime: choix[p.employe_id] ?? p.propose ?? "" }))
    .filter((x) => x.regime);
  const definir = async (l: { employe_id: string; regime: string }[]) => {
    if (
      await agir(
        () => rpcHeures("heures_regimes_definir", { _liste: l }),
        `${pluriel(l.length, "personne")} rangée${l.length > 1 ? "s" : ""}.`,
      )
    )
      setChoix({});
  };
  return (
    <section aria-label="Régimes" className={BLOC}>
      <h2 className="text-base font-semibold">Régimes</h2>
      <p className="text-sm text-muted-foreground">
        Le régime dit comment « Le mois » compte les heures de chacun. C'est à la RH de choisir.
      </p>
      <Etats chargement={q.isLoading} erreur={q.error}>
        {!aRanger.length && (
          <p className="text-sm">
            Tout le monde est rangé. Un changement se fait dans « Le mois ».
          </p>
        )}
        {inter.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <span className="min-w-0 flex-1 basis-56">
              <span className="block font-medium">
                {pluriel(inter.length, "personne")} en contrat d'intermittent
              </span>
              <button
                type="button"
                aria-expanded={voir}
                className="min-h-11 text-sm text-primary underline"
                onClick={() => setVoir((v) => !v)}
              >
                {voir ? "Cacher les noms" : "Voir les noms"}
              </button>
            </span>
            <Button
              variant="outline"
              className="h-11"
              disabled={occupe}
              onClick={() =>
                void definir(
                  inter.map((p) => ({ employe_id: p.employe_id, regime: "intermittent" })),
                )
              }
            >
              Tous en intermittent
            </Button>
            {voir && (
              <p className="basis-full text-sm text-muted-foreground">
                {inter.map((p) => p.personne).join(", ")}
              </p>
            )}
          </div>
        )}
        {autres.length > 0 && (
          <div className="space-y-2 border-t border-border pt-3">
            <ul className="divide-y divide-border">
              {autres.map((p) => (
                <li
                  key={p.employe_id}
                  className="grid gap-2 py-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,16rem)] sm:items-center"
                >
                  <span className="min-w-0">
                    <span className="block font-medium">{p.personne}</span>
                    <span className="block text-[13px] text-muted-foreground">
                      {[p.metier, p.contrat, p.apprenti ? "apprenti" : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <select
                    aria-label={`Régime de ${p.personne}`}
                    disabled={occupe}
                    value={choix[p.employe_id] ?? p.propose ?? ""}
                    onChange={(e) => setChoix((c) => ({ ...c, [p.employe_id]: e.target.value }))}
                    className={CHOIX}
                  >
                    <option value="">Choisir…</option>
                    {REGIMES.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
            <Button
              className="h-11"
              disabled={occupe || !prets.length}
              onClick={() => void definir(prets)}
            >
              Enregistrer {pluriel(prets.length, "régime")}
            </Button>
          </div>
        )}
      </Etats>
    </section>
  );
}
