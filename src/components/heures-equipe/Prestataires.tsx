/** Le mois des renforts et des indépendants : ce que les chefs ont noté, les factures reçues, les papiers qui manquent. Aucun montant. */
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { csv, duree } from "@/lib/heures-equipe";
import {
  ecartFactures,
  lignesCsvRenforts,
  quiEstCe,
  volume,
  type Prestataire,
  type PrestatairesMois,
} from "@/lib/heures-prestataires";
import { Etats, rpcHeures, telecharger, useLectureHeures, useRafraichirHeures } from "./commun";

const TON = {
  gris: "bg-muted text-muted-foreground",
  vert: "bg-emerald-500/15 text-emerald-800",
  orange: "bg-amber-500/20 text-amber-900",
} as const;

export function Prestataires({ mois }: { mois: string }) {
  const q = useLectureHeures<PrestatairesMois>(["prestataires", mois], "heures_prestataires_lire", {
    _mois: mois,
  });
  const rafraichir = useRafraichirHeures();
  const [occupe, setOccupe] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const agir = async (f: () => Promise<unknown>, ok: string) => {
    setOccupe(true);
    try {
      await f();
      toast.success(ok);
      setNote(null);
      await rafraichir();
    } catch (e) {
      toast.error((e as Error).message, { duration: 8000 });
    } finally {
      setOccupe(false);
    }
  };
  return (
    <section
      aria-label="Renforts et indépendants"
      className="space-y-3 border-t border-border pt-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Renforts et indépendants</h2>
        {!!q.data?.detail.length && (
          <Button
            variant="outline"
            className="h-11"
            onClick={() =>
              telecharger(
                `renforts-${mois.slice(0, 7)}.csv`,
                csv(lignesCsvRenforts(q.data!.detail)),
              )
            }
          >
            Exporter les renforts
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        Ce que les chefs ont noté, à comparer aux factures reçues.
      </p>
      <Etats
        chargement={q.isLoading}
        erreur={q.error}
        vide={
          q.data?.lignes.length
            ? null
            : "Ni renfort ni indépendant ce mois-ci. Un chef les ajoute dans « La journée »."
        }
      >
        <ul className="space-y-2">
          {q.data?.lignes.map((l) => {
            const e = ecartFactures(l);
            const cible = l.sorte === "societe" ? { societe_id: l.id } : { employe_id: l.id };
            return (
              <li
                key={`${l.sorte}-${l.id}`}
                className="space-y-2 rounded-xl border border-border bg-card p-3 sm:p-4"
              >
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <div className="min-w-0 flex-1 basis-44">
                    <span className="block font-semibold">{l.nom}</span>
                    <span className="text-[13px] text-muted-foreground">{quiEstCe(l)}</span>
                  </div>
                  <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${TON[e.ton]}`}>
                    {e.texte}
                  </span>
                  <strong className="text-sm">{volume(l)}</strong>
                </div>
                {l.chantiers.length > 0 && (
                  <p className="text-[13px] text-muted-foreground">
                    {l.chantiers
                      .map((c) => `${c.numero} ${c.nom} : ${duree(c.heures)}`)
                      .join(" · ")}
                  </p>
                )}
                {Number(l.a_valider) > 0 && (
                  <p className="text-sm font-medium text-amber-800">
                    Dont {duree(l.a_valider)} à valider par son chef.
                  </p>
                )}
                {l.factures.length > 0 && (
                  <ul className="text-sm">
                    {l.factures.map((f) => (
                      <li key={f.id} className="flex flex-wrap items-center gap-x-3">
                        <span>
                          Facture {f.facture} :{" "}
                          {f.unite === "heures"
                            ? duree(f.quantite)
                            : `${String(f.quantite).replace(".", ",")} jour${Number(f.quantite) >= 2 ? "s" : ""}`}
                          {f.note ? `, ${f.note}` : ""}
                        </span>
                        <button
                          type="button"
                          className="min-h-11 text-primary underline disabled:opacity-50"
                          disabled={occupe}
                          aria-label={`Retirer la facture ${f.facture}`}
                          onClick={() =>
                            void agir(
                              () =>
                                rpcHeures("heures_controle_enregistrer", { _x: { retirer: f.id } }),
                              "Facture retirée.",
                            )
                          }
                        >
                          Retirer
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <p className="min-w-0 flex-1 basis-56 text-sm">
                    {!l.suivi ? (
                      <span className="text-muted-foreground">
                        Ses papiers ne sont pas encore suivis.
                      </span>
                    ) : l.papiers?.length ? (
                      <span className="font-medium text-amber-800">
                        Papiers à demander : {l.papiers.join(", ")}
                      </span>
                    ) : (
                      <span className="text-emerald-800">Papiers à jour</span>
                    )}
                  </p>
                  {!l.suivi && (
                    <Button
                      variant="outline"
                      className="h-11"
                      disabled={occupe}
                      aria-label={`Suivre les papiers de ${l.nom}`}
                      onClick={() =>
                        void agir(
                          () => rpcHeures("heures_prestataire_suivre", { _employe: l.id }),
                          `${l.nom} est dans l'annuaire de la compta.`,
                        )
                      }
                    >
                      Suivre ses papiers
                    </Button>
                  )}
                  {note !== l.id && (
                    <Button
                      variant="outline"
                      className="h-11"
                      disabled={occupe}
                      aria-label={`Noter une facture de ${l.nom}`}
                      onClick={() => setNote(l.id)}
                    >
                      Noter une facture
                    </Button>
                  )}
                </div>
                {note === l.id && (
                  <Facture
                    l={l}
                    occupe={occupe}
                    onFermer={() => setNote(null)}
                    onNoter={(f) =>
                      void agir(
                        () =>
                          rpcHeures("heures_controle_enregistrer", {
                            _x: { mois, ...cible, ...f },
                          }),
                        "Facture notée.",
                      )
                    }
                  />
                )}
              </li>
            );
          })}
        </ul>
      </Etats>
    </section>
  );
}

function Facture({
  l,
  occupe,
  onNoter,
  onFermer,
}: {
  l: Prestataire;
  occupe: boolean;
  onNoter: (f: { facture: string; quantite: number; unite: "heures" | "jours" }) => void;
  onFermer: () => void;
}) {
  const [facture, setFacture] = useState("");
  const [quantite, setQuantite] = useState("");
  const [unite, setUnite] = useState<"heures" | "jours">("heures");
  const n = Number(quantite.replace(",", "."));
  const pret = !!facture.trim() && quantite.trim() !== "" && Number.isFinite(n) && n >= 0;
  return (
    <form
      aria-label={`Facture de ${l.nom}`}
      className="flex flex-wrap items-end gap-2 rounded-lg bg-muted/60 p-2.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (pret) onNoter({ facture: facture.trim(), quantite: n, unite });
      }}
    >
      <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1 text-sm font-medium">
        Numéro de la facture
        <Input
          className="h-11"
          maxLength={80}
          autoFocus
          value={facture}
          onChange={(e) => setFacture(e.target.value)}
        />
      </label>
      <label className="flex w-28 flex-col gap-1 text-sm font-medium">
        Elle compte
        <Input
          className="h-11"
          inputMode="decimal"
          maxLength={8}
          value={quantite}
          onChange={(e) => setQuantite(e.target.value)}
        />
      </label>
      <select
        aria-label="En heures ou en jours"
        value={unite}
        onChange={(e) => setUnite(e.target.value as "heures" | "jours")}
        className="h-11 rounded-lg border border-input bg-card px-2 text-sm"
      >
        <option value="heures">heures</option>
        <option value="jours">jours</option>
      </select>
      <Button type="submit" className="h-11" disabled={!pret || occupe}>
        Noter
      </Button>
      <Button type="button" variant="ghost" className="h-11" onClick={onFermer}>
        Annuler
      </Button>
    </form>
  );
}
