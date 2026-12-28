import { createServerFn } from "@tanstack/react-start";
import { setResponseHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Prepare } from "@/lib/mon-atelier-ia";
import type { Journee, Machine, PiecesLues, Retour } from "@/lib/mon-atelier";

/** L'IA lit le récit du chef et prépare des gestes. Aucune écriture ici : chaque geste est joué à blanc par la base, puis la personne confirme à l'écran. */
export const raconterTour = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ texte: z.string().trim().min(5).max(3000), jour: z.string().regex(/^20\d\d-\d\d-\d\d$/) }).parse(input))
  .handler(async ({ data, context }): Promise<{ prepare: string | null; erreur: string | null }> => {
    setResponseHeader("Cache-Control", "no-store");
    const rpc = (context.supabase as unknown as { rpc: (n: string, a?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string } | null }> }).rpc.bind(context.supabase);
    const [jr, mr] = await Promise.all([rpc("atelier_jour", { _jour: data.jour }), rpc("atelier_machines_lire")]);
    if (jr.error || mr.error) return { prepare: null, erreur: (jr.error ?? mr.error)!.message };
    const key = process.env.LOVABLE_API_KEY; if (!key) return { prepare: null, erreur: "Configuration IA manquante." };
    const { chantiersCites, contexteTour, gestesDuTour, SYSTEME_TOUR, tourSchema } = await import("@/lib/mon-atelier-ia"), { appelerIAZod, messageErreurIA } = await import("@/lib/ai/fournisseur.server");
    const j = jr.data as Journee, machines = (mr.data as { machines: Machine[] }).machines, pieces = (await Promise.all(chantiersCites(data.texte, j).map((id) => rpc("atelier_pieces", { _affaire: id })))).filter((p) => !p.error).map((p) => p.data as PiecesLues);
    const { contenu, reperes } = contexteTour(data.texte, j, machines, pieces);
    try {
      const r = await appelerIAZod(key, { usage: "tour_atelier", userId: context.userId, zod: tourSchema, nomSchema: "tour_atelier", systeme: SYSTEME_TOUR, contenu });
      const { gestes, doutes } = gestesDuTour(r.data, reperes, j), lignes: Prepare["lignes"] = [];
      // Un par un : un geste refusé s'affiche avec sa raison, sans bloquer les autres.
      for (const g of gestes) { const e = await rpc("atelier_enregistrer", { _actions: [g], _essai: true }), v = e.data as Retour | null; lignes.push(e.error || !v ? { phrase: `Pas possible : ${e.error?.message ?? "réponse vide"}`, alertes: [], geste: null } : v.phrases.length ? { phrase: v.phrases.join(". "), alertes: v.alertes, geste: g } : { phrase: v.alertes.join(". ") || "Rien à changer", alertes: [], geste: null }); }
      return { prepare: JSON.stringify({ lignes, doutes } satisfies Prepare), erreur: null };
    } catch (e) { return { prepare: null, erreur: messageErreurIA(e) }; }
  });
