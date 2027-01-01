import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { Loader2 } from "lucide-react";
import { requireCapability } from "@/lib/capability-guard";
import { useModuleHeures } from "@/hooks/use-module-heures";
import { useAuth } from "@/lib/auth-context";
import { lundiDe, ajouterJours } from "@/lib/dispos";
import { aujourdhuiParisIso, dePrenom } from "@/lib/heures-equipe";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { rpcHeures, useLectureHeures, useRafraichirHeures } from "@/components/heures-equipe/commun";
import { HorsLigne } from "@/components/hors-ligne/HorsLigne";
import { ouverturePour, useCompteHorsLigne } from "@/components/hors-ligne/useCompteHorsLigne";
import { useSansReseau } from "@/components/hors-ligne/useSansReseau";
import { EquipeHorsLigne } from "@/components/hors-ligne/EquipeHorsLigne";
import { abonnerRetrait, lectureCourante } from "@/lib/hors-ligne/bulletin";
import { lireAvecCopie, ouvrirCopieEquipe } from "@/lib/hors-ligne/equipe";
import { quandConfirme } from "@/lib/hors-ligne/envois";
import { Journee } from "@/components/heures-equipe/Journee";
import { Semaine } from "@/components/heures-equipe/Semaine";
import { Prochaine } from "@/components/heures-equipe/Prochaine";
import { Mois } from "@/components/heures-equipe/Mois";
import { Reglages } from "@/components/heures-equipe/Reglages";

const VUES = ["jour", "semaine", "prochaine", "mois", "reglages"] as const;
type Vue = (typeof VUES)[number];
const LIBELLES: Record<Vue, string> = {
  jour: "La journée",
  semaine: "Valider la semaine",
  prochaine: "Semaine prochaine",
  mois: "Le mois",
  reglages: "Réglages",
};

export const Route = createFileRoute("/_app/heures-equipe")({
  beforeLoad: () => requireCapability("action.validate_hours"),
  validateSearch: (s: Record<string, unknown>): { vue?: Vue; date?: string } => ({
    ...(VUES.includes(s.vue as Vue) ? { vue: s.vue as Vue } : {}),
    ...(typeof s.date === "string" && /^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(s.date)
      ? { date: s.date }
      : {}),
  }),
  head: () => ({
    meta: [
      { title: "Heures de l'équipe — Setup Paris" },
      { name: "description", content: "Saisir, valider et suivre les heures de son équipe." },
    ],
  }),
  component: HeuresEquipePage,
});

function HeuresEquipePage() {
  const { ouvert, chargement } = useModuleHeures();
  if (chargement)
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  // Module fermé : les anciennes pages restent le seul chemin.
  if (!ouvert) return <Navigate to="/validation-heures" replace />;
  return <Contenu />;
}

function Contenu() {
  const { user } = useAuth();
  const { vue = "jour", date } = Route.useSearch();
  const navigate = Route.useNavigate();
  const auj = aujourdhuiParisIso();
  // Hors ligne : « La journée » se lit depuis le téléphone, le reste demande du réseau.
  const { ouvert: horsLigneOuvert, proprio } = useCompteHorsLigne();
  const sansReseau = useSansReseau();
  const uid = user?.id;
  ouvrirCopieEquipe(uid ? async () => ((await ouverturePour(uid)) ? `c:${uid}` : null) : null);
  useEffect(() => () => ouvrirCopieEquipe(null), []);
  const coupe = horsLigneOuvert === true && sansReseau;
  const rafraichir = useRafraichirHeures();
  useEffect(() => quandConfirme((c) => c.donnees.genre === "equipe" && void rafraichir()), [rafraichir]);
  // « Abandonner » ou « Garder la sienne » : la feuille lue date d'avant, elle se relit.
  useEffect(() => abonnerRetrait((genre) => genre === "equipe" && void rafraichir()), [rafraichir]);
  // Le réseau revient sur une journée lue sur le téléphone : elle se relit, la saisie en cours reste.
  useEffect(() => {
    const retour = () => {
      if (lectureCourante()) void rafraichir();
    };
    window.addEventListener("online", retour);
    return () => window.removeEventListener("online", retour);
  }, [rafraichir]);
  // Aujourd'hui, la veille, les personnes et les chantiers à choisir : gardés d'avance.
  useEffect(() => {
    if (horsLigneOuvert !== true || sansReseau) return;
    const lire = (nom: string, args?: Record<string, unknown>) =>
      void lireAvecCopie(nom, args, () => rpcHeures(nom, args)).catch(() => undefined);
    const j = aujourdhuiParisIso();
    lire("heures_equipe_jour", { _jour: j });
    lire("heures_equipe_jour", { _jour: ajouterJours(j, -1) });
    lire("heures_equipe_personnes", { _jour: j });
    lire("heures_chantiers");
  }, [horsLigneOuvert, sansReseau]);
  // La RH et les administrateurs voient « Le mois » ; les réglages sont ouverts à eux et aux chefs par défaut.
  const moi = useLectureHeures<{ total: boolean; prenom: string | null }>(
    ["moi", user?.id],
    "heures_moi",
  );
  const reglages = useLectureHeures<unknown>(["reglages"], "heures_reglages");
  const total = moi.data?.total === true;
  const vues = VUES.filter((v) =>
    v === "mois" ? total : v === "reglages" ? reglages.isSuccess || coupe : true,
  );
  const active: Vue = coupe || (vue === "mois" && moi.data && !total) ? "jour" : vue;

  const jour = date ?? auj;
  const lundi = active === "prochaine" ? lundiDe(date ?? ajouterJours(auj, 7)) : lundiDe(jour);
  const aller = (v: Vue, d?: string) =>
    void navigate({ search: { vue: v, ...(d ? { date: d } : {}) } });

  return (
    <div className="space-y-4 p-4 sm:p-6">
      <PageHeader
        eyebrow="Équipes / Heures de l'équipe"
        title={
          moi.data?.prenom && !total
            ? `Heures de l'équipe ${dePrenom(moi.data.prenom)}`
            : "Heures de l'équipe"
        }
      />
      <nav aria-label="Vue" className="flex flex-wrap gap-2">
        {vues.map((v) => (
          <Button
            key={v}
            variant={active === v ? "default" : "outline"}
            className="h-11 flex-none"
            disabled={coupe && v !== "jour"}
            aria-pressed={active === v}
            onClick={() => aller(v, v === "prochaine" || v === "reglages" ? undefined : date)}
          >
            {LIBELLES[v]}
          </Button>
        ))}
      </nav>
      {coupe && <p className="text-sm text-muted-foreground">Valider la semaine, le mois et les réglages demandent du réseau.</p>}
      <HorsLigne
        ouvert={horsLigneOuvert}
        proprio={proprio}
        page="compte"
        onCorriger={(x) => aller("jour", x.donnees.jour)}
      />
      {active === "jour" && (
        <EquipeHorsLigne.Provider value={horsLigneOuvert === true ? proprio : null}>
          <Journee date={jour} onDate={(d) => aller("jour", d)} />
        </EquipeHorsLigne.Provider>
      )}
      {active === "semaine" && <Semaine lundi={lundi} onDate={(d) => aller("semaine", d)} />}
      {active === "prochaine" && <Prochaine lundi={lundi} onDate={(d) => aller("prochaine", d)} />}
      {active === "mois" && total && <Mois date={jour} onDate={(d) => aller("mois", d)} />}
      {active === "reglages" && <Reglages />}
    </div>
  );
}
