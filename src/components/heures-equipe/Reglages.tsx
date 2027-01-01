/** Réglages des heures : chefs par défaut, téléphones à confirmer, ouverture à tout le monde. */
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { aujourdhuiParisIso, pluriel, type PersonneDuJour } from "@/lib/heures-equipe";
import { Etats, rpcHeures, useLectureHeures, useRafraichirHeures } from "./commun";
import { Regimes, ResteAFaire, TelephonesReconnus } from "./Demarrage";
import { ReglagesHorsLigne } from "./ReglagesHorsLigne";

export type ReglagesHeures = {
  total: boolean;
  telephone: "ferme" | "ouvert";
  chefs: {
    perimetre: "atelier" | "terrain";
    metier_id: number | null;
    metier: string;
    employe_id: string | null;
    chef: string | null;
    chef_compte: boolean | null;
    remplacant_id: string | null;
    remplacant: string | null;
  }[];
  telephones: {
    intervenant_id: string;
    personne: string;
    telephone: string;
    fiche: string | null;
    metier: string | null;
    statut: "demande" | "confirme" | "refuse" | null;
    demande_le: string | null;
    /** Un nouveau téléphone sur une fiche qui a déjà des heures : il s'accepte plus haut, avec son code. */
    code?: boolean;
  }[];
};
const STATUT = { demande: "Demande d'accès", confirme: "Confirmé", refuse: "Refusé" } as const;

export function Reglages() {
  const q = useLectureHeures<ReglagesHeures>(["reglages"], "heures_reglages");
  const personnes = useLectureHeures<PersonneDuJour[]>(
    ["personnes", "reglages"],
    "heures_equipe_personnes",
    { _jour: aujourdhuiParisIso() },
    q.data?.total === true,
  );
  const rafraichir = useRafraichirHeures();
  const [occupe, setOccupe] = useState(false);
  const [coches, setCoches] = useState<Set<string>>(new Set());
  const [texte, setTexte] = useState("");

  const agir = async (f: () => Promise<unknown>, ok: string) => {
    setOccupe(true);
    try {
      await f();
      toast.success(ok);
      setCoches(new Set());
      await rafraichir();
    } catch (e) {
      toast.error((e as Error).message, { duration: 8000 });
    } finally {
      setOccupe(false);
    }
  };
  const decider = (ids: string[], confirmer: boolean) =>
    agir(
      () => rpcHeures("heures_telephones_decider", { _ids: ids, _confirmer: confirmer }),
      confirmer
        ? `${pluriel(ids.length, "téléphone")} confirmé${ids.length > 1 ? "s" : ""}.`
        : "Téléphone refusé.",
    );

  const data = q.data;
  const t = texte.trim().toLowerCase();
  const telephones = (data?.telephones ?? []).filter(
    (x) => !t || `${x.personne} ${x.fiche ?? ""}`.toLowerCase().includes(t),
  );

  return (
    <Etats chargement={q.isLoading} erreur={q.error}>
      {data && (
        <div className="space-y-6">
          {data.total && <ResteAFaire />}
          <TelephonesReconnus total={data.total} />
          <section
            aria-label="Chefs par défaut"
            className="space-y-3 rounded-xl border border-border bg-card p-4"
          >
            <h2 className="text-base font-semibold">Chefs par défaut</h2>
            <p className="text-sm text-muted-foreground">
              Un rôle nommé sur le chantier passe avant. Sans chef ici : le chef de projet valide,
              sinon le chargé d'affaires.
            </p>
            <ul className="divide-y divide-border">
              {data.chefs.map((c) => {
                const definir = (employe: string | null, remplacant: string | null) =>
                  agir(
                    () =>
                      rpcHeures("heures_chef_definir", {
                        _perimetre: c.perimetre,
                        _metier: c.metier_id,
                        _employe: employe,
                        _remplacant: remplacant,
                      }),
                    "Chef enregistré.",
                  );
                const options = (actuel: string | null, nom: string | null) => {
                  const l = (personnes.data ?? []).map((p) => ({
                    id: p.employe_id,
                    nom: p.personne,
                  }));
                  if (actuel && nom && !l.some((x) => x.id === actuel))
                    l.unshift({ id: actuel, nom });
                  return l;
                };
                return (
                  <li
                    key={`${c.perimetre}-${c.metier_id ?? "t"}`}
                    className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)] sm:items-center"
                  >
                    <span className="font-medium">{c.metier}</span>
                    {data.total ? (
                      <>
                        <select
                          aria-label={`Chef, ${c.metier}`}
                          disabled={occupe}
                          value={c.employe_id ?? ""}
                          onChange={(e) =>
                            void definir(
                              e.target.value || null,
                              e.target.value ? c.remplacant_id : null,
                            )
                          }
                          className="h-11 w-full min-w-0 rounded-lg border border-input bg-card px-2 text-sm"
                        >
                          <option value="">Sans chef : le chef de projet valide</option>
                          {options(c.employe_id, c.chef).map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.nom}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label={`Remplaçant, ${c.metier}`}
                          disabled={occupe || !c.employe_id}
                          value={c.remplacant_id ?? ""}
                          onChange={(e) => void definir(c.employe_id, e.target.value || null)}
                          className="h-11 w-full min-w-0 rounded-lg border border-input bg-card px-2 text-sm disabled:opacity-50"
                        >
                          <option value="">Sans remplaçant</option>
                          {options(c.remplacant_id, c.remplacant)
                            .filter((p) => p.id !== c.employe_id)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.nom}
                              </option>
                            ))}
                        </select>
                      </>
                    ) : (
                      <span className="text-sm sm:col-span-2">
                        {c.chef ?? "Sans chef : le chef de projet valide"}
                        {c.remplacant ? ` · remplaçant ${c.remplacant}` : ""}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

          <section
            aria-label="Téléphones"
            className="space-y-3 rounded-xl border border-border bg-card p-4"
          >
            <h2 className="text-base font-semibold">Tous les téléphones</h2>
            <p className="text-sm text-muted-foreground">
              Un téléphone ne montre des heures qu'une fois confirmé. Un appareil perdu ou prêté : «
              Refuser » lui retire l'accès aussitôt.
            </p>
            {data.total && (
              <label className="flex min-h-11 items-center gap-3">
                <Switch
                  checked={data.telephone === "ouvert"}
                  disabled={occupe}
                  onCheckedChange={(v) =>
                    void agir(
                      () =>
                        rpcHeures("heures_option_definir", {
                          _cle: "telephone",
                          _valeur: v ? "ouvert" : "ferme",
                        }),
                      v
                        ? "Tout le monde peut demander l'accès."
                        : "Seuls les téléphones confirmés gardent l'accès.",
                    )
                  }
                />
                <span className="text-sm font-medium">
                  Tout le monde peut demander l'accès à ses heures
                </span>
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              <Input
                className="h-11 max-w-64"
                aria-label="Chercher un téléphone"
                placeholder="Chercher une personne"
                value={texte}
                onChange={(e) => setTexte(e.target.value)}
              />
              <Button
                className="h-11"
                disabled={!coches.size || occupe}
                onClick={() => void decider([...coches], true)}
              >
                Confirmer la sélection{coches.size ? ` (${coches.size})` : ""}
              </Button>
            </div>
            {!telephones.length ? (
              <p className="py-4 text-center text-sm text-muted-foreground">
                {data.telephones.length
                  ? "Aucune personne trouvée."
                  : "Personne n'a encore ouvert la page Dispos sur un téléphone."}
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {telephones.map((x) => (
                  <li
                    key={x.intervenant_id}
                    className="flex flex-wrap items-center gap-x-3 gap-y-2 py-2"
                  >
                    <label className="flex h-11 w-8 items-center justify-center">
                      <input
                        type="checkbox"
                        className="h-5 w-5 accent-primary"
                        aria-label={`Sélectionner ${x.personne}`}
                        disabled={!x.fiche || x.statut === "confirme" || x.code}
                        checked={coches.has(x.intervenant_id)}
                        onChange={(e) =>
                          setCoches((s) => {
                            const n = new Set(s);
                            if (e.target.checked) n.add(x.intervenant_id);
                            else n.delete(x.intervenant_id);
                            return n;
                          })
                        }
                      />
                    </label>
                    <div className="min-w-0 flex-1 basis-40">
                      <span className="block font-medium">{x.personne}</span>
                      <span className="block text-[13px] text-muted-foreground">
                        {x.telephone}
                        {x.fiche
                          ? ` · fiche ${x.fiche}${x.metier ? `, ${x.metier}` : ""}`
                          : " · pas reliée à une fiche salarié"}
                      </span>
                      {x.code && x.statut !== "confirme" && (
                        <span className="block text-[13px] text-amber-800">
                          Nouveau téléphone : à accepter plus haut, avec son code.
                        </span>
                      )}
                    </div>
                    <span
                      className={`text-sm ${x.statut === "demande" ? "font-semibold text-amber-800" : "text-muted-foreground"}`}
                    >
                      {x.statut ? STATUT[x.statut] : "Pas d'accès"}
                    </span>
                    <span className="flex gap-2">
                      {x.statut !== "confirme" && !x.code && (
                        <Button
                          variant="outline"
                          className="h-11"
                          disabled={!x.fiche || occupe}
                          aria-label={`Confirmer ${x.personne}`}
                          onClick={() => void decider([x.intervenant_id], true)}
                        >
                          Confirmer
                        </Button>
                      )}
                      {x.statut !== "refuse" && x.statut !== null && (
                        <Button
                          variant="ghost"
                          className="h-11"
                          disabled={occupe}
                          aria-label={`Refuser ${x.personne}`}
                          onClick={() => void decider([x.intervenant_id], false)}
                        >
                          Refuser
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          {data.total && <ReglagesHorsLigne personnes={personnes.data ?? []} />}
          {data.total && <Regimes />}
        </div>
      )}
    </Etats>
  );
}
