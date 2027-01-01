/** La journée d'une équipe : un bloc par chantier et lieu ; on coche qui était là, on ajuste, on valide d'un coup. */
import { useContext, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { ajouterJours } from "@/lib/dispos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  calculHeures,
  chevauchements,
  cleLigne,
  codeAvecHoraires,
  decaler,
  duree,
  empreinteJour,
  etatRecu,
  gestesDuJour,
  heuresDeJour,
  heureTexte,
  horaires,
  horairesModifies,
  horairesSuite,
  jourLong,
  nomCode,
  personnesPrenom,
  pluriel,
  resumeJour,
  saisieInitiale,
  type AffaireRef,
  type Geste,
  type JourEquipe,
  type LigneFeuille,
  type LigneJourEquipe,
  type Manquants,
  type PersonneDuJour,
  type Saisie,
} from "@/lib/heures-equipe";
import {
  ChoixHeure,
  ChoixPause,
  Etats,
  NavigationJour,
  rpcHeures,
  useGestes,
  useLectureHeures,
} from "./commun";
import { Renforts, type ModeleRenfort } from "./Renforts";
import { DemandeReseau } from "@/components/hors-ligne/HorsLigne";
import { EquipeHorsLigne } from "@/components/hors-ligne/EquipeHorsLigne";
import { useSansReseau } from "@/components/hors-ligne/useSansReseau";
import { lireAvecCopie } from "@/lib/hors-ligne/equipe";
import { abonner, fileDe, noter, type ElementEnvoi, type Note, type Voeu } from "@/lib/hors-ligne/envois";

const TON = {
  vert: "bg-emerald-500/15 text-emerald-800",
  orange: "bg-amber-500/20 text-amber-900",
  gris: "bg-muted text-muted-foreground",
  bleu: "bg-sky-500/15 text-sky-900",
} as const;
const LIEU = { atelier: "Atelier", terrain: "Sur place", bureau: "Bureau" } as const;

type Bloc = {
  cle: string;
  affaire: AffaireRef | null;
  lieu: LigneFeuille["lieu"];
  titre: string;
  sous: string;
  lignes: LigneFeuille[];
};

const cleEtape = (l: LigneFeuille) => [l.etape, l.prevu?.debut, l.prevu?.fin].join("|");
/** La ligne dont l'étape et les horaires prévus sont ceux du plus grand nombre. */
function plusPartagee(lignes: LigneFeuille[]): LigneFeuille | undefined {
  const nb = new Map<string, number>();
  const avec = lignes.filter((l) => l.prevu?.debut);
  for (const l of avec) nb.set(cleEtape(l), (nb.get(cleEtape(l)) ?? 0) + 1);
  return avec.reduce<LigneFeuille | undefined>(
    (m, l) => (!m || nb.get(cleEtape(l))! > nb.get(cleEtape(m))! ? l : m),
    undefined,
  );
}

/** « Congé », « Absent »… : sous « Congés et absences », on dit lequel. */
const sansHoraires = (l: LigneFeuille) =>
  l.code && !codeAvecHoraires(l.code) ? nomCode(l.code) : "Sans horaire";

function blocs(lignes: LigneFeuille[]): Bloc[] {
  const map = new Map<string, Bloc>();
  for (const l of lignes) {
    const sansHoraire = !l.affaire && !codeAvecHoraires(l.code);
    const cle = l.affaire
      ? `${l.affaire.id}|${l.lieu}`
      : sansHoraire
        ? "absences"
        : `code|${l.code}`;
    let b = map.get(cle);
    if (!b) {
      b = {
        cle,
        affaire: l.affaire,
        lieu: l.lieu,
        titre: l.affaire
          ? `${l.affaire.numero} ${l.affaire.nom}`
          : sansHoraire
            ? "Congés et absences"
            : nomCode(l.code),
        sous: "",
        lignes: [],
      };
      map.set(cle, b);
    }
    b.lignes.push(l);
  }
  for (const b of map.values()) {
    // Deux étapes le même jour (la livraison et le montage) : le titre suit la plus partagée.
    const modele = plusPartagee(b.lignes);
    const p = modele?.prevu;
    const quoi = modele?.etape ?? (b.lieu ? LIEU[b.lieu] : "");
    b.sous = [quoi, p?.debut ? `prévu de ${heureTexte(p.debut)} à ${heureTexte(p.fin)}` : ""]
      .filter(Boolean)
      .join(", ");
    b.lignes.sort((a, z) => a.personne.localeCompare(z.personne, "fr"));
  }
  return [...map.values()];
}

export function Journee({ date, onDate }: { date: string; onDate: (d: string) => void }) {
  const q = useLectureHeures<JourEquipe>(["jour", date], "heures_equipe_jour", { _jour: date });
  return (
    <div className="space-y-4">
      <NavigationJour
        libelle={jourLong(date)}
        precedent="Jour précédent"
        suivant="Jour suivant"
        onAvant={() => onDate(ajouterJours(date, -1))}
        onApres={() => onDate(ajouterJours(date, 1))}
      />
      {/* Une relecture ratée garde la feuille, et donc les saisies, à l'écran. */}
      {q.data && q.error && (
        <p
          role="alert"
          className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm"
        >
          La relecture a échoué. Vos saisies sont gardées. {q.error.message}
        </p>
      )}
      <Etats chargement={q.isLoading} erreur={q.data ? null : q.error}>
        {q.data && <Feuille key={empreinteJour(q.data)} data={q.data} />}
      </Etats>
    </div>
  );
}

function Feuille({ data }: { data: JourEquipe }) {
  const mobile = useIsMobile();
  const [saisies, setSaisies] = useState<Record<string, Saisie>>({});
  const [ajoutees, setAjoutees] = useState<LigneFeuille[]>([]);
  const [ajout, setAjout] = useState(false);
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [veille, setVeille] = useState(false);
  const gestes = useGestes();
  // Hors ligne ouvert : la saisie est gardée sur le téléphone avant de partir.
  const proprio = useContext(EquipeHorsLigne);
  const sansReseau = useSansReseau();
  const [enCours, setEnCours] = useState(false);
  const [elements, setElements] = useState<ElementEnvoi[]>([]);
  useEffect(() => {
    if (!proprio) return;
    const lire = () =>
      void fileDe(proprio)
        .liste()
        .then((l) => setElements(l.filter((x) => x.donnees.genre === "equipe" && x.donnees.jour === data.jour)))
        .catch(() => undefined);
    lire();
    return abonner(lire);
  }, [proprio, data.jour]);
  useEffect(() => {
    (window as unknown as { __staffingSaisie?: boolean }).__staffingSaisie =
      Object.keys(saisies).length > 0 || ajoutees.length > 0;
    return () => {
      (window as unknown as { __staffingSaisie?: boolean }).__staffingSaisie = false;
    };
  }, [saisies, ajoutees]);
  /** Ce qui attend sur le téléphone reste affiché par-dessus la feuille lue. */
  const garde = useMemo(() => {
    const parPersonne = new Map<string, ElementEnvoi>();
    for (const x of elements) if (x.donnees.genre === "equipe") parPersonne.set(x.donnees.employe_id, x);
    const saisiesGardees: Record<string, Saisie> = {};
    const lignesGardees: LigneFeuille[] = [];
    for (const x of parPersonne.values()) {
      if (x.donnees.genre !== "equipe") continue;
      const emp = x.donnees.employe_id;
      for (const v of x.donnees.voulu) {
        const l = data.lignes.find(
          (y) => y.employe_id === emp && (y.affaire?.id ?? null) === v.affaire_id && (y.affaire ? null : y.code) === v.code,
        );
        if (l) saisiesGardees[cleLigne(l)] = v.saisie;
        else if (v.ajoutee) {
          lignesGardees.push(v.ajoutee);
          saisiesGardees[v.ajoutee.cle] = v.saisie;
        }
      }
    }
    return { parPersonne, saisies: saisiesGardees, lignes: lignesGardees };
  }, [elements, data.lignes]);
  const manquants = useLectureHeures<Manquants>(
    ["manquants", data.jour, "jour"],
    "heures_manquants",
    {
      _du: data.jour,
      _au: data.jour,
    },
  );
  const enregistrer = () => {
    if (proprio) return void enregistrerGarde();
    gestes.mutate(aEnregistrer, {
      // Après un enregistrement réussi, la base fait foi.
      onSuccess: () => {
        setSaisies({});
        setAjoutees([]);
        setOuverte(null);
      },
    });
  };

  const lignes = useMemo(
    () => {
      const base: LigneFeuille[] = data.lignes.map((l) => ({ ...l, cle: cleLigne(l) }));
      const vues = new Set(base.map((l) => l.cle));
      for (const l of [...garde.lignes, ...ajoutees])
        if (!vues.has(l.cle)) {
          vues.add(l.cle);
          base.push(l);
        }
      return base;
    },
    [data.lignes, ajoutees, garde.lignes],
  );
  const toutes = useMemo(() => ({ ...garde.saisies, ...saisies }), [garde.saisies, saisies]);
  const groupes = useMemo(() => blocs(lignes), [lignes]);
  // Ni au planning, ni rien d'envoyé : sans ce rappel, personne ne les verrait.
  const oublis = (manquants.data?.personnes ?? []).filter(
    (p) => !p.moi && !lignes.some((l) => l.employe_id === p.employe_id),
  );
  const saisie = (l: LigneFeuille) => toutes[l.cle] ?? saisieInitiale(l);
  const regler = (l: LigneFeuille, patch: Partial<Saisie>) =>
    setSaisies((s) => ({ ...s, [l.cle]: { ...(s[l.cle] ?? garde.saisies[l.cle] ?? saisieInitiale(l)), ...patch } }));
  // « Absent » posé par la RH : déjà compté, et le chef n'a pas le motif à enregistrer.
  const modifiable = (l: LigneFeuille) =>
    l.droit === "valider" &&
    !data.arrete &&
    data.jour <= data.aujourdhui &&
    (!!l.id || l.code !== "absent");

  const futur = data.jour > data.aujourdhui;
  const sansEnvoi = lignes.filter(
    (l) =>
      modifiable(l) &&
      !l.id &&
      l.affaire &&
      !saisie(l).on &&
      !l.ailleurs &&
      l.dispo !== "pas_dispo",
  );
  const prenoms = [...new Set(sansEnvoi.map((l) => l.prenom))];
  const personneDe = (g: Geste) =>
    "employe_id" in g ? g.employe_id : "id" in g ? lignes.find((l) => l.id === g.id)?.employe_id ?? "" : "";
  const tousLesGestes = gestesDuJour(data.jour, lignes, toutes);
  // Avec une file, une personne dont rien n'a changé depuis ce qui attend n'est pas renvoyée.
  const dejaGardes = garde.parPersonne.size ? gestesDuJour(data.jour, lignes, garde.saisies) : [];
  const signature = (l: Geste[], emp: string) => JSON.stringify(l.filter((g) => personneDe(g) === emp));
  const changees = new Set(
    [...new Set([...tousLesGestes.map(personneDe), ...garde.parPersonne.keys()])].filter((emp) =>
      garde.parPersonne.has(emp)
        ? signature(tousLesGestes, emp) !== signature(dejaGardes, emp)
        : tousLesGestes.some((g) => personneDe(g) === emp),
    ),
  );
  const aEnregistrer = garde.parPersonne.size ? tousLesGestes.filter((g) => changees.has(personneDe(g))) : tousLesGestes;
  const resume = resumeJour(lignes, toutes);
  const doubles = chevauchements(lignes, toutes);
  const motifManque = lignes.some(
    (l) =>
      saisie(l).on &&
      l.statut === "valide" &&
      horairesModifies(l, saisie(l)) &&
      !saisie(l).motif?.trim(),
  );
  const nbPersonnes = changees.size;
  const rien = !changees.size;
  const motBouton = nbPersonnes ? `Valider ${pluriel(nbPersonnes, "personne")}` : "Rien à valider";

  // Le chantier du jour, son lieu et ses horaires : les renforts arrivent d'habitude avec l'équipe.
  const modeles = groupes.flatMap((g): ModeleRenfort[] => {
    if (!g.affaire) return [];
    const l = g.lignes.find((x) => saisie(x).debut && saisie(x).fin);
    const s = l && saisie(l);
    return [
      {
        affaire: g.affaire,
        lieu: g.lieu === "atelier" ? "atelier" : "terrain",
        debut: s?.debut ?? "08:00",
        fin: s?.fin ?? "17:00",
        pause: s?.pause ?? 60,
      },
    ];
  });

  /** Un envoi par personne et par jour, avec tous ses gestes de ce jour. */
  const enregistrerGarde = async () => {
    if (!proprio) return;
    setEnCours(true);
    const notes: { emp: string; note: Note; gestes: Geste[] }[] = [];
    for (const emp of changees) {
      const siennes = lignes.filter((l) => l.employe_id === emp);
      const gestesDeLui = tousLesGestes.filter((g) => personneDe(g) === emp);
      const attend = garde.parPersonne.get(emp);
      if (!gestesDeLui.length && attend) {
        await fileDe(proprio).abandonner(attend.cle);
        notes.push({ emp, note: { etat: "envoye", reponse: null }, gestes: [] });
        continue;
      }
      const voulu: Voeu[] = siennes
        .filter((l) => modifiable(l) && (saisie(l).on || !!l.id))
        .map((l) => ({
          affaire_id: l.affaire?.id ?? null,
          code: l.affaire ? null : l.code,
          titre: l.affaire ? `${l.affaire.numero} ${l.affaire.nom}` : nomCode(l.code),
          saisie: saisie(l),
          ...(l.ajoutee ? { ajoutee: l } : {}),
        }));
      const vu = (siennes.find((l) => (l as { vu?: string }).vu) as { vu?: string } | undefined)?.vu ?? "vide";
      const note = await noter(
        proprio,
        `equipe:${emp}:${data.jour}`,
        {
          genre: "equipe",
          jour: data.jour,
          employe_id: emp,
          personne: siennes[0]?.personne ?? "",
          gestes: gestesDeLui,
          base: vu,
          voulu,
        },
        vu,
      );
      notes.push({ emp, note, gestes: gestesDeLui });
    }
    const compte = (e: Note["etat"]) => notes.filter((n) => n.note.etat === e).length;
    if (compte("envoye")) toast.success(`Enregistré : ${pluriel(compte("envoye"), "personne")}.`);
    if (compte("garde"))
      toast.info(`Gardé sur ce téléphone, pas encore envoyé : ${pluriel(compte("garde"), "personne")}.`, { duration: 8000 });
    for (const n of notes) if (n.note.etat === "refus") toast.error(n.note.raison, { duration: 10_000 });
    if (compte("conflit")) toast.error("Quelqu'un a changé la journée : choisissez dans « saisies à envoyer ».", { duration: 10_000 });
    const impossibles = notes.filter((n) => n.note.etat === "impossible");
    if (impossibles.length) {
      toast.error("Ce téléphone n'a pas pu garder la saisie. Elle reste à l'écran.", { duration: 10_000 });
      if (!sansReseau) gestes.mutate(impossibles.flatMap((n) => n.gestes));
    }
    // Ce qui est dans la file s'affiche depuis la file ; le reste reste à l'écran.
    const partis = new Set(notes.filter((n) => n.note.etat !== "impossible").map((n) => n.emp));
    const clesParties = new Set(lignes.filter((l) => partis.has(l.employe_id)).map((l) => l.cle));
    setSaisies((s) => Object.fromEntries(Object.entries(s).filter(([k]) => !clesParties.has(k))));
    setAjoutees((a) => a.filter((l) => !partis.has(l.employe_id)));
    setOuverte(null);
    setEnCours(false);
  };

  const reprendreLaVeille = async () => {
    setVeille(true);
    try {
      const args = { _jour: ajouterJours(data.jour, -1) };
      const hier = await lireAvecCopie("heures_equipe_jour", args, () => rpcHeures<JourEquipe>("heures_equipe_jour", args));
      // Jamais les congés : seulement les lignes de chantier qui avaient des horaires.
      const veilles = hier.lignes.filter(
        (h): h is LigneJourEquipe & { affaire: AffaireRef; debut: string; fin: string } =>
          !!h.id && !!h.affaire && !!h.debut && !!h.fin,
      );
      const nouvelles: LigneFeuille[] = [];
      let n = 0;
      const patch: Record<string, Saisie> = {};
      for (const h of veilles) {
        const horairesHier = { debut: h.debut, fin: h.fin, pause: h.pause ?? 0 };
        const auj = lignes.filter((l) => l.employe_id === h.employe_id);
        const meme = auj.find((l) => l.affaire?.id === h.affaire.id);
        if (meme) {
          if (!meme.id && modifiable(meme)) {
            patch[meme.cle] = { ...saisie(meme), ...horairesHier, on: true };
            n++;
          }
        } else if (!auj.length && h.droit === "valider") {
          const l: LigneFeuille = {
            ...h,
            id: null,
            statut: null,
            motif: null,
            source: null,
            prevu: null,
            ailleurs: false,
            repas_non_fourni: false,
            mot: null,
            dispo: null,
            heures: null,
            nuit: null,
            cle: `veille-${h.employe_id}-${h.affaire.id}`,
            ajoutee: true,
          };
          nouvelles.push(l);
          n++;
        }
      }
      setSaisies((s) => ({ ...s, ...patch }));
      setAjoutees((a) => [...a, ...nouvelles.filter((x) => !a.some((y) => y.cle === x.cle))]);
      toast.success(
        n
          ? `Repris de la veille : ${pluriel(n, "ligne")}. Vérifiez puis validez.`
          : "Rien à reprendre de la veille.",
      );
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setVeille(false);
    }
  };

  const lectureSeule = (l: LigneFeuille) =>
    l.statut === "valide"
      ? `Validé${l.chef ? ` par ${l.chef}` : ""}`
      : l.chef
        ? `Chez ${l.chef}`
        : "Chez la RH";

  return (
    <div className={`space-y-4 ${mobile ? "pb-24" : ""}`}>
      {data.arrete && (
        <p className="rounded-xl border border-border bg-muted p-3 text-sm font-medium">
          Le mois est arrêté : la RH doit le rouvrir pour changer une heure.
        </p>
      )}
      {futur && (
        <p className="rounded-xl border border-border bg-muted p-3 text-sm">
          Journée à venir : voici le prévu, rien ne se saisit encore.
        </p>
      )}
      {!groupes.length && !oublis.length && (
        <p className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
          Personne de votre équipe n'est prévu ni n'a envoyé d'heures ce jour-là.
        </p>
      )}
      {oublis.length > 0 && !data.arrete && (
        <section
          aria-label="Rien reçu"
          className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3"
        >
          <p className="min-w-0 flex-1 basis-56 text-[15px]">
            <strong>Rien reçu, et pas au planning :</strong>{" "}
            {personnesPrenom(
              oublis.length > 8
                ? [
                    ...oublis.slice(0, 7).map((p) => p.personne),
                    `${pluriel(oublis.length - 7, "autre")}`,
                  ]
                : oublis.map((p) => p.personne),
            )}
            .
          </p>
          <Button variant="outline" className="h-11" onClick={() => setAjout(true)}>
            {oublis.length > 1 ? "Saisir leurs heures" : "Saisir ses heures"}
          </Button>
        </section>
      )}
      {prenoms.length > 0 && (
        <Button
          variant="outline"
          className="h-auto min-h-11 whitespace-normal text-left"
          onClick={() => sansEnvoi.forEach((l) => regler(l, { on: true }))}
        >
          {personnesPrenom(prenoms)} {prenoms.length > 1 ? "étaient" : "était"} là, comme prévu
        </Button>
      )}

      {groupes.map((g) => {
        const cibles = g.lignes.filter((l) => !l.id && modifiable(l) && l.affaire);
        // D'abord quelqu'un de la même étape : le chauffeur n'a pas les horaires des monteurs.
        const envoyes = g.lignes.filter((l) => l.id && l.statut !== "rejete" && l.debut);
        const modele =
          envoyes.find((l) => cibles[0] && cleEtape(l) === cleEtape(cibles[0])) ?? envoyes[0];
        const la = g.lignes.filter((l) => (l.droit === "valider" ? saisie(l).on : !!l.id));
        const total = la.reduce(
          (a, l) =>
            a +
            (l.droit === "valider"
              ? calculHeures(saisie(l).debut, saisie(l).fin, saisie(l).pause).total
              : Number(l.heures ?? 0)),
          0,
        );
        return (
          <section
            key={g.cle}
            aria-label={g.titre}
            className="overflow-hidden rounded-xl border border-border bg-card"
          >
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3.5">
              <div className="min-w-0">
                <h2 className="text-base font-semibold">{g.titre}</h2>
                {g.sous && <span className="text-muted-foreground">{g.sous}</span>}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                {modele && cibles.length > 0 && (
                  <button
                    type="button"
                    className="min-h-11 text-sm font-medium text-primary underline"
                    onClick={() =>
                      cibles.forEach((l) =>
                        regler(l, {
                          debut: modele.debut,
                          fin: modele.fin,
                          pause: modele.pause ?? 0,
                        }),
                      )
                    }
                  >
                    Les mêmes horaires que {modele.prenom}
                  </button>
                )}
                <strong className="font-semibold">
                  {pluriel(new Set(la.map((l) => l.employe_id)).size, "personne")}, {duree(total)}
                </strong>
              </div>
            </div>
            {mobile ? (
              <ul className="divide-y divide-border border-t border-border">
                {g.lignes.map((l) => {
                  const s = saisie(l),
                    e = etatRecu(l),
                    c = calculHeures(s.debut, s.fin, s.pause),
                    ecrit = modifiable(l);
                  return (
                    <li key={l.cle} className="space-y-2 px-3 py-3">
                      <div className="flex items-start gap-3">
                        {l.droit === "valider" ? (
                          <label className="flex h-11 w-11 flex-none items-center justify-center">
                            <input
                              type="checkbox"
                              className="h-6 w-6 accent-primary"
                              checked={s.on}
                              disabled={!ecrit}
                              aria-label={`${l.personne} était là`}
                              onChange={(ev) => regler(l, { on: ev.target.checked })}
                            />
                          </label>
                        ) : (
                          <span className="w-11 flex-none" />
                        )}
                        <div className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{l.personne}</span>
                          <span
                            className={`mt-0.5 inline-block rounded-full px-2 py-0.5 text-xs font-medium ${TON[e.ton]}`}
                          >
                            {e.texte}
                          </span>
                          <Notes l={l} double={doubles[l.cle]} attente={garde.parPersonne.get(l.employe_id)} />
                        </div>
                        <div className="text-right">
                          <strong className="block whitespace-nowrap text-base">
                            {l.droit === "valider" ? duree(c.total) : duree(l.heures)}
                          </strong>
                          {c.nuit > 0 && (
                            <span className="block whitespace-nowrap text-xs text-primary">
                              dont {duree(c.nuit)} de nuit
                            </span>
                          )}
                        </div>
                      </div>
                      {l.droit !== "valider" ? (
                        <p className="pl-14 text-sm text-muted-foreground">{lectureSeule(l)}</p>
                      ) : (
                        <div className="flex items-center justify-between gap-2 pl-14">
                          <span className="min-w-0 text-sm text-muted-foreground">
                            {s.debut ? horaires(s.debut, s.fin, s.pause) : sansHoraires(l)}
                          </span>
                          {ecrit && (
                            <Button
                              variant="outline"
                              className="h-11"
                              aria-expanded={ouverte === l.cle}
                              onClick={() => setOuverte(ouverte === l.cle ? null : l.cle)}
                            >
                              {ouverte === l.cle ? "C'est bon" : "Changer"}
                            </Button>
                          )}
                        </div>
                      )}
                      {ouverte === l.cle && ecrit && (
                        <div className="space-y-2 pl-14">
                          {s.debut &&
                            s.fin &&
                            (["debut", "fin", "pause"] as const).map((champ) => {
                              const libelle =
                                champ === "debut" ? "Début" : champ === "fin" ? "Fin" : "Pause";
                              const bouger = (n: number) =>
                                regler(
                                  l,
                                  champ === "pause"
                                    ? {
                                        pause: Math.min(300, Math.max(0, s.pause + 15 * n)),
                                        on: true,
                                      }
                                    : { [champ]: decaler(s[champ]!, n), on: true },
                                );
                              return (
                                <div key={champ} className="flex items-center gap-2">
                                  <span className="flex-1 font-medium">{libelle}</span>
                                  <Button
                                    variant="outline"
                                    className="h-11 w-11 text-xl"
                                    aria-label={`${libelle} de ${l.prenom} : un quart d'heure de moins`}
                                    onClick={() => bouger(-1)}
                                  >
                                    −
                                  </Button>
                                  {champ === "pause" ? (
                                    <ChoixPause
                                      label={`Pause de ${l.prenom}`}
                                      valeur={s.pause}
                                      onChange={(v) => regler(l, { pause: v, on: true })}
                                    />
                                  ) : (
                                    <ChoixHeure
                                      label={`${libelle} de ${l.prenom}`}
                                      valeur={s[champ]!}
                                      onChange={(v) => regler(l, { [champ]: v, on: true })}
                                    />
                                  )}
                                  <Button
                                    variant="outline"
                                    className="h-11 w-11 text-xl"
                                    aria-label={`${libelle} de ${l.prenom} : un quart d'heure de plus`}
                                    onClick={() => bouger(1)}
                                  >
                                    +
                                  </Button>
                                </div>
                              );
                            })}
                          <Repas
                            l={l}
                            s={s}
                            total={heuresDeJour(l.employe_id, lignes, saisies)}
                            regler={regler}
                          />
                        </div>
                      )}
                      {ecrit && l.statut === "valide" && horairesModifies(l, s) && (
                        <Motif l={l} s={s} regler={regler} />
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="overflow-x-auto border-t border-border">
                <table className="w-full min-w-[860px] text-sm">
                  <thead className="bg-muted/50 text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <tr>
                      {[
                        "Là",
                        "Personne",
                        "Reçu du téléphone",
                        "Début",
                        "Fin",
                        "Pause",
                        "Total",
                        "Sans repas",
                      ].map((t) => (
                        <th key={t} scope="col" className="px-3 py-2 font-semibold">
                          {t}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {g.lignes.map((l) => {
                      const s = saisie(l),
                        e = etatRecu(l),
                        c = calculHeures(s.debut, s.fin, s.pause),
                        ecrit = modifiable(l);
                      return (
                        <tr key={l.cle} className="align-top">
                          <td className="px-3 py-2">
                            {l.droit === "valider" && (
                              <label className="flex h-11 w-8 items-center">
                                <input
                                  type="checkbox"
                                  className="h-5 w-5 accent-primary"
                                  checked={s.on}
                                  disabled={!ecrit}
                                  aria-label={`${l.personne} était là`}
                                  onChange={(ev) => regler(l, { on: ev.target.checked })}
                                />
                              </label>
                            )}
                          </td>
                          <th scope="row" className="px-3 py-2 text-left">
                            <span className="block font-semibold">{l.personne}</span>
                            <span className="block text-[13px] font-normal text-muted-foreground">
                              {l.metier}
                            </span>
                            <Notes l={l} double={doubles[l.cle]} attente={garde.parPersonne.get(l.employe_id)} />
                          </th>
                          <td className="px-3 py-3">
                            <span
                              className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${TON[e.ton]}`}
                            >
                              {e.texte}
                            </span>
                            {ecrit && l.statut === "valide" && horairesModifies(l, s) && (
                              <Motif l={l} s={s} regler={regler} />
                            )}
                          </td>
                          {l.droit !== "valider" ? (
                            <>
                              <td colSpan={3} className="px-3 py-3 text-muted-foreground">
                                {lectureSeule(l)}
                                {l.debut ? ` · ${horaires(l.debut, l.fin, l.pause)}` : ""}
                              </td>
                              <td className="px-3 py-3 font-semibold">{duree(l.heures)}</td>
                              <td />
                            </>
                          ) : s.debut && s.fin ? (
                            <>
                              <td className="px-2 py-2">
                                <ChoixHeure
                                  valeur={s.debut}
                                  label={`Début de ${l.personne}`}
                                  disabled={!ecrit}
                                  onChange={(v) => regler(l, { debut: v, on: true })}
                                />
                              </td>
                              <td className="px-2 py-2">
                                <ChoixHeure
                                  valeur={s.fin}
                                  label={`Fin de ${l.personne}`}
                                  disabled={!ecrit}
                                  onChange={(v) => regler(l, { fin: v, on: true })}
                                />
                              </td>
                              <td className="px-2 py-2">
                                <ChoixPause
                                  valeur={s.pause}
                                  label={`Pause de ${l.personne}`}
                                  disabled={!ecrit}
                                  onChange={(v) => regler(l, { pause: v, on: true })}
                                />
                              </td>
                              <td className="px-3 py-2">
                                <strong className="block text-[15px]">{duree(c.total)}</strong>
                                {c.nuit > 0 && (
                                  <span className="block whitespace-nowrap text-xs text-primary">
                                    dont {duree(c.nuit)} de nuit
                                  </span>
                                )}
                                {l.prevu?.heures != null && (
                                  <span className="block whitespace-nowrap text-xs text-muted-foreground">
                                    prévu {duree(l.prevu.heures)}
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-2">
                                <Repas
                                  l={l}
                                  s={s}
                                  total={heuresDeJour(l.employe_id, lignes, saisies)}
                                  regler={regler}
                                  seul
                                  desactive={!ecrit}
                                />
                              </td>
                            </>
                          ) : (
                            <>
                              <td colSpan={3} className="px-3 py-3 text-muted-foreground">
                                {sansHoraires(l)}
                              </td>
                              <td className="px-3 py-3">—</td>
                              <td />
                            </>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}

      {proprio && (sansReseau || !data.renforts) ? <DemandeReseau titre="Renforts" /> : <Renforts data={data} modeles={modeles} />}

      <div className="space-y-3 rounded-xl border border-border bg-card px-4 py-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              className="h-11"
              aria-expanded={ajout}
              disabled={data.arrete || futur}
              onClick={() => setAjout((v) => !v)}
            >
              Ajouter une personne
            </Button>
            <Button
              variant="outline"
              className="h-11"
              disabled={data.arrete || futur || veille}
              onClick={() => void reprendreLaVeille()}
            >
              Reprendre la veille
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span>
              <strong>
                {pluriel(resume.personnes, "personne")}, {duree(resume.total)}.
              </strong>{" "}
              {resume.sans > 0 ? `${pluriel(resume.sans, "personne")} sans heures` : ""}
            </span>
            {!mobile && (
              <Button
                className="h-11 px-5"
                disabled={rien || motifManque || gestes.isPending || enCours}
                onClick={enregistrer}
              >
                {motBouton}
              </Button>
            )}
          </div>
        </div>
        {motifManque && (
          <p role="alert" className="text-sm text-destructive">
            Une ligne déjà validée est corrigée : dites pourquoi.
          </p>
        )}
        {ajout && (
          <Ajouter
            jour={data.jour}
            blocs={groupes.filter((g) => g.affaire)}
            lignes={lignes}
            oublis={new Set(oublis.map((p) => p.employe_id))}
            onAjouter={(l) => {
              // Deuxième chantier de la journée : il commence où le premier finit.
              const siens = lignes
                .filter((x) => x.employe_id === l.employe_id && (x.id || saisie(x).on))
                .map((x) => (x.droit === "valider" ? saisie(x) : x));
              setAjoutees((a) => [...a, { ...l, ...horairesSuite(l.prevu, siens) }]);
              // Plusieurs oublis : on reste sur la liste pour enchaîner.
              if (oublis.filter((p) => p.employe_id !== l.employe_id).length === 0) setAjout(false);
            }}
          />
        )}
      </div>
      {mobile && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card p-3 pb-[max(12px,env(safe-area-inset-bottom))]">
          <Button
            className="h-12 w-full text-base"
            disabled={rien || motifManque || gestes.isPending || enCours}
            onClick={enregistrer}
          >
            {motBouton}
          </Button>
        </div>
      )}
    </div>
  );
}

function Notes({ l, double, attente }: { l: LigneFeuille; double?: string; attente?: ElementEnvoi | undefined }) {
  return (
    <>
      {attente && (
        <span className="block text-[13px] font-medium text-primary">
          {attente.etat === "refuse"
            ? `Refusé : ${attente.raison}`
            : attente.etat === "conflit"
              ? "Changé par quelqu'un d'autre : à choisir."
              : attente.essais
                ? "Envoi non confirmé, il repartira"
                : "Gardé sur ce téléphone, pas encore envoyé"}
        </span>
      )}
      {double && (
        <span className="block text-[13px] font-medium text-destructive">
          En même temps que {double} : changez l'un des deux.
        </span>
      )}
      {l.mot && (
        <span className="block text-[13px] font-normal text-muted-foreground">« {l.mot} »</span>
      )}
      {l.repas_non_fourni && (
        <span className="block text-[13px] font-medium text-amber-800">Pas de repas fourni</span>
      )}
      {l.statut === "rejete" && l.motif && (
        <span className="block text-[13px] font-normal text-amber-800">{l.motif}</span>
      )}
    </>
  );
}
function Repas({
  l,
  s,
  total,
  regler,
  seul,
  desactive,
}: {
  l: LigneFeuille;
  s: Saisie;
  total: number;
  regler: (l: LigneFeuille, p: Partial<Saisie>) => void;
  seul?: boolean;
  desactive?: boolean;
}) {
  return (
    <label className="flex min-h-11 items-center gap-2">
      <input
        type="checkbox"
        className="h-5 w-5 accent-primary"
        checked={s.repas}
        disabled={desactive || (!s.repas && total < 7)}
        aria-label={seul ? `${l.personne} : pas de repas fourni` : undefined}
        onChange={(e) => regler(l, { repas: e.target.checked })}
      />
      {!seul && <span>Pas de repas fourni</span>}
    </label>
  );
}
function Motif({
  l,
  s,
  regler,
}: {
  l: LigneFeuille;
  s: Saisie;
  regler: (l: LigneFeuille, p: Partial<Saisie>) => void;
}) {
  return (
    <Input
      className="mt-1 h-11"
      maxLength={300}
      aria-label={`Pourquoi corriger les heures de ${l.personne}`}
      placeholder="Pourquoi ? La personne le lira"
      value={s.motif ?? ""}
      onChange={(e) => regler(l, { motif: e.target.value })}
    />
  );
}

function Ajouter({
  jour,
  blocs: liste,
  lignes,
  oublis,
  onAjouter,
}: {
  jour: string;
  blocs: Bloc[];
  lignes: readonly LigneFeuille[];
  oublis: Set<string>;
  onAjouter: (l: LigneFeuille) => void;
}) {
  const q = useLectureHeures<PersonneDuJour[]>(["personnes", jour], "heures_equipe_personnes", {
    _jour: jour,
  });
  const [texte, setTexte] = useState("");
  const [recherche, setRecherche] = useState("");
  const [choix, setChoix] = useState(liste[0]?.cle ?? "");
  const chantiers = useLectureHeures<AffaireRef[]>(["chantiers", recherche], "heures_chantiers", {
    _recherche: recherche || undefined,
  });
  const bloc = liste.find((b) => b.cle === choix);
  const autre = !bloc ? chantiers.data?.find((a) => a.id === choix) : undefined;
  const affaire = bloc?.affaire ?? autre ?? null;
  const libre = (p: PersonneDuJour) =>
    !p.pris && (p.dispo === "journee" || p.dispo === "tout" || p.dispo === "soiree");
  // Une personne déjà là peut avoir un deuxième chantier. Une absence seulement posée laisse noter des heures.
  const siennes = (p: PersonneDuJour) => lignes.filter((l) => l.employe_id === p.employe_id);
  const dejaLa = (p: PersonneDuJour) =>
    siennes(p).filter((l) => l.id || l.affaire || codeAvecHoraires(l.code));
  const t = texte.trim().toLowerCase();
  const personnes = (q.data ?? [])
    .filter(
      (p) =>
        !(affaire && siennes(p).some((l) => l.affaire?.id === affaire.id)) &&
        (t
          ? p.personne.toLowerCase().includes(t)
          : !dejaLa(p).length && (libre(p) || oublis.has(p.employe_id))),
    )
    .sort(
      (a, b) =>
        Number(oublis.has(b.employe_id)) - Number(oublis.has(a.employe_id)) ||
        Number(libre(b)) - Number(libre(a)),
    )
    .slice(0, 20);

  const ajouter = (p: PersonneDuJour) => {
    if (!affaire) return;
    const modele = plusPartagee(bloc?.lignes ?? []);
    // Sans bloc choisi, le métier de la personne donne le lieu (en base) : un menuisier reste à l'atelier.
    const lieu = bloc?.lieu ?? null;
    onAjouter({
      ...p,
      id: null,
      genre: "affaire",
      affaire,
      code: null,
      lieu,
      etape: (modele ?? bloc?.lignes.find((l) => l.etape))?.etape ?? null,
      debut: null,
      fin: null,
      pause: null,
      heures: null,
      nuit: null,
      statut: null,
      motif: null,
      source: null,
      prevu: modele?.prevu ?? null,
      chef: null,
      chef_titre: null,
      droit: "valider",
      ailleurs: false,
      // Le repas est celui de la journée : une deuxième ligne ne l'efface pas.
      repas_non_fourni: siennes(p).some((l) => l.repas_non_fourni),
      mot: null,
      cle: `ajout-${p.employe_id}-${affaire.id}`,
      ajoutee: true,
    });
  };

  return (
    <div className="space-y-3 border-t border-border pt-3">
      <div className="flex flex-wrap gap-2">
        <label className="flex min-w-0 flex-1 basis-56 flex-col gap-1 text-sm font-medium">
          Sur quel chantier
          <select
            value={choix}
            onChange={(e) => setChoix(e.target.value)}
            className="h-11 w-full rounded-lg border border-input bg-card px-2 font-normal"
          >
            <option value="">Choisir…</option>
            {liste.map((b) => (
              <option key={b.cle} value={b.cle}>
                {b.titre}
                {b.sous ? ` · ${b.sous}` : ""}
              </option>
            ))}
            {chantiers.data
              ?.filter((a) => !liste.some((b) => b.affaire?.id === a.id))
              .map((a) => (
                <option key={a.id} value={a.id}>
                  {a.numero} {a.nom}
                </option>
              ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1 text-sm font-medium">
          Chercher un autre chantier
          <Input
            className="h-11"
            maxLength={60}
            value={recherche}
            onChange={(e) => setRecherche(e.target.value)}
            placeholder="Numéro ou nom"
          />
        </label>
        <label className="flex min-w-0 flex-1 basis-40 flex-col gap-1 text-sm font-medium">
          Chercher une personne
          <Input
            className="h-11"
            value={texte}
            onChange={(e) => setTexte(e.target.value)}
            placeholder="Nom ou prénom"
          />
        </label>
      </div>
      <strong className="block">
        {t
          ? "Résultats"
          : oublis.size
            ? "Rien reçu, puis les dispos"
            : "Dispos ce jour-là, pas encore prévus"}
      </strong>
      <Etats
        chargement={q.isLoading}
        erreur={q.error}
        vide={
          personnes.length
            ? null
            : t
              ? "Aucune personne trouvée."
              : "Personne n'a donné de dispo libre : cherchez par nom."
        }
      >
        {personnes.map((p) => (
          <div key={p.employe_id} className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[15px]">
              {p.personne}
              {p.metier ? `, ${p.metier}` : ""}
              {dejaLa(p).length
                ? ` · déjà là : ${dejaLa(p)
                    .map((l) => l.affaire?.numero ?? nomCode(l.code).toLowerCase())
                    .join(", ")}`
                : siennes(p).length
                  ? " · absence posée ce jour-là"
                  : oublis.has(p.employe_id)
                    ? " · rien reçu"
                    : p.pris
                      ? " · déjà prévu ailleurs"
                      : p.dispo === "pas_dispo"
                        ? " · avait dit : pas dispo"
                        : ""}
            </span>
            <Button
              variant="outline"
              className="h-11"
              disabled={!affaire}
              onClick={() => ajouter(p)}
            >
              + {p.prenom}
            </Button>
          </div>
        ))}
      </Etats>
      {!affaire && <p className="text-sm text-muted-foreground">Choisissez d'abord le chantier.</p>}
    </div>
  );
}
