/**
 * v0.52 — Server functions pour la vue employé de /aujourdhui.
 *
 * Deux server fns dédiées au rendu user-friendly de la page d'accueil
 * pour les rôles « terrain » (poseur, peintre, métallier, menuisier, etc.) :
 *   (le planning vient de la base, planning_moi : la même lecture que /mon-planning)
 *   - getMonEquipeChantier  : qui d'autre est sur ce chantier ce jour-là, lu dans planning_moi lui aussi
 *   - getMesObjetsAtelier   : mes objets de fabrication en cours (vide pour poseurs)
 *
 * Toutes les RPC s'appuient sur le profile_id de l'utilisateur connecté
 * via le middleware Supabase. RLS sécurise tout en amont.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { getAffaireTypologie } from "@/lib/affaire-typologie";
import { equipeDuChantier, type MonPlanning } from "@/lib/mon-planning";

// ---------------------------------------------------------------------------
// getMonEquipeChantier
// ---------------------------------------------------------------------------

export interface EquipeChantierJourMembre {
  nom: string;
  /** « Chargement, Montage · chef d'équipe ». */
  detail: string;
  metier_libelle: string | null;
  metier_couleur: string | null;
  telephone: string | null;
  est_moi: boolean;
}

export const getMonEquipeChantier = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    z.object({
      affaireId: z.string().uuid(),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    }),
  )
  .handler(
    async ({
      data,
      context,
    }): Promise<{
      affaire: { numero: string; nom: string; client: string | null; lieu: string | null } | null;
      membres: EquipeChantierJourMembre[];
    }> => {
      const { supabase, userId } = context;

      // Qui est là, et où : la même lecture que « Mon planning ». La base ne rend que les journées du compte,
      // donc jamais l'équipe d'un chantier où il n'est pas prévu ce jour-là (audit B3, RGPD).
      const { data: lu, error: refus } = await supabase.rpc("planning_moi");
      if (refus) throw new Error(refus.message);
      const planning = lu as unknown as (Partial<MonPlanning> & { acces?: string }) | null;
      if (planning?.acces !== "ouvert" || !Array.isArray(planning.jours))
        return { affaire: null, membres: [] };
      const equipe = equipeDuChantier(planning as MonPlanning, data.affaireId, data.date);
      if (!equipe.length) return { affaire: null, membres: [] };
      const missions =
        planning.jours
          .find((j) => j.jour === data.date)
          ?.missions.filter((m) => m.affaire.id === data.affaireId) ?? [];
      // Un jour d'atelier, on va à l'atelier, pas sur le chantier.
      const lieux = new Set(
        missions.flatMap((m) =>
          m.atelier ? [planning.atelier || "À l'atelier"] : m.lieu ? [m.lieu] : [],
        ),
      );

      const [{ data: aff }, { data: rows, error }] = await Promise.all([
        supabase
          .from("affaires")
          .select("numero, nom, client, lieu")
          .eq("id", data.affaireId)
          .maybeSingle(),
        supabase
          .from("assignations")
          .select(
            "employe_id, etape_logistique_id, metier_id, pole_planning, statut_confirmation, historique_terrain, employes!inner(profile_id, nom, prenom, telephone, mobile), metiers(libelle, couleur)",
          )
          .eq("affaire_id", data.affaireId)
          .eq("date", data.date),
      ]);
      if (error) throw new Error(error.message);

      // Le métier et le numéro viennent de la fiche, jamais la sienne propre pour un homonyme.
      const lignes = (rows ?? []).flatMap((r) => {
        const e = r.employes as unknown as {
          profile_id: string | null;
          nom: string;
          prenom: string;
          telephone: string | null;
          mobile: string | null;
        };
        return e.profile_id === userId ? [] : [{ ...r, e, nom: `${e.prenom} ${e.nom}` }];
      });
      // Quelqu'un venu des dispos n'a pas de fiche, et sa ligne peut être illisible pour ce compte : le nom seul ne
      // prouve rien. Il faut, sur chaque travail où le planning le nomme (une fois), la ligne de cette fiche-là.
      // Au moindre doute, aucun numéro plutôt que le mauvais.
      const ficheSure = (nom: string) => {
        const siennes = lignes.filter((l) => l.nom === nom);
        const [ligne] = siennes;
        if (!ligne || siennes.some((l) => l.employe_id !== ligne.employe_id)) return null;
        const prouve = missions.every((m) => {
          const fois = m.avec.filter((c) => c.nom === nom).length;
          return (
            !fois ||
            (fois === 1 &&
              siennes.some(
                (l) =>
                  (l.etape_logistique_id ?? `${data.affaireId}:${l.metier_id ?? ""}`) === m.id &&
                  (l.pole_planning ?? null) === (m.atelier ? "atelier" : null) &&
                  !["refusee", "annulee"].includes(l.statut_confirmation ?? "") &&
                  !l.historique_terrain,
              ))
          );
        });
        return prouve ? ligne : null;
      };

      return {
        affaire: aff
          ? {
              numero: aff.numero,
              nom: aff.nom,
              client: aff.client,
              lieu: [...lieux].join(" · ") || aff.lieu,
            }
          : null,
        membres: equipe.map((c) => {
          const fiche = c.moi ? null : ficheSure(c.nom);
          const metier = fiche?.metiers as unknown as { libelle: string; couleur: string } | null;
          return {
            nom: c.nom,
            detail: [
              c.etapes.join(", "),
              c.chef ? "chef d'équipe" : null,
              c.referent ? "référent du jour" : null,
            ]
              .filter(Boolean)
              .join(" · "),
            metier_libelle: metier?.libelle ?? null,
            metier_couleur: metier?.couleur ?? null,
            telephone: fiche?.e.mobile ?? fiche?.e.telephone ?? null,
            est_moi: !!c.moi,
          };
        }),
      };
    },
  );

// ---------------------------------------------------------------------------
// getMesObjetsAtelier
// ---------------------------------------------------------------------------

export interface ObjetAtelierItem {
  objet_id: string;
  reference: string;
  nom: string;
  affaire_id: string;
  affaire_numero: string;
  affaire_nom: string;
  statut_chef: string | null;
}

export const getMesObjetsAtelier = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<{ items: ObjetAtelierItem[] }> => {
    const { supabase, userId } = context;

    const { data: emp } = await supabase
      .from("employes")
      .select("id")
      .eq("profile_id", userId)
      .maybeSingle();
    if (!emp) return { items: [] };

    const { data: foe, error: foeErr } = await supabase
      .from("fabrication_objet_equipe")
      .select("objet_id")
      .eq("employe_id", emp.id)
      .is("removed_at", null);
    if (foeErr) throw new Error(foeErr.message);

    const ids = Array.from(new Set((foe ?? []).map((r) => r.objet_id as string)));
    if (ids.length === 0) return { items: [] };

    const { data: objets, error } = await supabase
      .from("fabrication_objets")
      .select("id, reference, nom, statut_chef, affaire_id, affaires(numero, nom)")
      .in("id", ids)
      .eq("archive", false)
      .order("updated_at", { ascending: false })
      .limit(20);
    if (error) throw new Error(error.message);

    // E — le bloc « Mon atelier » ne concerne que la fabrication (5XXX/6XXX)
    // et les prototypes (9XXX). Les autres typologies n'ont pas d'objets suivis
    // en atelier.
    const TYPOLOGIES_ATELIER = new Set(["fabrication", "prototype"]);

    const items: ObjetAtelierItem[] = (objets ?? [])
      .filter((o) => {
        const aff = o.affaires as unknown as { numero: string } | null;
        const typo = getAffaireTypologie(aff?.numero ?? null);
        return typo !== null && TYPOLOGIES_ATELIER.has(typo);
      })
      .map((o) => {
        const aff = o.affaires as unknown as { numero: string; nom: string } | null;
        return {
          objet_id: o.id as string,
          reference: (o.reference as string) ?? "",
          nom: (o.nom as string) ?? "",
          statut_chef: (o.statut_chef as string | null) ?? null,
          affaire_id: o.affaire_id as string,
          affaire_numero: aff?.numero ?? "",
          affaire_nom: aff?.nom ?? "",
        };
      });

    return { items };
  });
