// Analyse du classeur du personnel : lecture en mémoire, sans conservation du fichier, sous les droits de l'appelant.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { lireClasseur, type Fiche, type LigneBdd } from "./import-excel";

export type AnalysePersonnel = {
  fichier: { nom: string; sha256: string };
  bdd: LigneBdd[]; ignorees: number[]; fiches: Fiche[];
  /** Clés de nom présentes dans la feuille Historiques. */
  historiques: string[];
  /** Fiches ayant au moins une affectation, passée ou future. */
  staffes: string[];
};

const PAGE = 1000, PAGES_MAX = 300;

export async function analyserClasseur(db: SupabaseClient<Database>, fichier: File): Promise<AnalysePersonnel> {
  const admin = await db.rpc("is_admin");
  if (admin.error || admin.data !== true) throw new Error("Réservé aux administrateurs");
  const octets = new Uint8Array(await fichier.arrayBuffer());
  const { bdd, historiques, ignorees } = lireClasseur(octets);
  const empreinte = await crypto.subtle.digest("SHA-256", octets);
  const sha256 = [...new Uint8Array(empreinte)].map((b) => b.toString(16).padStart(2, "0")).join("");

  const lues = await db.from("employes")
    .select("id, nom, prenom, email, adresse, code_postal, ville, date_naissance, poste_principal, type_contrat, statut_contrat, agence_interim, actif, a_completer, fusionne_dans")
    .order("nom").limit(5000);
  if (lues.error) throw new Error("Fiches du personnel indisponibles");
  const remu = await db.rpc("employes_remuneration_lire");
  if (remu.error) throw new Error("Rémunérations indisponibles");
  const parId = new Map((remu.data ?? []).map((r) => [r.employe_id, r]));
  const fiches: Fiche[] = (lues.data ?? []).filter((e) => !e.fusionne_dans).map((e) => ({
    id: e.id, nom: e.nom, prenom: e.prenom, email: e.email, adresse: e.adresse, code_postal: e.code_postal, ville: e.ville,
    date_naissance: e.date_naissance, poste_principal: e.poste_principal, type_contrat: e.type_contrat, statut_contrat: e.statut_contrat,
    agence_interim: e.agence_interim, actif: e.actif, a_completer: e.a_completer,
    taux_horaire_brut: parId.get(e.id)?.taux_horaire_brut ?? null, taux_horaire_charge: parId.get(e.id)?.taux_horaire_charge ?? null,
    forfait: parId.get(e.id)?.forfait ?? false,
  }));

  // Affectations : parcours complet par pages ; en cas de doute, l'archivage est refusé plutôt que proposé à tort.
  const staffes = new Set<string>();
  let dernier: string | null = null;
  for (let page = 0; ; page++) {
    if (page >= PAGES_MAX) throw new Error("Trop d'affectations à parcourir : analyse interrompue");
    let q = db.from("assignations").select("id, employe_id").not("employe_id", "is", null).order("id").limit(PAGE);
    if (dernier) q = q.gt("id", dernier);
    const r = await q;
    if (r.error) throw new Error("Affectations indisponibles");
    for (const a of r.data ?? []) if (a.employe_id) staffes.add(a.employe_id);
    if ((r.data ?? []).length < PAGE) break;
    dernier = r.data![r.data!.length - 1]!.id;
  }
  return { fichier: { nom: fichier.name.slice(0, 200), sha256 }, bdd, ignorees, fiches, historiques: [...historiques], staffes: [...staffes] };
}
