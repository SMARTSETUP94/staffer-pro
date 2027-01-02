/** Le carnet au bureau : la sonde (une fois par session) et la source des écrans, sous le compte connecté. */
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { carnetPret, chercherCarnet, couleursCarnet, enregistrerFiche, envoyerPhotoBureau } from "@/lib/carnet/carnet.functions";
import { formulairePhoto } from "@/lib/carnet/attente";
import type { SourceCarnet } from "./source";

export function useCarnetPret(actif: boolean) {
  const { user } = useAuth();
  const pret = useServerFn(carnetPret);
  const q = useQuery({ queryKey: ["carnet-pret", user?.id], enabled: actif && Boolean(user), staleTime: Infinity, retry: false, queryFn: () => pret() });
  return actif && q.data === true;
}

export async function photoAuthentifiee(id: string) {
  const { data } = await supabase.auth.getSession();
  const r = await fetch(`/api/carnet/photo?photo=${id}`, { headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` } });
  if (!r.ok) throw new Error("Photo indisponible");
  return URL.createObjectURL(await r.blob());
}

export function useSourceBureau({ ecrire, affaireId = null }: { ecrire: boolean; affaireId?: string | null }): SourceCarnet {
  const chercher = useServerFn(chercherCarnet), couleurs = useServerFn(couleursCarnet), enregistrer = useServerFn(enregistrerFiche), photo = useServerFn(envoyerPhotoBureau);
  const { user } = useAuth();
  const cle = useMemo(() => ["carnet-bureau", user?.id] as const, [user?.id]);
  async function envoyer(teinte: string, blob: Blob) {
    const r = await photo({ data: formulairePhoto({ id: crypto.randomUUID(), teinte, echantillon: null, prenom: "" }, blob) }) as { refus?: string };
    return r.refus ? { refus: r.refus } : { ok: true as const };
  }
  return {
    cle,
    grand: false,
    chercher: async (q, debut) => {
      const r = await chercher({ data: { q, debut } });
      if (!r) throw new Error("Carnet indisponible");
      return r;
    },
    couleurs: () => couleurs(),
    photo: photoAuthentifiee,
    ...(ecrire ? {
      enregistrer: async (a: Parameters<NonNullable<SourceCarnet["enregistrer"]>>[0]) => {
        try {
          const r = await enregistrer({ data: { operation: crypto.randomUUID(), teinte: a.teinte, version: a.version, fiche: a.fiche, affaireId: a.teinte ? null : affaireId, cle: a.teinte ? null : a.cle } });
          if (r.conflit || !a.photo) return r;
          const p = await envoyer(r.ligne.id, a.photo);
          return { ...r, photo: "ok" in p ? "partie" as const : "refusee" as const, ...("refus" in p ? { refusPhoto: p.refus } : {}) };
        } catch (e) { return { refus: e instanceof Error ? e.message : "Fiche non enregistrée." }; }
      },
      ajouterPhoto: async (f: { id: string }, blob: Blob) => envoyer(f.id, blob),
    } : {}),
  };
}
