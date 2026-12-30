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

export function useTotauxAffaire(affaireId: string) {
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
  return {
    metiers: ouvert ? q.data?.metiers : undefined,
    /** La base refuse à ce compte les heures de ce chantier. */
    reserve: ouvert && (q.error as { code?: string } | null)?.code === "42501",
  };
}

export function TotauxAffaire({
  affaireId,
  dejaVus,
  titre = "Heures par métier",
}: {
  affaireId: string;
  /** Dans « Synthèse » : les métiers du tableau au-dessus. On ne montre que les autres, et rien s'il n'y en a pas. */
  dejaVus?: readonly (number | null)[];
  titre?: string;
}) {
  const { metiers: tous, reserve } = useTotauxAffaire(affaireId);
  if (dejaVus && reserve)
    return (
      <p className="text-xs text-muted-foreground">
        Réalisé et validé : lisibles par le chef de projet et le chargé d'affaires de ce chantier,
        le bureau d'études, la RH et la direction.
      </p>
    );
  const metiers = tous?.filter((m) => !dejaVus?.includes(m.metier_id));
  // Sans droit sur ce chantier, la base refuse : rien n'est affiché.
  if (!metiers || (dejaVus && !metiers.length)) return null;
  return (
    <section aria-label={titre} className="space-y-2 rounded-xl border border-border bg-card p-4">
      <h2 className="text-sm font-bold text-foreground">{titre}</h2>
      {!metiers.length ? (
        <p className="text-sm text-muted-foreground">Aucune heure saisie sur ce chantier.</p>
      ) : (
        <ul className="divide-y divide-border">
          {metiers.map((m) => (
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
