/** Valider la semaine : une ligne par personne, sept jours, ce qu'il faut regarder. */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useIsMobile } from "@/hooks/use-mobile";
import { ajouterJours, HEURES_URL_PUBLIQUE, joursSemaine, MES_HEURES_URL } from "@/lib/dispos";
import {
  alertesSemaine,
  avecManquants,
  duAu,
  duree,
  gestesValiderSemaine,
  horaires,
  jourCourt,
  jourLong,
  messageRelanceHeures,
  nomCode,
  nomJour,
  pluriel,
  type Geste,
  type LigneSemaineEquipe,
  type Manquants,
  type PersonneSemaine,
  type SemaineEquipe,
} from "@/lib/heures-equipe";
import {
  ChoixHeure,
  ChoixPause,
  Etats,
  MessagesACopier,
  NavigationJour,
  useGestes,
  useLectureHeures,
} from "./commun";
import { SansNouvelles } from "./SansNouvelles";

type Ligne = Extract<LigneSemaineEquipe, { id: string | null }>;
const detaillee = (l: LigneSemaineEquipe): l is Ligne => l.droit !== "autre";
const LIBRES = new Set(["conge", "maladie", "absent", "ecole"]);

function cellule(p: PersonneSemaine, jour: string) {
  const l = p.lignes.filter((x) => x.jour === jour);
  if (!l.length)
    return p.manques.includes(jour)
      ? {
          texte: "?",
          sous: "manque",
          classe: "border border-dashed border-muted-foreground/60",
        }
      : null;
  const saisies = l.filter((x) => x.statut);
  const h = saisies.reduce((a, x) => a + Number(x.heures ?? 0), 0);
  const autre = l.every((x) => x.droit === "autre");
  const codes = l.filter((x): x is Ligne => detaillee(x) && !!x.code);
  if (autre)
    return {
      texte: h ? duree(h) : "·",
      sous: l[0]!.chef ? `chez ${l[0]!.chef}` : "autre chef",
      classe: "bg-muted text-muted-foreground",
    };
  if (saisies.some((x) => x.statut === "rejete"))
    return { texte: duree(h), sous: "à corriger", classe: "bg-amber-500/25 text-amber-950" };
  if (codes.length === l.length && codes.every((x) => LIBRES.has(x.code!)))
    return {
      texte: h ? duree(h) : nomCode(codes[0]!.code).split(/[ ,]/)[0]!,
      sous: codes[0]!.statut === "soumis" ? "à valider" : "",
      classe: "bg-[#efe6d2] text-stone-800",
    };
  if (saisies.some((x) => x.statut === "soumis" && x.droit === "valider"))
    return { texte: duree(h), sous: "à valider", classe: "bg-sky-500/20 text-sky-950" };
  // Ma part est validée, l'autre attend son chef : rien à faire ici.
  const reste = saisies.find((x) => x.statut === "soumis");
  if (reste)
    return {
      texte: duree(h),
      sous: reste.chef ? `reste chez ${reste.chef}` : "reste à valider",
      classe: "bg-muted text-muted-foreground",
    };
  if (saisies.length)
    return { texte: duree(h), sous: "validé", classe: "bg-emerald-500/20 text-emerald-950" };
  if (p.manques.includes(jour))
    return {
      texte: "?",
      sous: "manque",
      classe: "border border-dashed border-muted-foreground/60",
    };
  return { texte: "prévu", sous: "", classe: "text-muted-foreground" };
}
const nomComplet = (l: Ligne) =>
  l.affaire ? `${l.affaire.numero} ${l.affaire.nom}` : nomCode(l.code);

export function Semaine({ lundi, onDate }: { lundi: string; onDate: (d: string) => void }) {
  const q = useLectureHeures<SemaineEquipe>(["semaine", lundi], "heures_equipe_semaine", {
    _lundi: lundi,
  });
  // Ceux qui n'ont rien envoyé et que le planning ne connaît pas : sans cette lecture, la semaine reste celle d'avant.
  const m = useLectureHeures<Manquants>(["manquants", lundi], "heures_manquants", {
    _du: lundi,
    _au: ajouterJours(lundi, 6),
  });
  const mobile = useIsMobile();
  const [filtre, setFiltre] = useState<"tous" | "valider" | "alertes">("tous");
  const [texte, setTexte] = useState("");
  const [choix, setChoix] = useState<{ employe: string; jour: string } | null>(null);
  const [relance, setRelance] = useState(false);
  const gestes = useGestes();

  const personnes = q.data ? avecManquants(q.data.personnes, m.data) : [];
  const sansAlerte = personnes.filter(
    (p) => !alertesSemaine(p).length && gestesValiderSemaine(p).length,
  );
  const contact = new Map((m.data?.personnes ?? []).map((p) => [p.employe_id, p]));
  const aRelancer = personnes.filter((p) => p.manques.length && !contact.get(p.employe_id)?.moi);
  const t = texte.trim().toLowerCase();
  const visibles = personnes.filter(
    (p) =>
      (!t || p.personne.toLowerCase().includes(t)) &&
      (filtre === "tous" ||
        (filtre === "valider" ? gestesValiderSemaine(p).length > 0 : alertesSemaine(p).length > 0)),
  );
  const jours = joursSemaine(lundi);
  const choisie = choix ? personnes.find((p) => p.employe_id === choix.employe) : undefined;

  const Case = ({ p, jour }: { p: PersonneSemaine; jour: string }) => {
    const c = cellule(p, jour);
    const on = choix?.employe === p.employe_id && choix.jour === jour;
    if (!c) return <span className="block min-h-11" />;
    return (
      <button
        type="button"
        aria-pressed={on}
        aria-label={`${p.personne}, ${jourCourt(jour)} : ${c.texte} ${c.sous}`}
        onClick={() => setChoix(on ? null : { employe: p.employe_id, jour })}
        className={`flex min-h-11 w-full min-w-11 flex-col items-center justify-center rounded-lg px-1 py-1 text-[13px] font-semibold leading-tight ${c.classe} ${on ? "outline-2 outline-primary" : ""}`}
      >
        <span>{c.texte}</span>
        {c.sous && <span className="max-w-full truncate text-[10px] font-medium">{c.sous}</span>}
      </button>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <NavigationJour
          libelle={`${duAu(lundi)} ${ajouterJours(lundi, 6).slice(0, 4)}`}
          precedent="Semaine précédente"
          suivant="Semaine suivante"
          onAvant={() => onDate(ajouterJours(lundi, -7))}
          onApres={() => onDate(ajouterJours(lundi, 7))}
        />
        <div className="flex flex-wrap gap-2">
          {aRelancer.length > 0 && (
            <Button variant="outline" className="h-11" onClick={() => setRelance(true)}>
              Relancer {pluriel(aRelancer.length, "personne")}
            </Button>
          )}
          {sansAlerte.length > 0 && (
            <Button
              className="h-11"
              disabled={gestes.isPending}
              onClick={() =>
                gestes.mutate(sansAlerte.flatMap((p) => gestesValiderSemaine(p)).slice(0, 120))
              }
            >
              Valider {pluriel(sansAlerte.length, "semaine")} sans alerte
            </Button>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Filtre" className="flex gap-1">
          {(
            [
              ["tous", "Tous"],
              ["valider", "À valider"],
              ["alertes", "Alertes"],
            ] as const
          ).map(([v, libelle]) => (
            <Button
              key={v}
              variant={filtre === v ? "default" : "outline"}
              className="h-11"
              aria-pressed={filtre === v}
              onClick={() => setFiltre(v)}
            >
              {libelle}
            </Button>
          ))}
        </div>
        <Input
          className="h-11 max-w-60"
          aria-label="Chercher une personne"
          placeholder="Chercher une personne"
          value={texte}
          onChange={(e) => setTexte(e.target.value)}
        />
      </div>
      {relance && (
        <MessagesACopier
          titre="Les messages à envoyer"
          messages={aRelancer.map((p) =>
            messageRelanceHeures(
              p.prenom,
              p.manques,
              contact.get(p.employe_id)?.acces === "compte" ? MES_HEURES_URL : HEURES_URL_PUBLIQUE,
            ),
          )}
          destinataires={aRelancer.map((p) => ({
            prenom: p.prenom,
            telephone: contact.get(p.employe_id)?.telephone ?? null,
          }))}
          onFermer={() => setRelance(false)}
        />
      )}

      <Etats
        chargement={q.isLoading}
        erreur={q.error}
        vide={
          visibles.length
            ? null
            : personnes.length
              ? "Aucune personne pour ce filtre."
              : "Aucune heure ni prévu pour votre équipe cette semaine."
        }
      >
        {mobile ? (
          <ul className="space-y-3">
            {visibles.map((p) => (
              <li
                key={p.employe_id}
                className="space-y-2 rounded-xl border border-border bg-card p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <span className="block truncate font-semibold">{p.personne}</span>
                    <span className="text-[13px] text-muted-foreground">{p.metier}</span>
                  </div>
                  <strong className="whitespace-nowrap text-base">{duree(p.total)}</strong>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {jours.map((j) => (
                    <div key={j} className="min-w-0">
                      <span className="block text-center text-[11px] text-muted-foreground">
                        {nomJour(j).slice(0, 3)}
                      </span>
                      <Case p={p} jour={j} />
                    </div>
                  ))}
                </div>
                {alertesSemaine(p).length > 0 && (
                  <p className="text-sm font-medium text-amber-800">
                    {alertesSemaine(p).join(" · ")}
                  </p>
                )}
                {gestesValiderSemaine(p).length > 0 && (
                  <Button
                    variant="outline"
                    className="h-11 w-full"
                    aria-label={`Valider la semaine de ${p.personne}`}
                    disabled={gestes.isPending}
                    onClick={() => gestes.mutate(gestesValiderSemaine(p))}
                  >
                    Valider
                  </Button>
                )}
                {choix?.employe === p.employe_id && (
                  <Detail
                    key={choix.jour}
                    p={p}
                    jour={choix.jour}
                    aujourdhui={q.data!.aujourdhui}
                  />
                )}
              </li>
            ))}
          </ul>
        ) : (
          <>
            <div className="overflow-x-auto rounded-xl border border-border bg-card">
              <table className="w-full min-w-[980px] text-sm">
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
                    <th scope="col" className="px-3 py-2 text-right">
                      Total
                    </th>
                    <th scope="col" className="px-3 py-2 text-left">
                      À regarder
                    </th>
                    <th scope="col">
                      <span className="sr-only">Valider</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {visibles.map((p) => (
                    <tr key={p.employe_id}>
                      <th scope="row" className="px-3 py-2 text-left">
                        <span className="block font-semibold">{p.personne}</span>
                        <span className="block text-[13px] font-normal text-muted-foreground">
                          {p.metier}
                        </span>
                      </th>
                      {jours.map((j) => (
                        <td key={j} className="w-[7.4%] px-1 py-2">
                          <Case p={p} jour={j} />
                        </td>
                      ))}
                      <td className="whitespace-nowrap px-3 py-2 text-right text-[15px] font-semibold">
                        {duree(p.total)}
                      </td>
                      <td className="px-3 py-2 text-[13px] font-medium text-amber-800">
                        {alertesSemaine(p).join(" · ")}
                      </td>
                      <td className="px-2 py-2">
                        {gestesValiderSemaine(p).length > 0 && (
                          <Button
                            variant="outline"
                            className="h-11"
                            aria-label={`Valider la semaine de ${p.personne}`}
                            disabled={gestes.isPending}
                            onClick={() => gestes.mutate(gestesValiderSemaine(p))}
                          >
                            Valider
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {choix && choisie && (
              <Detail
                key={`${choix.employe}-${choix.jour}`}
                p={choisie}
                jour={choix.jour}
                aujourdhui={q.data!.aujourdhui}
              />
            )}
          </>
        )}
      </Etats>
      {/* À partir du jeudi soir : avant, la semaine est encore à venir. */}
      {!!m.data && m.data.jusqu_au >= ajouterJours(lundi, 3) && (
        <SansNouvelles
          du={lundi}
          au={ajouterJours(lundi, 6)}
          quand={duAu(lundi).replace(/^D/, "d")}
        />
      )}
    </div>
  );
}

function Detail({ p, jour, aujourdhui }: { p: PersonneSemaine; jour: string; aujourdhui: string }) {
  const [correction, setCorrection] = useState<{
    id: string;
    debut: string;
    fin: string;
    pause: number;
    motif: string;
  } | null>(null);
  const [demande, setDemande] = useState<{ id: string; motif: string; retirer?: boolean } | null>(
    null,
  );
  const gestes = useGestes(() => {
    setCorrection(null);
    setDemande(null);
  });
  const lignes = p.lignes.filter((l) => l.jour === jour);
  const aValider = gestesValiderSemaine(p, jour);
  const prevues = lignes.filter(
    (l): l is Ligne =>
      detaillee(l) && !l.id && l.droit === "valider" && !!l.affaire && !!l.prevu?.debut,
  );
  const commePrevu: Geste[] = prevues.map((l) => ({
    type: "saisir",
    employe_id: p.employe_id,
    jour,
    affaire_id: l.affaire!.id,
    debut: l.prevu!.debut!,
    fin: l.prevu!.fin!,
    pause: l.prevu!.pause ?? 0,
    ...(l.lieu ? { lieu: l.lieu } : {}),
    ...(l.etape ? { etape: l.etape } : {}),
  }));
  const note = p.journees[jour];

  return (
    <section
      aria-label={`${p.personne}, ${jourLong(jour)}`}
      className="space-y-3 rounded-xl border border-border bg-card p-4"
    >
      <h2 className="text-base font-semibold">
        {p.personne}, {jourLong(jour).toLowerCase()}
      </h2>
      {note?.mot && <p className="text-muted-foreground">« {note.mot} »</p>}
      {note?.repas_non_fourni && (
        <p className="font-medium text-amber-800">Pas de repas fourni sur place.</p>
      )}
      {!lignes.length && (
        <p className="text-[15px]">
          Rien reçu, et rien au planning. Pour saisir à sa place : « La journée », puis « Ajouter
          une personne ».
        </p>
      )}
      {lignes.map((l, i) => {
        if (!detaillee(l))
          return (
            <p key={i} className="text-muted-foreground">
              {l.heures != null ? duree(l.heures) : "Prévu"}, chez {l.chef ?? "un autre chef"}.
            </p>
          );
        const peut = l.droit === "valider";
        return (
          <div key={l.id ?? i} className="space-y-2 border-t border-border pt-2">
            <p className="text-[15px]">
              <strong>{nomComplet(l)}</strong>.{" "}
              {l.id
                ? `${l.debut ? horaires(l.debut, l.fin, l.pause) : "Sans horaire"}, ${duree(l.heures)}.`
                : l.prevu?.debut
                  ? `Prévu : ${horaires(l.prevu.debut, l.prevu.fin, l.prevu.pause)}. Rien reçu.`
                  : "Rien reçu."}
              {l.statut === "valide" ? (
                <span className="ml-1 font-semibold text-emerald-700">Validé</span>
              ) : !peut && l.chef ? (
                <span className="ml-1 text-muted-foreground">Chez {l.chef}.</span>
              ) : null}
            </p>
            {l.statut === "rejete" && (
              <p className="font-medium text-amber-800">
                Correction demandée, en attente : {l.motif}
              </p>
            )}
            {peut && l.id && correction?.id !== l.id && demande?.id !== l.id && (
              <div className="flex flex-wrap gap-2">
                {l.debut && (
                  <Button
                    variant="outline"
                    className="h-11"
                    onClick={() =>
                      setCorrection({
                        id: l.id!,
                        debut: l.debut!,
                        fin: l.fin!,
                        pause: l.pause ?? 0,
                        motif: "",
                      })
                    }
                  >
                    Corriger
                  </Button>
                )}
                {l.statut !== "rejete" && (
                  <Button
                    variant="outline"
                    className="h-11"
                    onClick={() => setDemande({ id: l.id!, motif: "" })}
                  >
                    Demander une correction
                  </Button>
                )}
                <Button
                  variant="ghost"
                  className="h-11 text-destructive"
                  onClick={() => setDemande({ id: l.id!, motif: "", retirer: true })}
                >
                  Retirer
                </Button>
              </div>
            )}
            {correction && correction.id === l.id && (
              <div className="flex flex-wrap items-end gap-2">
                <ChoixHeure
                  label="Début"
                  valeur={correction.debut}
                  onChange={(debut) => setCorrection({ ...correction, debut })}
                />
                <ChoixHeure
                  label="Fin"
                  valeur={correction.fin}
                  onChange={(fin) => setCorrection({ ...correction, fin })}
                />
                <ChoixPause
                  label="Pause"
                  valeur={correction.pause}
                  onChange={(pause) => setCorrection({ ...correction, pause })}
                />
                <Input
                  className="h-11 min-w-0 flex-1 basis-52"
                  maxLength={300}
                  aria-label="Pourquoi c'est corrigé"
                  placeholder={
                    l.statut === "valide"
                      ? "Pourquoi ? La personne le lira (obligatoire)"
                      : "Pourquoi ? La personne le lira"
                  }
                  value={correction.motif}
                  onChange={(e) => setCorrection({ ...correction, motif: e.target.value })}
                />
                <Button
                  className="h-11"
                  disabled={gestes.isPending || (l.statut === "valide" && !correction.motif.trim())}
                  onClick={() =>
                    gestes.mutate([
                      {
                        type: "corriger",
                        id: correction.id,
                        debut: correction.debut,
                        fin: correction.fin,
                        pause: correction.pause,
                        ...(correction.motif.trim() ? { motif: correction.motif.trim() } : {}),
                      },
                    ])
                  }
                >
                  Enregistrer et valider
                </Button>
                <Button variant="ghost" className="h-11" onClick={() => setCorrection(null)}>
                  Annuler
                </Button>
              </div>
            )}
            {demande && demande.id === l.id && (
              <div className="flex flex-wrap items-end gap-2">
                <label className="flex min-w-0 flex-1 basis-56 flex-col gap-1 font-medium">
                  {demande.retirer
                    ? "Pourquoi retirer ces heures ? La personne le lira."
                    : "Qu'est-ce qui ne va pas ?"}
                  <Input
                    className="h-11 font-normal"
                    maxLength={300}
                    placeholder={
                      demande.retirer ? "Saisi sur le mauvais chantier" : "L'équipe a fini à 17 h"
                    }
                    value={demande.motif}
                    onChange={(e) => setDemande({ ...demande, motif: e.target.value })}
                  />
                </label>
                <Button
                  className="h-11"
                  disabled={!demande.motif.trim() || gestes.isPending}
                  onClick={() =>
                    gestes.mutate([
                      {
                        type: demande.retirer ? "retirer" : "demander",
                        id: demande.id,
                        motif: demande.motif.trim(),
                      },
                    ])
                  }
                >
                  {demande.retirer ? "Retirer ces heures" : "Demander"}
                </Button>
                <Button variant="ghost" className="h-11" onClick={() => setDemande(null)}>
                  Annuler
                </Button>
              </div>
            )}
          </div>
        );
      })}
      <div className="flex flex-wrap gap-2">
        {commePrevu.length > 0 && jour <= aujourdhui && (
          <Button
            variant="outline"
            className="h-11"
            disabled={gestes.isPending}
            onClick={() => gestes.mutate(commePrevu)}
          >
            Mettre comme prévu
          </Button>
        )}
        {aValider.length > 0 && (
          <Button
            className="h-11"
            disabled={gestes.isPending}
            onClick={() => gestes.mutate(aValider)}
          >
            Valider ce jour
          </Button>
        )}
      </div>
    </section>
  );
}
