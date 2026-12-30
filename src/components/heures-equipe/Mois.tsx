/** Le mois (administrateurs et RH) : heures par personne selon son régime, export sans aucun montant, arrêt du mois, année des annualisés. */
import { useState } from "react";
import { toast } from "sonner";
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { calculerAnnee } from "@/lib/regles-heures";
import {
  absencesAVerifier,
  bilanMois,
  nomRegime,
  REGIMES,
  lignesCsvDetail,
  lignesCsvMois,
  moisComplet,
  phraseAbsences,
  type MoisHeures,
  type AnneeHeures,
  type LigneDetail,
} from "@/lib/heures-mois";
import { csv, dateCourte, duree, nomMois, pluriel, type Manquants } from "@/lib/heures-equipe";
import {
  Etats,
  NavigationJour,
  rpcHeures,
  telecharger,
  useLectureHeures,
  useRafraichirHeures,
} from "./commun";
import { Prestataires } from "./Prestataires";
import { SansNouvelles } from "./SansNouvelles";

const decalerMois = (iso: string, n: number) => {
  const d = new Date(`${iso.slice(0, 7)}-01T12:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
};

export function Mois({ date, onDate }: { date: string; onDate: (d: string) => void }) {
  const mois = `${date.slice(0, 7)}-01`;
  const q = useLectureHeures<MoisHeures>(["mois", mois], "heures_mois_lire", { _mois: mois });
  const fin = `${decalerMois(mois, 1).slice(0, 7)}-01`;
  const dernierJour = new Date(Date.parse(`${fin}T12:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);
  const manquants = useLectureHeures<Manquants>(["manquants", mois, "mois"], "heures_manquants", {
    _du: mois,
    _au: dernierJour,
  });
  const donnees = q.data ? moisComplet(q.data, manquants.data) : undefined;
  const rafraichir = useRafraichirHeures();
  const [occupe, setOccupe] = useState(false);
  const libelle = `${nomMois(mois).replace(/^./, (c) => c.toUpperCase())} ${mois.slice(0, 4)}`;

  const agir = async (f: () => Promise<unknown>, ok: string) => {
    setOccupe(true);
    try {
      await f();
      toast.success(ok);
      await rafraichir();
    } catch (e) {
      toast.error((e as Error).message, { duration: 8000 });
    } finally {
      setOccupe(false);
    }
  };
  const personnes = (donnees?.personnes ?? []).map((p) => {
    const b = bilanMois(p, q.data!.du, q.data!.au);
    return {
      p,
      b,
      complet: !p.manques.length && b.reste <= 0 && !b.lignesAValider && !b.aPreciser.length,
    };
  });
  const aCompleter = personnes.filter((x) => !x.complet).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <NavigationJour
          libelle={libelle}
          precedent="Mois précédent"
          suivant="Mois suivant"
          onAvant={() => onDate(decalerMois(mois, -1))}
          onApres={() => onDate(decalerMois(mois, 1))}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="h-11"
            disabled={!personnes.length || manquants.isLoading}
            onClick={() =>
              telecharger(`heures-${mois.slice(0, 7)}.csv`, csv(lignesCsvMois(donnees!)))
            }
          >
            Exporter la paie
          </Button>
          <Button
            variant="outline"
            className="h-11"
            disabled={!personnes.length || occupe}
            onClick={() =>
              void agir(async () => {
                const detail = await rpcHeures<LigneDetail[]>("heures_mois_detail", {
                  _mois: mois,
                });
                telecharger(`heures-detail-${mois.slice(0, 7)}.csv`, csv(lignesCsvDetail(detail)));
              }, "Détail exporté : une ligne par personne, par jour et par chantier.")
            }
          >
            Exporter le détail
          </Button>
          {q.data && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button className="h-11" disabled={occupe}>
                  {q.data.arrete ? "Rouvrir" : "Arrêter le mois"}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    {q.data.arrete ? `Rouvrir ${libelle} ?` : `Arrêter ${libelle} ?`}
                  </AlertDialogTitle>
                  <AlertDialogDescription>
                    {q.data.arrete
                      ? "Les heures de ce mois pourront de nouveau être saisies et corrigées."
                      : "Plus aucune heure de ce mois ne pourra être saisie ni corrigée tant qu'il n'est pas rouvert."}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel className="h-11">Annuler</AlertDialogCancel>
                  <AlertDialogAction
                    className="h-11"
                    onClick={() =>
                      void agir(
                        () =>
                          rpcHeures("heures_mois_arreter", {
                            _mois: mois,
                            _arreter: !q.data!.arrete,
                          }),
                        q.data!.arrete ? "Mois rouvert." : "Mois arrêté.",
                      )
                    }
                  >
                    {q.data.arrete ? "Rouvrir" : "Arrêter le mois"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </div>
      <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm font-medium">
        Calcul à vérifier par la RH avant la paie. Seules les heures validées sont comptées.
      </p>
      {q.data?.arrete && (
        <p className="text-sm text-muted-foreground">
          Mois arrêté le {dateCourte(q.data.arrete.le.slice(0, 10))}
          {q.data.arrete.par ? ` par ${q.data.arrete.par}` : ""}.
        </p>
      )}

      <Etats
        chargement={q.isLoading || manquants.isLoading}
        erreur={q.error}
        vide={personnes.length ? null : "Aucune heure ni prévu ce mois-ci."}
      >
        <p className="flex flex-wrap items-baseline gap-x-3">
          <strong className="text-lg">
            {pluriel(personnes.length, "personne")},{" "}
            {duree(personnes.reduce((t, x) => t + x.b.total, 0))}
          </strong>
          <span
            className={aCompleter ? "font-medium text-amber-800" : "font-medium text-emerald-800"}
          >
            {aCompleter
              ? `${pluriel(aCompleter, "personne")} à compléter`
              : "Tout est validé, aucun jour ne manque."}
          </span>
        </p>
        <ul className="space-y-2">
          {personnes.map(({ p, b, complet }) => (
            <li
              key={p.employe_id}
              className="space-y-2 rounded-xl border border-border bg-card p-3 sm:p-4"
            >
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="min-w-0 flex-1 basis-44">
                  <span className="block font-semibold">{p.personne}</span>
                  <span className="text-[13px] text-muted-foreground">
                    {p.metier ?? "Métier non renseigné"}
                    {p.matricule ? ` · ${p.matricule}` : ""}
                  </span>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-xs font-medium ${complet ? "bg-emerald-500/15 text-emerald-800" : "bg-amber-500/20 text-amber-900"}`}
                >
                  {complet ? "Complet" : p.lignes.length ? "À compléter" : "Rien reçu"}
                </span>
                <label className="flex items-center gap-2 text-sm">
                  <span className="sr-only">Régime de {p.personne}</span>
                  <select
                    aria-label={`Régime de ${p.personne}`}
                    disabled={occupe}
                    value={p.regime_connu ? p.regime : ""}
                    onChange={(e) =>
                      e.target.value &&
                      void agir(
                        () =>
                          rpcHeures("heures_regime_definir", {
                            _employe: p.employe_id,
                            _regime: e.target.value,
                          }),
                        "Régime enregistré.",
                      )
                    }
                    className="h-11 rounded-lg border border-input bg-card px-2"
                  >
                    {!p.regime_connu && (
                      <option value="">À ranger ({nomRegime(p.regime).toLowerCase()})</option>
                    )}
                    {REGIMES.map((r) => (
                      <option key={r.value} value={r.value}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                  {!p.regime_connu && (
                    <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-xs font-medium text-amber-900">
                      à ranger
                    </span>
                  )}
                </label>
                <span className="whitespace-nowrap text-sm">
                  {pluriel(b.jours, "jour")} ·{" "}
                  <strong className="text-base">{duree(b.total)}</strong>
                </span>
              </div>
              {b.inter && (
                <>
                  <p className="text-sm">
                    {(
                      [
                        ["Normales", b.inter.normales],
                        ["25 %", b.inter.hs25],
                        ["50 %", b.inter.hs50],
                        ["disponibilité", b.inter.dispo],
                        ["nuit", b.inter.nuit],
                        ["férié payé double", b.inter.ferie100],
                      ] as const
                    )
                      .filter(([, h]) => h > 0)
                      .map(([mot, h]) => `${mot} ${duree(h)}`)
                      .join(" · ")}
                  </p>
                  {b.inter.contrats.length > 0 && (
                    <ul className="text-[13px] text-muted-foreground">
                      {b.inter.contrats.map((c) => (
                        <li key={c.du}>
                          Contrat du {dateCourte(c.du)} au {dateCourte(c.au)} :{" "}
                          {pluriel(c.jours, "jour")}, {duree(c.total)}
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
              {phraseAbsences(b, duree) && <p className="text-sm">{phraseAbsences(b, duree)}</p>}
              {b.aPreciser.length > 0 && (
                <p className="text-sm font-medium text-amber-800">
                  Absent sans raison : {b.aPreciser.map(dateCourte).join(", ")}.{" "}
                  <a href="/absences" className="underline underline-offset-2">
                    À préciser dans « Absences »
                  </a>
                </p>
              )}
              {absencesAVerifier(p, q.data!.du, q.data!.au).length > 0 && (
                <p className="text-sm font-medium text-amber-800">
                  Absence et plus de 5 h le même jour :{" "}
                  {absencesAVerifier(p, q.data!.du, q.data!.au).map(dateCourte).join(", ")}. À
                  vérifier.
                </p>
              )}
              {b.semaines46.length > 0 && (
                <p className="text-sm font-medium text-amber-800">
                  Au-delà de 46 h :{" "}
                  {b.semaines46
                    .map((s) => `semaine du ${dateCourte(s.lundi)} (${duree(s.heures)})`)
                    .join(", ")}
                </p>
              )}
              {(p.repas.length > 0 || !complet) && (
                <p className="text-[13px] text-muted-foreground">
                  {[
                    p.repas.length ? pluriel(p.repas.length, "repas demandé") : "",
                    p.manques.length
                      ? `${pluriel(p.manques.length, "jour")} sans heures : ${[...p.manques]
                          .sort()
                          .slice(0, 8)
                          .map(dateCourte)
                          .join(
                            ", ",
                          )}${p.manques.length > 8 ? ` et ${p.manques.length - 8} de plus` : ""}`
                      : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}{" "}
                  {b.reste > 0 ? (
                    <strong className="text-amber-800">reste à valider {duree(b.reste)}</strong>
                  ) : b.lignesAValider > 0 ? (
                    <strong className="text-amber-800">
                      {pluriel(b.lignesAValider, "ligne")} à valider
                    </strong>
                  ) : null}
                </p>
              )}
            </li>
          ))}
        </ul>
      </Etats>

      {/* En fin de mois : avant, beaucoup n'ont simplement pas encore travaillé. */}
      {!!manquants.data && manquants.data.jusqu_au >= `${mois.slice(0, 8)}25` && (
        <SansNouvelles du={mois} au={dernierJour} quand={`en ${nomMois(mois)}`} />
      )}

      <Prestataires mois={mois} />

      <Annee an={Number(mois.slice(0, 4))} />
    </div>
  );
}

function Annee({ an }: { an: number }) {
  const [voir, setVoir] = useState(false);
  const q = useLectureHeures<AnneeHeures>(["annee", an], "heures_annee_lire", { _an: an }, voir);
  return (
    <section aria-label={`L'année ${an}`} className="space-y-3 border-t border-border pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">L'année {an}, permanents annualisés</h2>
        {!voir && (
          <Button variant="outline" className="h-11" onClick={() => setVoir(true)}>
            Voir l'année
          </Button>
        )}
      </div>
      {voir && (
        <>
          <p className="text-sm text-muted-foreground">
            Compté sur les heures validées ; une journée de maladie vaut 7 h. À confirmer par la RH.
          </p>
          <Etats
            chargement={q.isLoading}
            erreur={q.error}
            vide={
              q.data?.personnes.length
                ? null
                : "Personne n'est rangé en « annualisé » pour l'instant."
            }
          >
            <ul className="space-y-2">
              {q.data?.personnes.map((p) => {
                const r = calculerAnnee(
                  p.semaines,
                  p.absences
                    .filter((a) => a.code === "maladie")
                    .map((a) => ({
                      jour: a.jour,
                      type: "maladie" as const,
                      heures: 7 * Number(a.part ?? 1),
                    })),
                  { an, entree: p.entree, sortie: p.sortie },
                );
                return (
                  <li
                    key={p.employe_id}
                    className="rounded-xl border border-border bg-card p-3 text-sm"
                  >
                    <span className="block font-semibold">{p.personne}</span>
                    <span className="block">
                      Compteur {duree(r.compteur)} sur {duree(r.seuil)} · reste {duree(r.reste)} ·
                      au-delà de 46 h : {duree(r.dela)} · repos acquis {duree(r.reposAcquis)}
                      {r.excedent > 0 ? ` · excédent ${duree(r.excedent)}` : ""}
                    </span>
                    {p.a_valider > 0 && (
                      <span className="block font-medium text-amber-800">
                        {pluriel(p.a_valider, "ligne")} à valider, non comptée
                        {p.a_valider > 1 ? "s" : ""}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </Etats>
        </>
      )}
    </section>
  );
}
