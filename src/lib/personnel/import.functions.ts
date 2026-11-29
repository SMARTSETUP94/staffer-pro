import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { analyserClasseur } from "./import.server";

const TAILLE_MAX = 15 * 1024 * 1024;

/** Lit le classeur téléversé et renvoie de quoi construire l'aperçu. Admin uniquement ; rien n'est écrit ni conservé. */
export const analyserClasseurPersonnel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => {
    if (!(input instanceof FormData)) throw new Error("Fichier attendu");
    const fichier = input.get("fichier");
    if (!(fichier instanceof File) || fichier.size === 0) throw new Error("Fichier manquant ou vide");
    if (fichier.size > TAILLE_MAX) throw new Error("Fichier trop volumineux (15 Mo au plus)");
    if (!/\.(xlsm|xlsx)$/i.test(fichier.name)) throw new Error("Format attendu : .xlsm ou .xlsx");
    return { fichier };
  })
  .handler(async ({ data, context }) => analyserClasseur(context.supabase, data.fichier));
