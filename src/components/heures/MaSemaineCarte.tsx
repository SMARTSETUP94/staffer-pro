/** « Mes heures », sur la page d'accueil : le total envoyé cette semaine et les jours oubliés. Même lecture que la page « Mes heures ». */
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Clock, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { adaptateurCompte } from "@/components/heures/adaptateurs-heures";
import { useAuth } from "@/lib/auth-context";
import { duree, jourCourt, personnesPrenom, pluriel } from "@/lib/heures-equipe";

export function MaSemaineCarte() {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["heures-moi", "accueil", user?.id],
    enabled: !!user,
    retry: false,
    // Au retour de « Mes heures », le total doit être celui qui vient d'être envoyé.
    refetchOnMount: "always",
    queryFn: async () => {
      const moi = adaptateurCompte(user!.id);
      const [{ semaine }, contexte] = await Promise.all([moi.charger(), moi.contexte()]);
      return { total: semaine.total, manques: [...(contexte?.manques ?? [])].sort() };
    },
  });
  const manques = q.data?.manques ?? [];
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
        <div className="flex items-center gap-2">
          <Clock className="h-5 w-5 text-primary" />
          <CardTitle className="text-base">Mes heures</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {q.data ? (
          <p className="text-sm text-muted-foreground">
            <strong className="text-2xl font-bold tabular-nums text-foreground">
              {duree(q.data.total)}
            </strong>{" "}
            envoyées cette semaine
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">
            {q.error instanceof Error ? q.error.message : "Lecture de vos heures…"}
          </p>
        )}
        {manques.length > 0 && (
          <p className="text-sm font-medium text-amber-800">
            {manques.length > 3
              ? `Il manque ${pluriel(manques.length, "jour")}, le premier : ${jourCourt(manques[0]!)}.`
              : `Il manque ${personnesPrenom(manques.map(jourCourt))}.`}
          </p>
        )}
        <Button asChild className="h-11 w-full">
          <Link to="/mes-heures">Noter mes heures</Link>
        </Button>
        <Button asChild variant="ghost" size="sm" className="w-full">
          <Link to="/mes-notes-de-frais">
            <Wallet className="mr-1 h-3 w-3" /> Mes notes de frais
          </Link>
        </Button>
      </CardContent>
    </Card>
  );
}
