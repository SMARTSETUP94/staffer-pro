/** Les appels du bureau : session obligatoire, jetons du connecteur refusés. La logique est dans bureau.server.ts. */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Contexte } from "./bureau.server";
import { CHAMPS_CLIENT } from "./regles";

const uuid = z.string().uuid();
const genre = z.enum(["commande", "accord", "livraison"]);
const donnees = z.record(z.string(), z.unknown());
const affaire = z.object({ affaireId: uuid });
const saisie = z.object({ affaireId: uuid, genre, donnees });
const demande = z.object({ id: uuid });

/** Le connecteur n'a pas accès aux liens dans ce lot. */
async function contexte(context: {
  supabase: unknown;
  userId: string;
  claims: unknown;
}): Promise<Contexte> {
  if ((context.claims as { client_id?: unknown } | null)?.client_id)
    throw new Error("Les liens se gèrent dans Staffing.");
  return { compte: context.userId, db: context.supabase };
}
const bureau = () => import("./bureau.server");

export const droitsLiens = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => affaire.parse(d))
  .handler(async ({ data, context }) => {
    const b = await bureau();
    const r = await b.droits(await contexte(context), data.affaireId);
    return r && !b.estRefus(r) ? r : null;
  });

export const formulaireLien = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => affaire.parse(d))
  .handler(async ({ data, context }) => {
    const b = await bureau();
    const r = await b.formulaireDemande(await contexte(context), data.affaireId);
    return r && !b.estRefus(r) ? r : null;
  });

export const listeLiens = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => affaire.parse(d))
  .handler(async ({ data, context }) =>
    // Les contenus viennent de la base, en JSON.
    JSON.stringify(await (await bureau()).liste(await contexte(context), data.affaireId)),
  );

export const apercuLien = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => saisie.parse(d))
  .handler(async ({ data, context }) =>
    JSON.stringify(await (await bureau()).apercu(await contexte(context), data)),
  );

export const creerLien = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    saisie
      .extend({
        langue: z.enum(["fr", "en"]),
        jours: z.union([z.literal(7), z.literal(21), z.literal(60)]),
        vu: donnees,
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => (await bureau()).creer(await contexte(context), data));

export const fermerLien = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => demande.parse(d))
  .handler(async ({ data, context }) =>
    JSON.stringify(await (await bureau()).fermer(await contexte(context), data.id)),
  );

export const verifierFichiersLien = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => demande.parse(d))
  .handler(async ({ data, context }) =>
    JSON.stringify(await (await bureau()).verifierFichiers(await contexte(context), data.id)),
  );

export const enregistrerCommandeLien = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        id: uuid,
        numero: z.string().max(80),
        mentions: z.string().max(500),
        ranger: z.array(uuid).max(5),
        client: z
          .array(
            z.object({
              champ: z.enum(CHAMPS_CLIENT.map((c) => c.cle) as [string, ...string[]]),
              avant: z.union([z.string(), z.array(z.string()), z.null()]),
            }),
          )
          .max(CHAMPS_CLIENT.length),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) =>
    (await bureau()).enregistrerCommande(
      await contexte(context),
      data as Parameters<Awaited<ReturnType<typeof bureau>>["enregistrerCommande"]>[1],
    ),
  );

export const traiterLien = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => demande.parse(d))
  .handler(async ({ data, context }) =>
    JSON.stringify(await (await bureau()).traiter(await contexte(context), data.id)),
  );

export const noterDateLien = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => demande.extend({ reponseId: uuid }).parse(d))
  .handler(async ({ data, context }) =>
    JSON.stringify(
      await (await bureau()).noterDatePromise(await contexte(context), data.id, data.reponseId),
    ),
  );
