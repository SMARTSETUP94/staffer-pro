/** Déposer un fichier du « Dossier de la société ». Les droits et les refus viennent de la base. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const depot = z.object({
  quoi: z.enum(["papier", "garantie", "photo"]),
  x: z.record(z.string(), z.string().max(3000).nullable()),
  fichier: z.object({ nom: z.string().min(1).max(200), base64: z.string().min(1).max(14_500_000) }).nullable(),
});

export const deposerSociete = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => depot.parse(i))
  .handler(async ({ data, context }): Promise<{ id: string; rejoue: boolean }> => {
    // Le connecteur n'écrit rien ici.
    if ((context.claims as { client_id?: unknown }).client_id) throw new Error("Accès refusé");
    const [{ deposer }, { accesSociete }] = await Promise.all([import("./depot.server"), import("./serveur.server")]);
    const r = await deposer(accesSociete(), context.userId, data);
    return { id: String(r["id"] ?? ""), rejoue: r["rejoue"] === true };
  });
