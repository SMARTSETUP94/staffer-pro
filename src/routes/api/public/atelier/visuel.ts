// Le fichier ou la vignette d'un visuel, pour une tablette appairée : la session et le chantier affiché sont revérifiés
// à chaque demande ; le chemin du stockage ne sort jamais.
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const refus = (status: number, texte: string) => new Response(texte, { status, headers: { "Cache-Control": "no-store" } });

export const Route = createFileRoute("/api/public/atelier/visuel")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        try {
          const params = new URL(request.url).searchParams;
          const input = z.object({ visuel: z.string().uuid(), vignette: z.enum(["1"]).optional() })
            .parse({ visuel: params.get("visuel"), vignette: params.get("vignette") ?? undefined });
          const { screenPosteContext } = await import("@/lib/fabrication/ecran-runtime.server");
          const { hash, gateway, client } = await screenPosteContext();
          const f = await gateway.visuelFichier(hash, 9, input.visuel);
          if (!f) return refus(404, "Visuel sans fichier");
          const commun = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" };
          if (input.vignette) {
            const b64 = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(f.vignette ?? "")?.[1];
            if (!b64) return refus(404, "Pas de vignette");
            const octets = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
            return new Response(octets, { headers: { ...commun, "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=600" } });
          }
          // Seuls les PDF et les images s'affichent ; tout autre format reste un téléchargement.
          const montrable = ["application/pdf", "image/jpeg", "image/png"].includes(f.mime_type);
          const lu = await client.storage.from("affaires-photos").download(f.storage_path);
          if (lu.error || !lu.data) throw new Error("Fichier absent");
          const blob = lu.data, taille = blob.size;
          const range = request.headers.get("range");
          let debut = 0, fin = taille - 1, status = 200;
          if (range) {
            const m = /^bytes=(\d*)-(\d*)$/.exec(range);
            if (!m) return new Response(null, { status: 416 });
            if (!m[1]) debut = Math.max(0, taille - Number(m[2]));
            else { debut = Number(m[1]); if (m[2]) fin = Math.min(fin, Number(m[2])); }
            if (!Number.isSafeInteger(debut) || !Number.isSafeInteger(fin) || debut < 0 || debut > fin || debut >= taille)
              return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${taille}` } });
            status = 206;
          }
          const headers = new Headers({
            ...commun, "Content-Type": montrable ? f.mime_type : "application/octet-stream", "Cache-Control": "no-store", "Accept-Ranges": "bytes",
            "Content-Length": String(fin - debut + 1), "Content-Disposition": `${montrable ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.filename)}`,
          });
          if (status === 206) headers.set("Content-Range", `bytes ${debut}-${fin}/${taille}`);
          return new Response(blob.slice(debut, fin + 1).stream(), { status, headers });
        } catch {
          return refus(401, "Accès écran refusé");
        }
      },
    },
  },
});
