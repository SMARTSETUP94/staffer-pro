/** Onglet « Heures » d'un chantier : prévu au devis, fait, à valider, ce qui reste, métier par métier. Les droits et les calculs sont en base. */
import { Fragment } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useCapability } from "@/hooks/use-capability";
import { useModuleHeures } from "@/hooks/use-module-heures";
import { duree, GENRES_RENFORT, pluriel } from "@/lib/heures-equipe";
import { faites, jusquAu, reste, type SuiviChantier } from "@/lib/heures-chantier";

/** « 40 h de renforts » : déjà comptées dans « Fait », mais ce ne sont pas celles de l'équipe. */
const deRenforts = (x: { renfort?: number }) =>
  Number(x.renfort) > 0 ? `${duree(x.renfort).replaceAll(" ", "\u00a0")} de renforts` : "";
const aValider = (x: { a_valider: number }) =>
  Number(x.a_valider) > 0 ? `${duree(x.a_valider)} à valider` : "";

export function useSuiviChantier(affaireId: string | null) {
  const { ouvert } = useModuleHeures();
  const q = useQuery({
    queryKey: ["heures-equipe", "suivi", affaireId],
    enabled: ouvert && !!affaireId,
    staleTime: 15_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("heures_affaire_suivi", { _affaire: affaireId! });
      if (error) throw error;
      return data as unknown as SuiviChantier;
    },
  });
  const erreur = q.error as { code?: string; message?: string } | null;
  return {
    suivi: q.data,
    chargement: q.isLoading,
    erreur,
    /** L'onglet se montre à qui peut lire : la base répond, ou elle est en panne ; jamais quand elle refuse. */
    onglet: !!q.data || (!!erreur && erreur.code !== "42501"),
  };
}

export function SuiviHeures({ affaireId }: { affaireId: string }) {
  const { suivi, chargement, erreur } = useSuiviChantier(affaireId);
  const peutValider = useCapability("action.validate_hours");
  if (!suivi)
    return erreur ? (
      <p role="alert" className="text-[15px]">
        {erreur.code === "42501"
          ? erreur.message
          : "Lecture des heures impossible pour l'instant. Rouvrez l'onglet dans un moment."}
      </p>
    ) : chargement ? (
      <div className="flex justify-center py-16">
        <Loader2
          className="h-6 w-6 animate-spin text-muted-foreground"
          aria-label="Lecture des heures"
        />
      </div>
    ) : null;

  const r = reste(suivi);
  const avecDevis = suivi.prevues !== null;
  return (
    <div className="max-w-4xl space-y-4">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {avecDevis && <Chiffre titre="Prévu au devis" valeur={duree(suivi.prevues)} />}
        <Chiffre
          titre="Fait"
          valeur={duree(faites(suivi))}
          sous={[pluriel(suivi.personnes, "personne"), deRenforts(suivi)]
            .filter(Boolean)
            .join(" et ")}
        />
        <Chiffre titre="Dont à valider" valeur={duree(suivi.a_valider)} />
        {r && (
          <Chiffre
            titre={r.depasse ? "Dépassé de" : "Reste"}
            valeur={r.heures}
            alerte={r.depasse}
          />
        )}
      </dl>

      {!suivi.metiers.length ? (
        <p className="rounded-xl border border-border bg-card p-4 text-[15px]">
          Aucune heure notée pour l'instant. Dès qu'une personne envoie sa journée sur ce chantier,
          elle se lit ici.
        </p>
      ) : (
        <section
          aria-label="Par métier"
          className="rounded-xl border border-border bg-card p-3 sm:p-4"
        >
          <table className="w-full text-sm sm:text-[15px]">
            <thead>
              <tr className="text-[13px] text-muted-foreground">
                <th className="pb-2 text-left font-medium">Métier</th>
                {avecDevis && <th className="w-[22%] pb-2 text-right font-medium">Prévu</th>}
                <th className="w-[21%] pb-2 text-right font-medium">Fait</th>
                {avecDevis && <th className="w-[25%] pb-2 text-right font-medium">Reste</th>}
              </tr>
            </thead>
            <tbody>
              {suivi.metiers.map((m) => {
                const x = reste(m);
                const trop = !!x?.depasse;
                return (
                  <Fragment key={m.metier_id ?? "sans"}>
                    <tr className="border-t border-border align-baseline">
                      <th scope="row" className="pr-2 pt-2.5 text-left font-semibold">
                        {m.metier}
                      </th>
                      {avecDevis && (
                        <td className="whitespace-nowrap pt-2.5 text-right tabular-nums">
                          {m.prevues === null ? (
                            <span className="whitespace-normal text-[13px] text-muted-foreground">
                              pas au devis
                            </span>
                          ) : (
                            duree(m.prevues)
                          )}
                        </td>
                      )}
                      <td className="whitespace-nowrap pt-2.5 text-right font-semibold tabular-nums">
                        {duree(faites(m))}
                      </td>
                      {avecDevis && (
                        <td
                          className={`whitespace-nowrap pt-2.5 text-right tabular-nums ${trop ? "font-medium text-destructive" : ""}`}
                        >
                          {x?.heures}
                        </td>
                      )}
                    </tr>
                    {/* Les précisions sur leur propre ligne : lisibles au téléphone. */}
                    <tr className="align-top text-[13px] text-muted-foreground">
                      <td colSpan={avecDevis ? (trop ? 3 : 4) : 2} className="pb-2.5 pr-2">
                        {m.derniere &&
                          [
                            m.personnes || !Number(m.renfort)
                              ? `${pluriel(m.personnes, "personne")}, ${jusquAu(m.derniere)}`
                              : jusquAu(m.derniere).replace(/^j/, "J"),
                            deRenforts(m),
                            aValider(m),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                      </td>
                      {trop && (
                        <td className="pb-2.5 text-right font-medium text-destructive">de trop</td>
                      )}
                    </tr>
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 basis-72 text-[13px] text-muted-foreground">
          {suivi.source === "devis"
            ? "Prévu : les heures des devis signés."
            : suivi.source === "import"
              ? "Prévu : les heures de l'ancien devis importé."
              : "Aucune heure au devis pour ce chantier : seules les heures faites s'affichent."}
        </p>
        {peutValider && Number(suivi.a_valider) > 0 && (
          <Button asChild variant="outline" className="h-11">
            <Link to="/heures-equipe" search={{ vue: "semaine" }}>
              Valider les heures
            </Link>
          </Button>
        )}
      </div>

      {!!suivi.renforts?.length && (
        <section
          aria-label="Renforts"
          className="rounded-xl border border-border bg-card p-3 sm:p-4"
        >
          <table className="w-full text-sm sm:text-[15px]">
            <thead>
              <tr className="text-[13px] text-muted-foreground">
                <th className="pb-2 text-left font-medium">Renforts</th>
                <th className="w-[20%] pb-2 text-right font-medium">Journées</th>
                <th className="w-[24%] pb-2 text-right font-medium">Fait</th>
              </tr>
            </thead>
            <tbody>
              {suivi.renforts.map((x) => (
                <Fragment key={x.societe}>
                  <tr className="border-t border-border align-baseline">
                    <th scope="row" className="pr-2 pt-2.5 text-left font-semibold">
                      {x.societe}
                    </th>
                    <td className="pt-2.5 text-right tabular-nums">{x.personnes_jours}</td>
                    <td className="whitespace-nowrap pt-2.5 text-right font-semibold tabular-nums">
                      {duree(x.heures)}
                    </td>
                  </tr>
                  <tr className="align-top text-[13px] text-muted-foreground">
                    <td colSpan={3} className="pb-2.5">
                      {[
                        x.genres
                          .map((g) => GENRES_RENFORT.find((y) => y.genre === g)?.nom ?? g)
                          .join(", "),
                        jusquAu(x.derniere),
                      ].join(" · ")}
                    </td>
                  </tr>
                </Fragment>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {!!suivi.metiers.length &&
        (suivi.detail ? (
          !!suivi.detail.length && (
            <section
              aria-label="Par personne"
              className="rounded-xl border border-border bg-card p-3 sm:p-4"
            >
              <table className="w-full text-sm sm:text-[15px]">
                <thead>
                  <tr className="text-[13px] text-muted-foreground">
                    <th className="pb-2 text-left font-medium">Personne</th>
                    <th className="w-[20%] pb-2 text-right font-medium">Jours</th>
                    <th className="w-[24%] pb-2 text-right font-medium">Fait</th>
                  </tr>
                </thead>
                <tbody>
                  {suivi.detail.map((p) => (
                    <Fragment key={p.employe_id}>
                      <tr className="border-t border-border align-baseline">
                        <th scope="row" className="pr-2 pt-2.5 text-left font-semibold">
                          {p.personne}
                        </th>
                        <td className="pt-2.5 text-right tabular-nums">{p.jours}</td>
                        <td className="whitespace-nowrap pt-2.5 text-right font-semibold tabular-nums">
                          {duree(faites(p))}
                        </td>
                      </tr>
                      <tr className="align-top text-[13px] text-muted-foreground">
                        <td colSpan={3} className="pb-2.5">
                          {[p.metier, jusquAu(p.derniere), aValider(p)].filter(Boolean).join(" · ")}
                        </td>
                      </tr>
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </section>
          )
        ) : (
          <p className="text-[13px] text-muted-foreground">
            Le détail par personne se lit chez le chef de projet, la RH et la direction.
          </p>
        ))}
    </div>
  );
}

function Chiffre({
  titre,
  valeur,
  sous,
  alerte,
}: {
  titre: string;
  valeur: string;
  sous?: string;
  alerte?: boolean;
}) {
  return (
    <div className="rounded-xl border border-border bg-card px-4 py-3">
      <dt className="text-[13px] text-muted-foreground">{titre}</dt>
      <dd
        className={`text-xl font-bold tabular-nums ${alerte ? "text-destructive" : "text-foreground"}`}
      >
        {valeur}
        {sous && (
          <span className="block text-[13px] font-normal text-muted-foreground">{sous}</span>
        )}
      </dd>
    </div>
  );
}
