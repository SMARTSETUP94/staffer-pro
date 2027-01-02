/**
 * Au bureau : les documents montrés sur le chantier et « Reçu du chantier ». Interrupteur fermé ou SQL absent : une seule
 * question à la base par ouverture de l'application, qui répond non, et rien ne s'affiche.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Moment, Motif } from "./types";

type Rpc = (
  n: string,
  a?: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
const rpc: Rpc = (n, a) => (supabase.rpc as unknown as Rpc).call(supabase, n, a);
async function appel<T>(n: string, a?: Record<string, unknown>): Promise<T> {
  const { data, error } = await rpc(n, a);
  if (error) throw new Error(error.message);
  return data as T;
}

export function useBureauChantierOuvert() {
  return (
    useQuery({
      queryKey: ["chantier-bureau"],
      queryFn: async () => (await rpc("chantier_bureau_ouvert")).data === true,
      staleTime: Infinity,
      gcTime: Infinity,
      retry: false,
    }).data === true
  );
}

export type Visibles = {
  peut: boolean;
  visibles: Record<string, { par?: string; le: string; jpeg?: boolean }>;
};
export function useDocumentsChantier(affaireId: string, actif: boolean) {
  const ouvert = useBureauChantierOuvert();
  const qc = useQueryClient();
  const cle = ["chantier-documents", affaireId];
  const q = useQuery({
    queryKey: cle,
    enabled: actif && ouvert,
    queryFn: () => appel<Visibles | null>("chantier_documents_lire", { _affaire: affaireId }),
  });
  const poser = (v: Visibles | null): void => void qc.setQueryData(cle, v);
  return {
    etat: actif && ouvert ? (q.data ?? null) : null,
    relire: () => (actif && ouvert ? void qc.invalidateQueries({ queryKey: cle }) : undefined),
    allumer: async (document: string, sansPrix: boolean) =>
      poser(
        await appel<Visibles>("chantier_document_allumer", {
          _document: document,
          _sans_prix: sansPrix,
        }),
      ),
    eteindre: async (document: string) =>
      poser(await appel<Visibles>("chantier_document_eteindre", { _document: document })),
    allumerHeic: async (document: string, sansPrix: boolean, jpeg: Blob) => {
      const f = new FormData();
      f.set("document", document);
      f.set("sans_prix", sansPrix ? "oui" : "non");
      f.set("photo", jpeg, "document.jpg");
      poser(await serveur<Visibles>("visible", f));
    },
  };
}

/** Les adresses serveur des comptes : la session dans l'en-tête. */
async function entete(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error("Reconnectez-vous.");
  return { Authorization: `Bearer ${data.session.access_token}` };
}
async function serveur<T>(route: "visible" | "ranger", corps: FormData | string): Promise<T> {
  const r = await fetch(`/api/public/chantier/${route}`, {
    method: "POST",
    headers: await entete(),
    body: corps,
  });
  if (!r.ok) throw new Error("Introuvable : la fonction est peut-être fermée.");
  const x = (await r.json()) as T & { refus?: string };
  if (x.refus) throw new Error(x.refus);
  return x;
}

export type Recu = {
  id: string;
  genre: "photo" | "probleme";
  moment?: Moment;
  motif?: Motif;
  texte?: string;
  auteur: string;
  etape?: { type: string; du: string };
  photo?: boolean;
  pris_le: string;
  recu_le: string;
  reponse?: string;
  repondu_par?: string;
  repondu_le?: string;
  traite_par?: string;
  traite_le?: string;
  range?: boolean;
};

export function useRecuChantier(affaireId: string) {
  const ouvert = useBureauChantierOuvert();
  const qc = useQueryClient();
  const cle = ["chantier-recus", affaireId];
  const q = useQuery({
    queryKey: cle,
    enabled: ouvert,
    queryFn: () => appel<Recu[] | null>("chantier_recus", { _affaire: affaireId }),
    refetchInterval: 60_000,
  });
  const poser = (v: Recu[] | null): void => void qc.setQueryData(cle, v);
  return {
    recus: ouvert ? (q.data ?? null) : null,
    repondre: async (envoi: string, texte: string) =>
      poser(await appel<Recu[]>("chantier_envoi_repondre", { _envoi: envoi, _texte: texte })),
    traiter: async (envoi: string, traite: boolean) =>
      poser(await appel<Recu[]>("chantier_envoi_traiter", { _envoi: envoi, _traite: traite })),
    ranger: async (envoi: string) => {
      const r = await serveur<{ recus: Recu[] }>("ranger", JSON.stringify({ envoi }));
      poser(r.recus);
      void qc.invalidateQueries({ queryKey: ["affaire-documents"] });
    },
  };
}

export async function photoRecue(envoi: string): Promise<Blob> {
  const r = await fetch(`/api/public/chantier/fichier?envoi=${encodeURIComponent(envoi)}`, {
    headers: await entete(),
  });
  if (!r.ok) throw new Error("Photo introuvable");
  return r.blob();
}
