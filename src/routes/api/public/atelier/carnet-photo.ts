// La photo d'une fiche ou d'un échantillon, pour une tablette Peinture appairée : la session est revérifiée à chaque
// demande ; le chemin du stockage ne sort jamais.
import { createFileRoute } from "@tanstack/react-router";

const refus = (status: number, texte: string) => new Response(texte, { status, headers: { "Cache-Control": "no-store" } });

export const Route = createFileRoute("/api/public/atelier/carnet-photo")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const photo = new URL(request.url).searchParams.get("photo") ?? "";
          if (!/^[0-9a-f-]{36}$/i.test(photo)) return refus(404, "Introuvable");
          const { screenPosteContext } = await import("@/lib/fabrication/ecran-runtime.server");
          const { hash, client } = await screenPosteContext();
          const { carnetEcran } = await import("@/lib/carnet/ecran-gateway");
          const carnet = carnetEcran((nom, args) => (client.rpc as unknown as (n: string, a: unknown) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>).call(client, nom, args));
          const chemin = await carnet.photoChemin(hash, photo);
          if (!chemin) return refus(404, "Introuvable");
          const lu = await client.storage.from("affaires-photos").download(chemin);
          if (lu.error || !lu.data) return refus(404, "Introuvable");
          const { ENTETES_PHOTO } = await import("@/lib/carnet/photo.server");
          return new Response(lu.data, { headers: ENTETES_PHOTO });
        } catch {
          return refus(401, "Accès écran refusé");
        }
      },
    },
  },
});
