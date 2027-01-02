import { ToolError, type CreateAppContextInput } from "@lovable.dev/mcp-js";
import { supabaseForUser } from "./supabase";
import { MAX_RESPONSE_BYTES, TOOL_CAPS, type ToolName } from "./config";
import { lireCapsAccesPersonne } from "@/lib/mcp-acces";

import { visuelsEnPlace } from "./sonde-visuels";
import { carnetEnPlace } from "./sonde-carnet";
import { repondEnPlace } from "./sonde-repond";
export type McpAppContext = { db: ReturnType<typeof supabaseForUser>; userId: string; clientId: string; caps: Set<string>; canWrite?: boolean; writeScopes?: Set<string>; roles?: Set<string>; heuresPretes?: boolean; atelierPret?: boolean; comptaPret?: boolean; fichesPretes?: boolean; visuelsPrets?: boolean; carnetPret?: boolean; repondPret?: boolean; repondEcrit?: boolean };
export async function createAppContext({ auth }: CreateAppContextInput): Promise<McpAppContext> {
  const userId = auth.getUserId(), clientId = auth.getClientId();
  if (!userId || !clientId || !auth.getToken()) throw new ToolError("Connexion OAuth requise");
  const db = supabaseForUser(auth);
  const [cap, flag, connection, user] = await Promise.all([
    db.rpc("user_has_cap", { _cap: "api.mcp" }),
    db.rpc("is_feature_flag_enabled", { _flag_key: "mcp_v1" }),
    db.from("mcp_connections").select("revoked_at").eq("user_id", userId).eq("client_id", clientId).maybeSingle(),
    db.auth.getUser(auth.getToken()),
  ]);
  if (cap.error || flag.error || connection.error || user.error || user.data.user?.id !== userId || cap.data !== true || flag.data !== true || !connection.data || connection.data.revoked_at) throw new ToolError("Accès MCP refusé ou connexion révoquée");
  const roles = await db.from("user_roles").select("role").eq("user_id", userId);
  if (roles.error) throw new ToolError("Droits indisponibles");
  const caps = await db.from("role_capabilities").select("capability,scope").in("role", (roles.data ?? []).map(r => r.role)).eq("granted", true);
  if (caps.error) throw new ToolError("Droits indisponibles");
  // Accès donné à la personne (s'ajoute au rôle, jamais l'inverse) : seulement api.mcp et api.mcp.write, portée globale.
  const personnel = await lireCapsAccesPersonne(db);
  const writeFlag = await db.rpc("is_feature_flag_enabled", { _flag_key: "mcp_v2_write" });
  const effectiveCaps = new Set([...(caps.data ?? []).map(r => r.capability), ...personnel]);
  const writeCaps = ["action.create_opportunite", "action.edit_opportunite", "section.affaires", "logistique.etape.edit", "devis.rediger", "clients.update", "action.sign_opportunite"];
  const writeScopes = new Set([...(caps.data ?? []).filter(r => r.scope === "all").map(r => r.capability), ...personnel]);
  // Les écritures d'heures ne sont proposées que si la base est prête ; sonde absente ou en erreur : non proposées.
  let heuresPretes = false, atelierPret = false, comptaPret = false, fichesPretes = false;
  if (!writeFlag.error && writeFlag.data === true && writeScopes.has("api.mcp.write")) {
    const pret = await db.rpc("mcp_heures_equipe_prete");
    heuresPretes = !pret?.error && pret?.data === true;
    const atelier = await db.rpc("mcp_atelier_pret");
    atelierPret = !atelier?.error && atelier?.data === true;
    const compta = await db.rpc("mcp_compta_pret");
    comptaPret = !compta?.error && compta?.data === true;
    const fiches = await db.rpc("mcp_fiches_atelier_pretes");
    fichesPretes = !fiches?.error && fiches?.data === true;
  }
  // Visuels : les deux outils n'apparaissent que si leur proposition est appliquée (« non » est gardé dix minutes).
  const visuelsPrets = effectiveCaps.has("section.affaires") ? await visuelsEnPlace(db) : false;
  // Carnet de teintes : même règle.
  const carnetPret = effectiveCaps.has("section.affaires") ? await carnetEnPlace(db) : false;
  // « Mon planning répond » : chacun pour soi, donc sans droit métier au-delà de ses propres heures.
  const repondPret = effectiveCaps.has("heures.personnelles.saisir") ? await repondEnPlace(db) : false;
  const repondEcrit = repondPret && !writeFlag.error && writeFlag.data === true && writeScopes.has("api.mcp.write");
  return { db, userId, clientId, caps: effectiveCaps, writeScopes, heuresPretes, atelierPret, comptaPret, fichesPretes, visuelsPrets, carnetPret, repondPret, repondEcrit, roles: new Set((roles.data ?? []).map(r => String(r.role))), canWrite: !writeFlag.error && writeFlag.data === true && effectiveCaps.has("api.mcp.write") && writeCaps.some(c => writeScopes.has(c)) };
}
export function safeAuditArguments(args: Record<string, unknown>) {
  const result: Record<string, string | number> = {};
  for (const key of ["limit", "cursor", "du", "au", "montage_du", "montage_au", "fenetre"]) {
    const v = args[key]; if ((typeof v === "string" && v.length <= 40) || typeof v === "number") result[key] = v;
  }
  return result;
}
/** Motif court d'une lecture en erreur pour le journal : message du refus (ToolError), sans e-mail, identifiant ni texte cité. */
export function motifJournal(error: unknown) {
  if (!(error instanceof ToolError)) return `erreur technique (${String((error as { name?: string } | null)?.name ?? "inconnue").slice(0, 40)})`;
  return error.message.replace(/«[^»]*»|"[^"]*"/g, "[…]").replace(/[^\s@]+@[^\s@]+/g, "[e-mail]")
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "[id]").slice(0, 120);
}
export function compactResult(value: unknown) {
  const text = JSON.stringify(value);
  if (new TextEncoder().encode(text).byteLength > MAX_RESPONSE_BYTES) throw new ToolError("Réponse trop volumineuse : réduisez la période ou la limite.");
  return { content: [{ type: "text" as const, text }] };
}
export async function readTool(context: McpAppContext, name: ToolName, args: Record<string, unknown>, read: () => Promise<{ rows: unknown[]; [key: string]: unknown }>) {
  const start = Date.now();
  let status = "ok", count = 0, result, motif: string | undefined;
  try {
    if (!context.caps.has(TOOL_CAPS[name])) { status = "refuse"; throw new ToolError("Droit métier insuffisant"); }
    const data = await read(); count = data.rows.length; result = compactResult(data);
  } catch (error) {
    if (status !== "refuse") { status = "erreur"; motif = motifJournal(error); }
    result = { ...compactResult({ error: error instanceof ToolError ? error.message : "Lecture indisponible" }), isError: true };
  }
  const audit = await context.db.from("mcp_audit_log").insert({ user_id: context.userId, client_id: context.clientId, tool: name, arguments: { ...safeAuditArguments(args), ...(motif ? { motif } : {}) }, nb_lignes: count, duree_ms: Date.now() - start, statut: status });
  if (audit.error) throw new ToolError("Journal indisponible : lecture interrompue");
  return result;
}