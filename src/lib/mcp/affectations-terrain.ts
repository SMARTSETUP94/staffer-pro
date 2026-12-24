import { ToolError } from "@lovable.dev/mcp-js";
import { z } from "zod";
import { compactResult, type McpAppContext } from "./policy";
import { dateSchema, pageSchema } from "./schemas";
import { argumentsHash } from "./write-policy";
import { confirmationSchema } from "./write-schemas";
import { causeJournal } from "./fichiers";
import { snapshotAffaire } from "./ecritures-complementaires";

/**
 * Planning terrain pour le connecteur Claude : qui est disponible (lecture), puis affecter ou retirer une personne
 * sur une étape logistique, par aperçu puis confirmation. Salariés uniquement (pas de renforts extérieurs).
 * Jamais de salaire, taux, contrat, statut, coordonnées ni motif d'absence.
 */
const uuid = z.string().uuid();
export const NOM_AFFECTER = "affecter_personne_etape", NOM_RETIRER = "retirer_personne_etape";
export type OutilTerrain = typeof NOM_AFFECTER | typeof NOM_RETIRER;
export const CAP_TERRAIN = "logistique.etape.edit";
export const MAX_JOURS = 31;
const joursSchema = z.array(dateSchema).min(1).max(MAX_JOURS).refine(j => new Set(j).size === j.length, "Jour en double").optional();
export const affecterPersonneSchema = {
  etape_id: uuid.describe("Étape logistique (id donné par planning_logistique)."),
  employe_id: uuid.describe("Salarié actif (id donné par personnes_disponibles)."),
  jours: joursSchema.describe("Dates AAAA-MM-JJ comprises dans l'étape, 31 au plus. Omettre : tous les jours de l'étape à partir d'aujourd'hui."),
  role: z.enum(["equipier", "chef_equipe"]).default("equipier"),
  ...confirmationSchema,
};
export const retirerPersonneSchema = {
  etape_id: uuid.describe("Étape logistique (id donné par planning_logistique)."),
  employe_id: uuid.describe("Salarié à retirer de cette étape."),
  jours: joursSchema.describe("Dates AAAA-MM-JJ comprises dans l'étape, 31 au plus. Omettre : tous les jours de l'étape à partir d'aujourd'hui."),
  ...confirmationSchema,
};
export const personnesDisponiblesSchema = {
  du: dateSchema, au: dateSchema.describe("31 jours au plus avec « du »."),
  recherche: z.string().trim().min(1).max(80).optional().describe("Filtre sur le nom ou le prénom."),
  ...pageSchema,
};

/** Visible seulement pour un compte admin ou logistique ayant l'écriture MCP et la logistique en périmètre global ; la base refait tous ces contrôles. */
export function terrainWriteEnabled(c: McpAppContext) {
  return c.canWrite === true && c.caps.has("api.mcp.write") && c.caps.has(CAP_TERRAIN) && c.writeScopes?.has(CAP_TERRAIN) === true
    && (c.roles?.has("admin") === true || c.roles?.has("logistique") === true);
}
export const aujourdhuiParis = (maintenant = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(maintenant);
export const fr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
/** Jours calendaires de « du » à « au » inclus (dates ISO). */
export function joursEntre(du: string, au: string) {
  const out: string[] = [];
  for (let t = Date.parse(du); t <= Date.parse(au) && out.length <= 400; t += 86400000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}
type EtapeDates = { date_debut: string; date_fin: string | null };
/**
 * Jours visés par une écriture : ceux demandés, sinon tous les jours de l'étape à partir d'aujourd'hui.
 * Un jour demandé hors de l'étape ou déjà passé est refusé ; sans liste, les jours passés sont écartés et signalés.
 */
export function resoudreJours(etape: EtapeDates, demandes: readonly string[] | undefined, aujourdhui: string) {
  const fin = etape.date_fin ?? etape.date_debut;
  if (demandes?.length) {
    const jours = [...new Set(demandes)].sort();
    const hors = jours.filter(j => j < etape.date_debut || j > fin);
    if (hors.length) throw new ToolError(`Jour hors de l'étape (${fr(etape.date_debut)} au ${fr(fin)}) : ${hors.map(fr).join(", ")}`);
    const passes = jours.filter(j => j < aujourdhui);
    if (passes.length) throw new ToolError(`Jour déjà passé : ${passes.map(fr).join(", ")}. Aucune écriture dans le passé.`);
    if (jours.length > MAX_JOURS) throw new ToolError(`${MAX_JOURS} jours au plus par appel`);
    return { jours, passes: [] as string[] };
  }
  const tous = joursEntre(etape.date_debut, fin);
  const jours = tous.filter(j => j >= aujourdhui);
  if (!jours.length) throw new ToolError("Étape entièrement passée : aucune écriture dans le passé.");
  if (jours.length > MAX_JOURS) throw new ToolError(`L'étape compte ${jours.length} jours à venir : préciser « jours » (${MAX_JOURS} au plus par appel).`);
  return { jours, passes: tous.filter(j => j < aujourdhui) };
}

type Ailleurs = { date: string; numero: string | null };
type Absence = { date_debut: string; date_fin: string };
/** Avertissements de l'aperçu : jamais de motif d'absence, seulement le fait et le numéro d'affaire. */
export function avertissementsJours(jours: readonly string[], passes: readonly string[], ailleurs: readonly Ailleurs[], absences: readonly Absence[]) {
  const out: string[] = [];
  for (const j of jours) {
    const numeros = [...new Set(ailleurs.filter(a => a.date === j).map(a => a.numero ?? "sans numéro"))];
    if (numeros.length) out.push(`${fr(j)} : déjà affecté(e) ailleurs (affaire ${numeros.join(", ")}).`);
    if (absences.some(a => a.date_debut <= j && a.date_fin >= j)) out.push(`${fr(j)} : indisponibilité validée.`);
  }
  if (passes.length) out.push(`Jours déjà passés, non concernés : ${passes.map(fr).join(", ")}.`);
  return out;
}

type LigneEtape = { id: string; date: string; terrain: boolean; historique_terrain: boolean; source_terrain: string | null; statut_confirmation: string;
  confirmee_le: string | null; refusee_le: string | null; est_chef_jour: boolean };
/** Raison qui interdit le retrait d'une ligne par le connecteur (même règle que la base), sinon null. */
export function blocageRetrait(l: LigneEtape, joursAvecHeures: ReadonlySet<string>) {
  if (!l.terrain || l.historique_terrain) return "ligne hors planning terrain";
  if (l.source_terrain !== "manuelle") return "affectation importée, non saisie à la main";
  if (["confirmee", "refusee"].includes(l.statut_confirmation) || l.confirmee_le || l.refusee_le) return "la personne a déjà répondu";
  if (joursAvecHeures.has(l.date)) return "des heures sont saisies";
  return null;
}

type JourPersonne = { date: string; etat: "libre" | "affecte" | "indisponible"; affaires?: string[]; demi_journee?: string };
/** État d'une personne pour chaque jour : indisponible (sans motif) l'emporte, puis affecté (numéros d'affaire), sinon libre. */
export function etatDesJours(jours: readonly string[], affectations: readonly Ailleurs[], absences: readonly (Absence & { demi_journee?: string | null })[]): JourPersonne[] {
  return jours.map(date => {
    const affaires = [...new Set(affectations.filter(a => a.date === date).map(a => a.numero ?? "sans numéro"))].sort();
    const abs = absences.filter(a => a.date_debut <= date && a.date_fin >= date);
    if (abs.length) {
      const demi = abs.every(a => a.demi_journee === "AM" || a.demi_journee === "PM") ? [...new Set(abs.map(a => a.demi_journee))] : [];
      return { date, etat: "indisponible" as const, ...(demi.length === 1 ? { demi_journee: String(demi[0]) } : {}), ...(affaires.length ? { affaires } : {}) };
    }
    return affaires.length ? { date, etat: "affecte" as const, affaires } : { date, etat: "libre" as const };
  });
}

/** Lit toutes les lignes d'une requête bornée par pages de 1 000 (plafond de l'API), 20 000 lignes au plus. */
async function toutLire(requete: (debut: number, fin: number) => PromiseLike<{ data: any; error: any }>) {
  const out: Record<string, any>[] = [];
  for (let debut = 0; debut < 20000; debut += 1000) {
    const { data, error } = await requete(debut, debut + 999);
    if (error) throw new ToolError("Lecture du planning indisponible ; vérifiez vos droits.");
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) return out;
  }
  throw new ToolError("Période trop chargée : réduire la période ou la recherche.");
}

export async function lirePersonnesDisponibles(ctx: McpAppContext, args: Record<string, any>): Promise<{ rows: unknown[]; [key: string]: unknown }> {
  const db = ctx.db as any, du = String(args.du), au = String(args.au);
  const ecart = (Date.parse(au) - Date.parse(du)) / 86400000;
  if (ecart < 0 || ecart > MAX_JOURS - 1) throw new ToolError(`Période invalide : ${MAX_JOURS} jours au plus.`);
  const scope = await db.rpc("user_cap_scope", { _cap: "planning.view" });
  if (scope.error || scope.data !== "all") throw new ToolError("Cet outil nécessite un accès global au planning.");
  const debut = Number(args.cursor ?? 0), limite = Number(args.limit ?? 25);
  // Champs explicites : ni rémunération, ni contrat, ni statut, ni coordonnées.
  let q = db.from("employes").select("id,prenom,nom,metier_principal_id").eq("actif", true).is("fusionne_dans", null);
  if (args.recherche) { const r = String(args.recherche).replace(/[,%()*\\]/g, " ").trim(); if (r) q = q.or(`nom.ilike.%${r}%,prenom.ilike.%${r}%`); }
  const pers = await q.order("nom").order("prenom").order("id").range(debut, debut + limite);
  if (pers.error) throw new ToolError("Lecture des personnes indisponible ; vérifiez vos droits.");
  const page = ((pers.data ?? []) as { id: string; prenom: string | null; nom: string | null; metier_principal_id: number | null }[]);
  const personnes = page.slice(0, limite), ids = personnes.map(p => p.id);
  const jours = joursEntre(du, au);
  if (!ids.length) return { rows: [], next_cursor: null, du, au };
  const [metiers, affectations, absences] = await Promise.all([
    db.from("metiers").select("id,libelle"),
    toutLire((a, b) => db.from("assignations").select("id,employe_id,date,affaires(numero)").in("employe_id", ids).gte("date", du).lte("date", au).order("date").order("id").range(a, b)),
    toutLire((a, b) => db.from("absences").select("id,employe_id,date_debut,date_fin,demi_journee").in("employe_id", ids).eq("valide", true).lte("date_debut", au).gte("date_fin", du).order("id").range(a, b)),
  ]);
  if (metiers.error) throw new ToolError("Lecture des métiers indisponible.");
  const libelle = new Map<number, string>(((metiers.data ?? []) as { id: number; libelle: string }[]).map(m => [m.id, m.libelle]));
  const rows = personnes.map(p => ({
    id: p.id, prenom: p.prenom, nom: p.nom, metier_principal: p.metier_principal_id != null ? libelle.get(p.metier_principal_id) ?? null : null,
    jours: etatDesJours(jours, affectations.filter(a => a.employe_id === p.id).map(a => ({ date: String(a.date), numero: a.affaires?.numero ?? null })),
      absences.filter(a => a.employe_id === p.id).map(a => ({ date_debut: String(a.date_debut), date_fin: String(a.date_fin), demi_journee: a.demi_journee ?? null }))),
  }));
  return { rows, next_cursor: page.length > limite ? String(debut + limite) : null, du, au,
    legende: "libre = aucune affectation ni indisponibilité ; affecte = numéros d'affaire du jour ; indisponible = absence validée, sans motif." };
}

const CHANGE = "La situation a changé depuis l'aperçu : demander un nouvel aperçu et le montrer à l'utilisateur avant de confirmer.";
const CONSIGNE = "Montrer cet aperçu à l'utilisateur et attendre son accord explicite, puis renvoyer exactement les mêmes arguments avec confirmation_id sous 10 minutes. Jamais en autonomie.";

/** Affecter ou retirer une personne sur une étape : aperçu sans écriture, puis confirmation exécutée et rejouée sous verrou par la base. */
export async function runAffectationTerrain(context: McpAppContext, outil: OutilTerrain, args: Record<string, any>, maintenant: () => Date = () => new Date()) {
  let etape = "droits"; const db = context.db as any; const affecter = outil === NOM_AFFECTER;
  try {
    if (!terrainWriteEnabled(context)) throw new ToolError("Refusé : écriture MCP, logistique en périmètre global et rôle admin ou logistique requis");
    const fresh = await db.rpc("mcp_assert_write", { _tool: outil });
    if (fresh.error) throw new ToolError("Écriture MCP refusée : droits, rôle ou connexion modifiés");
    const etapeId = String(args.etape_id), employeId = String(args.employe_id), role = String(args.role ?? "equipier");
    const demandes = Array.isArray(args.jours) ? [...new Set(args.jours as string[])].sort() : undefined;
    const hash = await argumentsHash({ ...args, ...(demandes ? { jours: demandes } : {}) });
    let conf: { arguments_hash: string; executed_at: string | null; result: Record<string, unknown> | null } | null = null;
    if (typeof args.confirmation_id === "string") {
      // Confirmation déjà exécutée avec les mêmes arguments : même réponse, sans nouvelle écriture.
      etape = "lecture de la confirmation";
      const c = await db.from("mcp_write_confirmations").select("arguments_hash,executed_at,result").eq("id", args.confirmation_id).maybeSingle();
      conf = c.data ?? null;
      if (conf?.executed_at && conf.arguments_hash === hash) return compactResult({ ...(conf.result ?? {}), statut: "executed", idempotent: true });
    }
    etape = "lecture de l'étape";
    const e = await db.from("affaire_etapes_logistiques").select("id,affaire_id,type,date_debut,date_fin,heure_debut,heure_fin,statut,updated_at").eq("id", etapeId).maybeSingle();
    if (e.error || !e.data) throw new ToolError("Étape introuvable ou inaccessible");
    const et = e.data as { id: string; affaire_id: string; type: string; date_debut: string; date_fin: string | null; heure_debut: string | null; heure_fin: string | null; statut: string; updated_at: string };
    if (affecter && et.statut === "annule") throw new ToolError("Étape annulée : affectation refusée");
    etape = "lecture de l'affaire"; const aff = await snapshotAffaire(context, et.affaire_id);
    etape = "droit sur l'affaire";
    const droit = await db.rpc("mcp_preview_assert_affaire", { _id: et.affaire_id, _cap: CAP_TERRAIN });
    if (droit.error) throw new ToolError("Accès affaire refusé");
    etape = "lecture de la personne";
    const p = await db.from("employes").select("id,prenom,nom,actif").eq("id", employeId).maybeSingle();
    if (p.error || !p.data) throw new ToolError("Personne introuvable ou inaccessible");
    if (affecter && !p.data.actif) throw new ToolError("Personne inactive : affectation refusée");
    const personne = { id: p.data.id as string, nom: [p.data.prenom, p.data.nom].filter(Boolean).join(" ") };
    etape = "jours";
    const { jours, passes } = resoudreJours(et, demandes, aujourdhuiParis(maintenant()));
    const premier = jours[0]!, dernier = jours[jours.length - 1]!;
    etape = "lecture des affectations";
    const lignes = await db.from("assignations").select("id,date,affaire_id,etape_logistique_id,terrain,historique_terrain,source_terrain,statut_confirmation,confirmee_le,refusee_le,est_chef_jour,role_terrain,affaires(numero)")
      .eq("employe_id", employeId).gte("date", premier).lte("date", dernier).order("date").order("id").limit(1000);
    if (lignes.error || (lignes.data?.length ?? 0) >= 1000) throw new ToolError("Lecture des affectations indisponible");
    const toutes = ((lignes.data ?? []) as (LigneEtape & { etape_logistique_id: string | null; role_terrain: string | null; affaires: { numero: string | null } | null })[]).filter(l => jours.includes(l.date));
    const ici = toutes.filter(l => l.etape_logistique_id === etapeId);
    const ailleurs = toutes.filter(l => l.etape_logistique_id !== etapeId).map(l => ({ date: l.date, numero: l.affaires?.numero ?? null }));
    const vueEtape = { id: et.id, type: et.type, date_debut: et.date_debut, date_fin: et.date_fin, heure_debut: et.heure_debut, heure_fin: et.heure_fin, statut: et.statut };
    const vueAffaire = { id: aff.id, numero: aff.numero, nom: aff.nom };
    let payload: Record<string, unknown>, vue: Record<string, unknown>, avertissements: string[];
    if (affecter) {
      const deja = [...new Set(ici.map(l => l.date))].sort();
      const aCreer = jours.filter(j => !deja.includes(j));
      if (!aCreer.length) throw new ToolError(`${personne.nom} est déjà affecté(e) à cette étape pour tous les jours demandés : rien à créer.`);
      etape = "lecture des indisponibilités";
      const abs = await db.from("absences").select("id,date_debut,date_fin").eq("employe_id", employeId).eq("valide", true).lte("date_debut", dernier).gte("date_fin", premier).order("id").limit(1000);
      if (abs.error) throw new ToolError("Lecture des indisponibilités indisponible");
      avertissements = avertissementsJours(aCreer, passes, ailleurs, (abs.data ?? []) as Absence[]);
      if (deja.length) avertissements.unshift(`Déjà affecté(e) à cette étape : ${deja.map(fr).join(", ")}. Rien ne sera créé ces jours-là (rôle inchangé).`);
      payload = { etape_id: etapeId, etape_maj: et.updated_at, employe_id: employeId, jours, role };
      vue = { action: "affecter", role, avant: { jours_deja_affectes: deja }, apres: { jours_a_creer: aCreer, lignes_creees: aCreer.length } };
    } else {
      if (!ici.length) throw new ToolError(`${personne.nom} n'a aucune affectation sur cette étape aux jours demandés : rien à retirer.`);
      etape = "lecture des heures";
      const h = await db.from("heures_saisies").select("id,date").eq("employe_id", employeId).eq("affaire_id", et.affaire_id).gte("date", premier).lte("date", dernier).limit(1000);
      if (h.error) throw new ToolError("Lecture des heures indisponible");
      const avecHeures = new Set<string>(((h.data ?? []) as { date: string }[]).map(x => x.date));
      const refus = ici.map(l => [l.date, blocageRetrait(l, avecHeures)] as const).filter(([, r]) => r);
      if (refus.length) throw new ToolError(`Retrait refusé, à faire dans l'écran Planning — ${refus.map(([d, r]) => `${fr(d)} : ${r}`).join(" ; ")}`.slice(0, 900));
      const retires = [...new Set(ici.map(l => l.date))].sort();
      const sans = jours.filter(j => !retires.includes(j));
      avertissements = [...(sans.length ? [`Aucune affectation sur cette étape : ${sans.map(fr).join(", ")}. Rien à retirer ces jours-là.`] : []),
        ...ici.filter(l => l.est_chef_jour).map(l => `${fr(l.date)} : cette personne est référent du chantier ce jour-là.`),
        ...(passes.length ? [`Jours déjà passés, non concernés : ${passes.map(fr).join(", ")}.`] : []),
        "Le retrait supprime la ligne d'affectation, comme le bouton « Retirer » de l'écran Planning."];
      payload = { etape_id: etapeId, etape_maj: et.updated_at, employe_id: employeId, jours, assignation_ids: ici.map(l => l.id).sort() };
      vue = { action: "retirer", avant: { jours_affectes: retires, roles: [...new Set(ici.map(l => l.role_terrain))] }, apres: { jours_retires: retires, lignes_supprimees: ici.length } };
    }
    const diff = { affectations: true };
    if (typeof args.confirmation_id === "string") {
      etape = "confirmation";
      const { data, error } = await db.rpc("mcp_execute_write_locked", { _confirmation_id: args.confirmation_id, _tool: outil, _arguments_hash: hash, _payload: payload, _diff: diff });
      if (error) throw new ToolError(`Confirmation indisponible : ${error.message}`.slice(0, 250));
      const out = (data ?? {}) as Record<string, any>;
      if (out.error) {
        const change = /depuis l'aperçu|Données changées/.test(String(out.error)) || (/Confirmation invalide/.test(String(out.error)) && conf?.arguments_hash === hash);
        return { ...compactResult({ ...out, error: change ? CHANGE : out.error }), isError: true };
      }
      return compactResult({ ...out, affaire: vueAffaire, personne });
    }
    etape = "aperçu";
    const { data, error } = await db.rpc("mcp_write_preview", { _tool: outil, _arguments_hash: hash, _payload: payload, _affaire_id: et.affaire_id, _etape_id: null, _snapshot: aff.updated_at, _diff: diff });
    if (error) throw new ToolError(`Aperçu refusé : ${error.message}`.slice(0, 250));
    return compactResult({ statut: "preview", affaire: vueAffaire, etape: vueEtape, personne, ...vue, avertissements, ...(data as object), consigne: CONSIGNE });
  } catch (error) {
    const cause = causeJournal(etape, error, {});
    if (!(error instanceof ToolError)) console.error(`[mcp ${outil}] ${cause.etape} : ${cause.erreur_type} ${cause.erreur_message}`);
    const audit = await db.from("mcp_audit_log").insert({ user_id: context.userId, client_id: context.clientId, tool: outil, statut: "refused", arguments: cause });
    if (audit.error) throw new ToolError("Journal indisponible : écriture interrompue");
    return { ...compactResult({ error: error instanceof ToolError ? error.message : `Erreur interne pendant l'étape « ${etape} » (${cause.erreur_type})`, statut: "refused" }), isError: true };
  }
}
