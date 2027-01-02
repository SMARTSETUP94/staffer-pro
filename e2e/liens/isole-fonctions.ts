// Les appels du bureau, vers le serveur d'essai : mêmes noms et mêmes formes que src/lib/liens/liens.functions.ts.
const appel =
  (nom: string) =>
  async ({ data }: { data: unknown }) => {
    const r = await fetch(`/__recette/bureau/${nom}`, {
      method: "POST",
      body: JSON.stringify(data),
    });
    if (!r.ok) throw new Error(await r.text());
    return (await r.json()) as any;
  };
export const droitsLiens = appel("droits");
export const formulaireLien = appel("formulaire");
export const listeLiens = appel("liste");
export const apercuLien = appel("apercu");
export const creerLien = appel("creer");
export const fermerLien = appel("fermer");
export const verifierFichiersLien = appel("verifier");
export const enregistrerCommandeLien = appel("enregistrer");
export const traiterLien = appel("traiter");
export const noterDateLien = appel("noter");
