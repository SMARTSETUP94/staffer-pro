/**
 * La permanence au bureau. Rien n'est appelé tant que le droit « permanence.bureau » n'existe pas (la proposition le
 * crée) ; la base décide ensuite de ce qui se voit (les mêmes personnes que « Reçu du chantier »).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCapability } from "@/hooks/use-capability";
import { supabase } from "@/integrations/supabase/client";
import type { Pourquoi, ReponseDepannage, ReponsePoint, PointRonde } from "./regles";

type Rpc = (n: string, a?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
async function appel<T>(n: string, a?: Record<string, unknown>): Promise<T> {
  const { data, error } = await (supabase.rpc as unknown as Rpc).call(supabase, n, a);
  if (error) throw new Error(error.message);
  return data as T;
}

export type DepannageBureau = {
  id: string;
  jour: string;
  prenom: string;
  quoi: string;
  pourquoi: Pourquoi;
  servi?: string;
  demande_par?: string;
  photos?: number;
  signe?: boolean;
  reponse?: ReponseDepannage;
  repondu_par?: string;
  /** Déjà ajouté à la note d'une demande de facture. */
  note?: boolean;
};
export type BureauPermanence = {
  peut_liste: boolean;
  points: PointRonde[];
  revision: number;
  rondes: { id: string; jour: string; prenom: string; finie: boolean; points: ReponsePoint[] }[];
  depannages: DepannageBureau[];
  relais: { id: string; jour: string; prenom: string; texte: string; photo: boolean; lu: boolean }[];
};
export type ARegarder = { id: string; affaire: { id: string; numero: string; nom: string }; jour: string; prenom: string; quoi: string; pourquoi: Pourquoi };
export type AutreListe = { affaire_id: string; numero: string; nom: string; points: string[] };

export function usePermanenceBureau(affaireId: string) {
  const enPlace = useCapability("permanence.bureau");
  const qc = useQueryClient();
  const cle = ["permanence", affaireId];
  const q = useQuery({ queryKey: cle, enabled: enPlace, queryFn: () => appel<BureauPermanence | null>("permanence_bureau", { _affaire: affaireId }), refetchInterval: 60_000 });
  const poser = (v: BureauPermanence | null): void => {
    qc.setQueryData(cle, v);
    void qc.invalidateQueries({ queryKey: ["permanence-a-regarder"] });
  };
  return {
    donnees: enPlace ? (q.data ?? null) : null,
    ecrireListe: async (points: { id?: string; texte: string }[], revision: number) =>
      poser(await appel<BureauPermanence>("permanence_liste_ecrire", { _affaire: affaireId, _points: points, _revision: revision })),
    autres: () => appel<AutreListe[]>("permanence_listes_autres", { _affaire: affaireId }),
    repondre: async (id: string, reponse: ReponseDepannage) =>
      poser(await appel<BureauPermanence>("permanence_repondre", { _depannage: id, _reponse: reponse })),
  };
}

export function useDepannagesARegarder() {
  const enPlace = useCapability("permanence.bureau");
  const qc = useQueryClient();
  const cle = ["permanence-a-regarder"];
  const q = useQuery({ queryKey: cle, enabled: enPlace, queryFn: () => appel<ARegarder[]>("permanence_a_regarder"), refetchInterval: 120_000 });
  return {
    lignes: enPlace ? (q.data ?? []) : [],
    repondre: async (x: ARegarder, reponse: ReponseDepannage) => {
      await appel("permanence_repondre", { _depannage: x.id, _reponse: reponse });
      await qc.invalidateQueries({ queryKey: cle });
      void qc.invalidateQueries({ queryKey: ["permanence", x.affaire.id] });
    },
  };
}

export const signatureDepannage = (id: string) => appel<string | null>("permanence_signature", { _depannage: id });

export async function photoBureau(genre: "depannage" | "relais", id: string, n = 1): Promise<Blob> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("Reconnectez-vous.");
  const r = await fetch(`/api/public/permanence/photo?genre=${genre}&id=${encodeURIComponent(id)}&n=${n}`, {
    headers: { Authorization: `Bearer ${data.session.access_token}` },
  });
  if (!r.ok) throw new Error("Photo introuvable");
  return r.blob();
}
