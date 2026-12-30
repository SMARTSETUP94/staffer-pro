/** « Mon planning », sur la page d'accueil : les prochaines journées prévues. Même lecture que la page « Mon planning ». */
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Calendar, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { adaptateurCompte } from "@/components/heures/adaptateurs-heures";
import { useAuth } from "@/lib/auth-context";
import { jourLong } from "@/lib/heures-equipe";
import {
  couleurMission,
  horaireMission,
  nomChantier,
  phraseAbsence,
  plansDuJour,
  quand,
  titreMission,
  type Mission,
} from "@/lib/mon-planning";

export function MonPlanningCarte({
  onMission,
}: {
  /** Ouvre l'équipe de ce chantier, ce jour-là. */
  onMission: (jour: string, mission: Mission) => void;
}) {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["mon-planning", user?.id],
    enabled: !!user,
    retry: false,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    queryFn: () => adaptateurCompte(user!.id).planning(),
  });
  const p = q.data;
  const jours = (p?.jours ?? [])
    .filter(
      (j) =>
        j.jour >= p!.aujourdhui &&
        (j.missions.length || j.absence || plansDuJour(p!, j.jour).length),
    )
    .slice(0, 5);
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
        <div className="flex items-center gap-2">
          <Calendar className="h-5 w-5 text-primary" />
          <CardTitle className="text-base">Mon planning</CardTitle>
        </div>
        <Button asChild variant="ghost" size="sm">
          <Link to="/mon-planning">
            Tout voir <ChevronRight className="ml-1 h-3 w-3" />
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {!p ? (
          <p className="text-sm text-muted-foreground">
            {q.error instanceof Error ? q.error.message : "Lecture de votre planning…"}
          </p>
        ) : jours.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Rien n'est encore prévu, cette semaine ni la suivante.
          </p>
        ) : (
          jours.map((j) => (
            <section key={j.jour} aria-label={jourLong(j.jour)} className="space-y-1.5">
              <h3 className="text-sm font-semibold">{quand(j.jour, p.aujourdhui)}</h3>
              {j.absence && <p className="text-sm">{phraseAbsence(j.absence)}</p>}
              {plansDuJour(p, j.jour).map((e) => (
                <p key={e.affaire.id} className="text-sm">
                  Plans : {nomChantier(e.affaire)}
                </p>
              ))}
              {j.missions.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onMission(j.jour, m)}
                  aria-label={`${titreMission(m)}, ${nomChantier(m.affaire)} : voir l'équipe`}
                  className="flex min-h-11 w-full items-center gap-3 rounded-md border border-border bg-background px-3 py-2 text-left text-sm hover:bg-muted/50"
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="inline-flex items-center gap-2 font-semibold">
                        <span
                          aria-hidden
                          className={`h-2.5 w-2.5 flex-none ${m.atelier ? "rounded-[3px] bg-foreground" : `rounded-full ${couleurMission(m)}`}`}
                        />
                        {titreMission(m)}
                      </span>
                      <span className="font-medium tabular-nums">{horaireMission(m)}</span>
                    </span>
                    <span className="mt-1 block font-medium">{nomChantier(m.affaire)}</span>
                    {m.lieu && <span className="block text-muted-foreground">{m.lieu}</span>}
                  </span>
                  <ChevronRight className="h-4 w-4 flex-none text-muted-foreground" aria-hidden />
                </button>
              ))}
            </section>
          ))
        )}
      </CardContent>
    </Card>
  );
}
