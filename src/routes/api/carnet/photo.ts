// Au bureau : la photo d'une fiche ou d'un échantillon, avec la session du compte (la base vérifie le droit).
import { createFileRoute } from "@tanstack/react-router";

const introuvable = () => new Response("Introuvable", { status: 404, headers: { "Cache-Control": "no-store" } });

export const Route = createFileRoute("/api/carnet/photo")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const photo = new URL(request.url).searchParams.get("photo") ?? "";
        const { admin, appelant, clientCompte, SEAU, UUID } = await import("@/lib/chantier/serveur.server");
        const qui = await appelant(request);
        if (!qui?.compte || !UUID.test(photo)) return introuvable();
        const { data, error } = await clientCompte(qui.session).rpc("carnet_photo_chemin", { _photo: photo });
        if (error || typeof data !== "string") return introuvable();
        const lu = await (await admin()).storage.from(SEAU).download(data);
        if (lu.error || !lu.data) return introuvable();
        const { ENTETES_PHOTO } = await import("@/lib/carnet/photo.server");
        return new Response(lu.data, { headers: ENTETES_PHOTO });
      },
    },
  },
});
