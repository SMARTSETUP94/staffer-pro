/** La semaine prochaine : où il manque du monde, qui est libre, les dispos de chacun. */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ajouterJours, DISPOS_URL_PUBLIQUE, joursSemaine } from "@/lib/dispos";
import {
  duAu,
  heureTexte,
  jourCourt,
  jourLong,
  messageRelanceDispos,
  nomCode,
  nomJour,
  personnesLibres,
  pluriel,
  type Besoin,
  type Dispo,
  type PersonneProchaine,
  type Prochaine as Donnees,
} from "@/lib/heures-equipe";
import {
  Etats,
  MessagesACopier,
  NavigationJour,
  rpcHeures,
  useGestes,
  useLectureHeures,
  useRafraichirHeures,
} from "./commun";

const DISPO: Record<Dispo, string> = {
  journee: "Journée",
  soiree: "Soirée",
  tout: "Tout",
  pas_dispo: "Non",
};
const TYPE: Record<string, string> = {
  montage: "Montage",
  demontage: "Démontage",
  chargement: "Chargement",
  dechargement: "Déchargement",
  livraison: "Livraison",
  permanence: "Permanence",
  finitions: "Finitions",
  rotation: "Rotation",
  tracage: "Traçage",
  appro: "Appro",
  emballage: "Emballage",
};
const titreBesoin = (b: Besoin) => `${TYPE[b.type] ?? b.type} ${b.affaire.numero} ${b.affaire.nom}`;

/**
 * Les échanges se traitent sur leur écran d'origine. Qui peut les traiter, c'est la base qui le dit ;
 * sans rien à valider, rien ne s'affiche.
 */
function EchangesAValider() {
  const q = useQuery({
    queryKey: ["heures-equipe", "echanges"],
    queryFn: async () => {
      const droit = await rpcHeures<boolean>("is_chef_or_admin");
      if (!droit) return 0;
      const { count, error } = await supabase
        .from("swap_requests")
        .select("id", { count: "exact", head: true })
        .eq("statut", "acceptee_collegue");
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
    retry: false,
    staleTime: 0,
  });
  if (!q.data) return null;
  return (
    <Link
      to="/validation-heures"
      search={{ onglet: "echanges" }}
      className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline"
    >
      {pluriel(q.data, "échange")} à valider
    </Link>
  );
}

export function Prochaine({ lundi, onDate }: { lundi: string; onDate: (d: string) => void }) {
  const q = useLectureHeures<Donnees>(["prochaine", lundi], "heures_equipe_prochaine", {
    _lundi: lundi,
  });
  const [choix, setChoix] = useState<string | null>(null);
  const [aPoser, setAPoser] = useState<{ b: Besoin; p: PersonneProchaine } | null>(null);
  const [relance, setRelance] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const rafraichir = useRafraichirHeures();
  const gestes = useGestes();

  const cle = (b: Besoin) => `${b.etape_id}|${b.jour}`;
  const besoins = (q.data?.besoins ?? [])
    .filter((b) => (b.manque ?? 0) > 0 || b.demandes.length > 0)
    .sort((a, b) => Number(b.mien) - Number(a.mien) || a.jour.localeCompare(b.jour));
  const besoin = besoins.find((b) => cle(b) === choix) ?? besoins[0];
  const personnes = q.data?.personnes ?? [];
  const libres = besoin ? personnesLibres(besoin, personnes) : [];
  const muets = personnes.filter((p) => p.inscrit && !p.a_repondu);
  const jours = joursSemaine(lundi);

  const executer = async (f: () => Promise<unknown>, ok: string) => {
    setOccupe(true);
    try {
      await f();
      toast.success(ok);
      await rafraichir();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setOccupe(false);
    }
  };
  const prendre = (b: Besoin, p: PersonneProchaine) => {
    if (q.data?.peut_affecter) setAPoser({ b, p });
    else
      gestes.mutate([
        { type: "demander_personne", etape_id: b.etape_id, jour: b.jour, employe_id: p.employe_id },
      ]);
  };

  return (
    <div className="space-y-4">
      <EchangesAValider />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <NavigationJour
          libelle={`${duAu(lundi)} ${ajouterJours(lundi, 6).slice(0, 4)}`}
          precedent="Semaine précédente"
          suivant="Semaine suivante"
          onAvant={() => onDate(ajouterJours(lundi, -7))}
          onApres={() => onDate(ajouterJours(lundi, 7))}
        />
        {muets.length > 0 && (
          <Button variant="outline" className="h-11" onClick={() => setRelance(true)}>
            Relancer {pluriel(muets.length, "personne")}
          </Button>
        )}
      </div>
      {relance && (
        <MessagesACopier
          titre={`Le message à envoyer à ${muets.map((p) => p.prenom).join(", ")}`}
          messages={[messageRelanceDispos(lundi, DISPOS_URL_PUBLIQUE)]}
          onFermer={() => setRelance(false)}
        />
      )}

      <Etats chargement={q.isLoading} erreur={q.error}>
        {besoins.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Aucune étape où il manque du monde cette semaine.
          </p>
        ) : (
          <div className="flex flex-wrap gap-3">
            {besoins.map((b) => {
              const on = besoin && cle(b) === cle(besoin);
              return (
                <button
                  key={cle(b)}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setChoix(cle(b))}
                  className={`flex w-full flex-col items-start md:w-60 md:flex-none gap-0.5 rounded-xl border bg-card p-3 text-left ${on ? "border-primary ring-2 ring-primary/30" : "border-border"}`}
                >
                  <strong className="text-[15px]">{jourLong(b.jour)}</strong>
                  <span className="line-clamp-2">{titreBesoin(b)}</span>
                  <span
                    className={`text-sm font-medium ${(b.manque ?? 0) > 0 ? "text-amber-800" : "text-muted-foreground"}`}
                  >
                    {(b.manque ?? 0) > 0
                      ? `Il manque ${pluriel(b.manque!, "personne")}`
                      : pluriel(b.demandes.length, "demande")}
                    {b.mien ? " · à moi" : ""}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {besoin && (
          <section
            aria-label={titreBesoin(besoin)}
            className="space-y-3 rounded-xl border border-border bg-card p-4"
          >
            <div>
              <h2 className="text-base font-semibold">{titreBesoin(besoin)}</h2>
              <p className="text-muted-foreground">
                {jourLong(besoin.jour)}
                {besoin.debut ? `, de ${heureTexte(besoin.debut)} à ${heureTexte(besoin.fin)}` : ""}
                {besoin.nb_personnes != null
                  ? `, ${pluriel(besoin.nb_personnes, "personne")} demandée${besoin.nb_personnes > 1 ? "s" : ""}`
                  : ""}
              </p>
              <p className="mt-1">
                {besoin.prevus.length
                  ? `Prévus : ${besoin.prevus.map((x) => x.personne).join(", ")}.`
                  : "Personne de prévu."}
              </p>
            </div>
            {besoin.demandes.map((d) => (
              <div key={d.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {d.personne}, demandé{d.par ? ` par ${d.par}` : ""}
                </span>
                {q.data?.peut_affecter ? (
                  <span className="flex gap-2">
                    <Button
                      className="h-11"
                      disabled={occupe}
                      onClick={() =>
                        void executer(
                          () => rpcHeures("equipe_demande_traiter", { _id: d.id, _accepter: true }),
                          `${d.personne} est affecté.`,
                        )
                      }
                    >
                      Accepter
                    </Button>
                    <Button
                      variant="outline"
                      className="h-11"
                      disabled={occupe}
                      onClick={() =>
                        void executer(
                          () =>
                            rpcHeures("equipe_demande_traiter", { _id: d.id, _accepter: false }),
                          "Demande refusée.",
                        )
                      }
                    >
                      Refuser
                    </Button>
                  </span>
                ) : (
                  <span className="text-sm text-muted-foreground">Demandé à la logistique</span>
                )}
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground">Libres :</span>
              {libres.map((p) => (
                <Button
                  key={p.employe_id}
                  variant="outline"
                  className="h-11"
                  disabled={gestes.isPending || occupe}
                  aria-label={
                    q.data?.peut_affecter ? `Affecter ${p.personne}` : `Demander ${p.personne}`
                  }
                  onClick={() => prendre(besoin, p)}
                >
                  + {p.prenom}
                </Button>
              ))}
              {!libres.length && (
                <span className="font-medium text-amber-800">Personne de libre dans l'équipe.</span>
              )}
            </div>
          </section>
        )}
        {personnes.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Aucune dispo ni affectation cette semaine.
          </p>
        ) : (
          <Grille personnes={personnes} jours={jours} />
        )}
      </Etats>

      <AlertDialog open={!!aPoser} onOpenChange={(o) => !o && setAPoser(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Affecter {aPoser?.p.personne} ?</AlertDialogTitle>
            <AlertDialogDescription>
              {aPoser
                ? `${titreBesoin(aPoser.b)}, ${jourCourt(aPoser.b.jour)}. La personne apparaîtra au planning logistique.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Annuler</AlertDialogCancel>
            <AlertDialogAction
              className="h-11"
              onClick={() =>
                aPoser &&
                void executer(
                  () =>
                    rpcHeures("planning_terrain_affecter", {
                      _etape: aPoser.b.etape_id,
                      _jour: aPoser.b.jour,
                      _personne: aPoser.p.employe_id,
                      _origine: "employe",
                      _role: "equipier",
                    }),
                  `${aPoser.p.personne} est affecté.`,
                )
              }
            >
              Affecter
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function caseDispo(j: PersonneProchaine["jours"][number]) {
  const prevu = j.prevu.join(", ");
  if (prevu)
    return {
      texte: prevu,
      classe:
        j.dispo === "pas_dispo" ? "bg-amber-500/30 text-amber-950" : "bg-sky-500/20 text-sky-950",
      sous: j.dispo === "pas_dispo" ? "avait dit non" : "prévu",
    };
  if (j.absence)
    return {
      texte: nomCode(j.absence).split(/[ ,]/)[0]!,
      classe: "bg-[#efe6d2] text-stone-800",
      sous: "",
    };
  if (!j.dispo)
    return {
      texte: "?",
      classe: "text-muted-foreground border border-dashed border-border",
      sous: "",
    };
  return {
    texte: DISPO[j.dispo],
    classe:
      j.dispo === "pas_dispo"
        ? "bg-muted text-muted-foreground"
        : "bg-emerald-500/15 text-emerald-950",
    sous: "",
  };
}
const Case = ({ j }: { j: PersonneProchaine["jours"][number] }) => {
  const c = caseDispo(j);
  return (
    <div
      className={`flex min-h-11 flex-col items-center justify-center rounded-lg px-1 text-center text-[13px] font-semibold leading-tight ${c.classe}`}
    >
      {c.texte}
      {c.sous && <span className="text-[10px] font-medium">{c.sous}</span>}
    </div>
  );
};

function Grille({ personnes, jours }: { personnes: PersonneProchaine[]; jours: string[] }) {
  return (
    <>
      <ul className="space-y-3 md:hidden">
        {personnes.map((p) => (
          <li key={p.employe_id} className="space-y-2 rounded-xl border border-border bg-card p-3">
            <span className="block font-semibold">{p.personne}</span>
            <div className="grid grid-cols-4 gap-1">
              {p.jours.map((j) => (
                <div key={j.jour} className="min-w-0">
                  <span className="block text-center text-[11px] text-muted-foreground">
                    {nomJour(j.jour).slice(0, 3)}
                  </span>
                  <Case j={j} />
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden overflow-x-auto rounded-xl border border-border bg-card md:block">
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th scope="col" className="px-3 py-2 text-left">
                Personne
              </th>
              {jours.map((j) => (
                <th key={j} scope="col" className="px-1 py-2 text-center">
                  {nomJour(j).slice(0, 3)} {Number(j.slice(8))}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {personnes.map((p) => (
              <tr key={p.employe_id}>
                <th scope="row" className="px-3 py-2 text-left">
                  <span className="block font-semibold">{p.personne}</span>
                  <span className="block text-[13px] font-normal text-muted-foreground">
                    {p.metier}
                  </span>
                </th>
                {p.jours.map((j) => (
                  <td key={j.jour} className="w-[11%] px-1 py-2">
                    <Case j={j} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
