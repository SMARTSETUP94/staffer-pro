import { ToolError } from "@lovable.dev/mcp-js";
import { tvaDepuisSiren } from "@/lib/clients/pennylane";

/** Annuaire officiel des entreprises (API publique et gratuite, sans clé). Ne rend jamais les dirigeants. */
export const URL_ANNUAIRE = "https://recherche-entreprises.api.gouv.fr/search";
export const DELAI_ANNUAIRE_MS = 6000;
export const INDISPONIBLE = "L'annuaire officiel des entreprises ne répond pas (délai de 6 s) : réessayer dans un instant ou saisir les informations à la main.";

export type Entreprise = {
  nom: string | null; sigle: string | null; siren: string; siret_siege: string | null; adresse: string | null; code_postal: string | null; ville: string | null;
  naf: string | null; active: boolean; date_creation: string | null; tranche_effectif: string | null; tva_intracom: string | null;
};
const texte = (v: unknown) => typeof v === "string" && v.trim() ? v.trim() : null;

/** Champs explicites seulement. Entreprise individuelle ou diffusion restreinte : pas d'adresse précise (souvent un domicile). */
export function versEntreprise(r: Record<string, any>): Entreprise | null {
  const siren = texte(r["siren"]);
  if (!siren || !/^\d{9}$/.test(siren)) return null;
  const s = (r["siege"] ?? {}) as Record<string, unknown>;
  const personnelle = r["nature_juridique"] === "1000" || (r["statut_diffusion"] != null && r["statut_diffusion"] !== "O");
  return {
    nom: texte(r["nom_raison_sociale"]) ?? texte(r["nom_complet"]), sigle: texte(r["sigle"]), siren, siret_siege: texte(s["siret"]),
    adresse: personnelle ? null : texte(s["adresse"]), code_postal: texte(s["code_postal"]), ville: texte(s["libelle_commune"]),
    naf: texte(r["activite_principale"]), active: r["etat_administratif"] === "A", date_creation: texte(r["date_creation"]),
    tranche_effectif: texte(r["tranche_effectif_salarie"]), tva_intracom: tvaDepuisSiren(siren),
  };
}

export async function chercherEntreprises(q: string, codePostal: string | undefined, fetcher: typeof fetch = fetch): Promise<Entreprise[]> {
  const url = new URL(URL_ANNUAIRE);
  url.searchParams.set("q", q);
  url.searchParams.set("per_page", "10");
  url.searchParams.set("page", "1");
  if (codePostal) url.searchParams.set("code_postal", codePostal);
  let data: { results?: unknown };
  try {
    const r = await fetcher(url, { signal: AbortSignal.timeout(DELAI_ANNUAIRE_MS), headers: { accept: "application/json" } });
    if (!r.ok) throw new ToolError(r.status === 429 ? "Annuaire des entreprises très sollicité : réessayer dans quelques secondes." : INDISPONIBLE);
    data = await r.json() as { results?: unknown };
  } catch (e) {
    throw e instanceof ToolError ? e : new ToolError(INDISPONIBLE);
  }
  return (Array.isArray(data.results) ? data.results : []).map((r) => versEntreprise(r as Record<string, any>)).filter((e): e is Entreprise => !!e).slice(0, 10);
}
