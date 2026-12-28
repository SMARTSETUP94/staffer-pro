/** Heures d'un chantier par métier, sans aucun nom (chef de projet, chargé d'affaires, bureau d'études, RH, administrateurs). */
import { useQuery } from "@tanstack/react-query";
import { useModuleHeures } from "@/hooks/use-module-heures";
import { supabase } from "@/integrations/supabase/client";
import { duree, pluriel } from "@/lib/heures-equipe";

type Totaux = {
  metiers: {
    metier_id: number;
    metier: string;
    validees: number;
    a_valider: number;
    personnes: number;
  }[];
};

export function TotauxAffaire({ affaireId }: { affaireId: string }) {
  const { ouvert } = useModuleHeures();
  const q = useQuery({
    queryKey: ["heures-equipe", "affaire", affaireId],
    enabled: ouvert,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("heures_affaire_totaux", { _affaire: affaireId });
      if (error) throw error;
      return data as unknown as Totaux;
    },
  });
  // Sans droit sur ce chantier, la base refuse : rien n'est affiché.
  if (!ouvert || !q.data) return null;
  return (
    <section
      aria-label="Heures par métier"
      className="space-y-2 rounded-xl border border-border bg-card p-4"
    >
      <h2 className="text-sm font-bold text-foreground">Heures par métier</h2>
      {!q.data.metiers.length ? (
        <p className="text-sm text-muted-foreground">Aucune heure saisie sur ce chantier.</p>
      ) : (
        <ul className="divide-y divide-border">
          {q.data.metiers.map((m) => (
            <li
              key={m.metier_id}
              className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 text-sm"
            >
              <span className="font-semibold">{m.metier}</span>
              <span className="text-muted-foreground">
                <strong className="text-foreground">{duree(m.validees)}</strong> validées ·{" "}
                {duree(m.a_valider)} à valider · {pluriel(m.personnes, "personne")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
