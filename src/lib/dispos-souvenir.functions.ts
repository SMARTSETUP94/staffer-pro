import { createServerFn } from "@tanstack/react-start";

/**
 * Le téléphone garde la personne en mémoire même s'il n'a pas ouvert la page depuis une semaine.
 * N'ouvre aucun droit, ne lit pas la base : le jeton est celui que la page possède déjà.
 */
export const retenirTelephone = createServerFn({ method: "POST" })
  .inputValidator((x: { jeton: string }) => {
    if (typeof x?.jeton !== "string" || !/^[0-9a-f]{64}$/.test(x.jeton))
      throw new Error("Jeton illisible");
    return { jeton: x.jeton };
  })
  .handler(async ({ data }) => {
    const { poserSouvenir } = await import("./dispos-souvenir.server");
    poserSouvenir(data.jeton);
    return { retenu: true };
  });
