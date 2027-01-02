/** Ce qui passe par le serveur : les écrans d'atelier, le bordereau d'un contrôle, le PDF d'un permis de feu. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Urgence } from "./regles";

const uuid = z.string().uuid();
const base64 = z.string().min(1).max(14_500_000);

/** null : la sécurité n'est pas en place. Une session d'écran refusée lève une erreur : la copie reste. */
export const lireEcranUrgence = createServerFn({ method: "POST" }).handler(async (): Promise<Urgence | null> =>
  (await import("./serveur.server")).urgenceEcran());

export const signalerDepuisEcran = createServerFn({ method: "POST" })
  .inputValidator((i) => z.object({ cle: uuid, le: z.string().datetime() }).strict().parse(i))
  .handler(async ({ data }): Promise<{ ok?: boolean; refus?: string } | null> => (await import("./serveur.server")).signalerEcran(data.cle, data.le));

export const deposerBordereau = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    controle: uuid, cle: uuid, fait_le: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), par_qui: z.string().max(120),
    fichier: z.object({ base64 }).nullable(),
  }).strict().parse(i))
  .handler(async ({ data, context }): Promise<{ deja: boolean }> => {
    // Le connecteur n'écrit rien ici.
    if ((context.claims as { client_id?: unknown }).client_id) throw new Error("Accès refusé");
    return (await import("./serveur.server")).deposerBordereauServeur(context.supabase as never, data);
  });

export const lireBordereau = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ fait: uuid }).strict().parse(i))
  .handler(async ({ data, context }): Promise<{ base64: string; mime: string; nom: string }> => {
    if ((context.claims as { client_id?: unknown }).client_id) throw new Error("Accès refusé");
    return (await import("./serveur.server")).lireBordereauServeur(context.userId, data.fait);
  });

/** Un compte (sa session) ou un téléphone accepté (son jeton) : la base revérifie le droit avant et après le dépôt. */
export const rangerPermisPdf = createServerFn({ method: "POST" })
  .inputValidator((i) => z.object({ permis: uuid, ronde: z.boolean(), base64: base64.max(7_000_000), jeton: z.string().regex(/^[0-9a-f]{64}$/).nullable() }).strict().parse(i))
  .handler(async ({ data }): Promise<{ id: string }> => (await import("./serveur.server")).rangerPermis(data));
