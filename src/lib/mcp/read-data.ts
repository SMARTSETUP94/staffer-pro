import { ToolError } from "@lovable.dev/mcp-js";
import type { McpAppContext } from "./policy";
import type { ToolName } from "./config";
import { chargeNiveau } from "@/lib/charge-atelier";
import { tableAbsente } from "@/lib/bons-commande";
import { mapTypologieRow, matchPipelineFiltre, typologieFromMcp } from "./typologie";
import { PROJET_ROLES_MCP } from "./write-schemas";
import { hasDoubleAffectation, hasAffecteAbsent, type QuiAffectation, type QuiAbsence } from "@/lib/qui-est-ou";

type Row = Record<string, any>;
type Args = Record<string, any>;
async function rowsOf(query: PromiseLike<{ data: any; error: any }>): Promise<Row[]> {
  const { data, error } = await query;
  if (error) throw new ToolError("Lecture indisponible ; vérifiez vos droits et les filtres.");
  return Array.isArray(data) ? data : data ? [data] : [];
}
export function pageRows(rows: unknown[], args: Args) {
  const offset = Number(args.cursor ?? 0), limit = Number(args.limit ?? 25);
  return { rows: rows.slice(offset, offset + limit), next_cursor: rows.length > offset + limit ? String(offset + limit) : null, currency: "EUR", amounts: "HT" };
}
function pageQuery(query: any, args: Args) {
  const offset = Number(args.cursor ?? 0), limit = Number(args.limit ?? 25);
  return query.range(offset, offset + limit);
}
async function paged(query: any, args: Args) {
  const rows = await rowsOf(pageQuery(query, args));
  const limit = Number(args.limit ?? 25);
  return { rows: rows.slice(0, limit), next_cursor: rows.length > limit ? String(Number(args.cursor ?? 0) + limit) : null, currency: "EUR", amounts: "HT" };
}
export function validateRange(args: Args) {
  if (args.du && args.au) {
    const days = (Date.parse(args.au) - Date.parse(args.du)) / 86400000;
    if (days < 0 || days > 92) throw new ToolError("Période invalide : maximum 93 jours inclusifs.");
  }
}
async function bounded(query: any): Promise<Row[]> {
  const rows = await rowsOf(query.limit(1000));
  if (rows.length >= 1000) throw new ToolError("Plus de 999 lignes sources : réduisez la période.");
  return rows;
}
const AFFAIRE_FIELDS = "id,numero,nom,client,lieu,typologie,typologie_future,statut,phase,date_montage,date_demontage,date_debut,date_fin_prevue,date_pat,date_visite_technique,date_evenement_debut,date_evenement_fin,chef_projet_id,charge_affaires_id";

// Champs propres à la fiche. Jamais code_acces.
const FICHE_FIELDS = "client_id,client_contact_id,contact_site_nom,contact_site_tel,acces_livraison,consignes_tenue,montage_nb_techniciens,montage_travail_nuit,montage_nb_semi,montage_nb_20m3,montage_nature_prestation,montage_notes,code_opportunite,signed_at";

// Non-global métier scopes fail closed until the corresponding scoped reader is implemented.
// This intentionally never widens the existing RLS, notably its historically broad planning policies.
async function requireAllScope(ctx: McpAppContext, cap: string) {
  const { data, error } = await ctx.db.rpc("user_cap_scope", { _cap: cap });
  if (error || data !== "all") throw new ToolError("Cet outil nécessite un accès global à cette section ; accès limité non exposé dans MCP v1.");
}
async function enrichAffaires(ctx: McpAppContext, rows: Row[]): Promise<Row[]> {
  const ids = [...new Set(rows.flatMap(r => [r.chef_projet_id, r.charge_affaires_id]).filter(Boolean))];
  const profiles = ids.length ? await rowsOf(ctx.db.from("profiles").select("id,full_name").in("id", ids)) : [];
  const affaireIds = rows.map(r => r.id).filter(Boolean);
  const roles = affaireIds.length ? await rowsOf(ctx.db.from("affaire_roles").select("affaire_id,role,employe_id,date_debut,date_fin,employes(nom,prenom)").in("affaire_id", affaireIds).order("role")) : [];
  return rows.map(r => ({
    ...r,
    chef_projet: profiles.find(p => p.id === r.chef_projet_id)?.full_name ?? null,
    charge_affaires: profiles.find(p => p.id === r.charge_affaires_id)?.full_name ?? null,
    equipe_projet: equipeProjet(roles.filter(x => x.affaire_id === r.id)),
  }));
}
/** Les 7 rôles de l'équipe projet : nom + période (null si non affecté). */
export function equipeProjet(roles: Row[]) {
  return Object.fromEntries(PROJET_ROLES_MCP.map(role => {
    const x = roles.find(v => v.role === role);
    return [role, x ? { employe_id: x.employe_id, nom: [x.employes?.prenom, x.employes?.nom].filter(Boolean).join(" ") || null, date_debut: x.date_debut ?? null, date_fin: x.date_fin ?? null } : null];
  }));
}
/** Budget annoncé par le client (distinct du CA estimé) : seulement avec le droit de voir les devis ; table absente = champ omis. */
async function budgetsClient(ctx: McpAppContext, ids: string[]): Promise<Map<string, Row> | null> {
  if (!ctx.caps.has("devis.view") || !ids.length) return null;
  const r = await (ctx.db as any).from("affaire_budgets_client").select("affaire_id,montant_ht,annonce_le,source").in("affaire_id", ids);
  if (r.error) { if (tableAbsente(r.error)) return null; throw new ToolError("Budgets annoncés indisponibles"); }
  return new Map(((r.data ?? []) as Row[]).map(({ affaire_id, ...b }) => [affaire_id as string, b]));
}
/** Téléphone du contact de chaque relance, lu sur les fiches contacts du client de l'affaire (sous les droits de l'appelant). */
async function telephonesContacts(ctx: McpAppContext, lignes: Row[]): Promise<Row[]> {
  const ids = [...new Set(lignes.filter(l => l.contact).map(l => l.affaire_id as string))];
  if (!ids.length) return lignes;
  const affaires = await rowsOf(ctx.db.from("affaires").select("id,client_id,client_contact_id").in("id", ids));
  const clients = [...new Set(affaires.map(a => a.client_id).filter(Boolean))] as string[];
  const contacts = clients.length ? await rowsOf(ctx.db.from("client_contacts").select("id,client_id,nom,prenom,email,telephone").in("client_id", clients).limit(1000)) : [];
  const norme = (v: unknown) => String(v ?? "").trim().toLowerCase();
  return lignes.map(l => {
    if (!l.contact) return l;
    const a = affaires.find(x => x.id === l.affaire_id);
    const du = contacts.filter(c => c.client_id === a?.client_id);
    const c = du.find(c => l.contact.email && norme(c.email) === norme(l.contact.email))
      ?? du.find(c => norme([c.prenom, c.nom].filter(Boolean).join(" ")) === norme(l.contact.nom))
      ?? (!l.contact.email ? du.find(c => c.id === a?.client_contact_id) : undefined);
    return { ...l, contact: { ...l.contact, telephone: c?.telephone ?? null } };
  });
}
/**
 * Heures validées par objet et par métier, lues avec les droits de l'appelant (même règle que v_objet_heures_consolidees, qui reste fermée au connecteur).
 * null : l'appelant ne voit pas toutes les heures, ou la lecture a échoué. Une somme partielle tromperait, et la fiche doit rester lisible.
 */
async function heuresReellesObjets(ctx: McpAppContext, ids: string[]): Promise<Row[] | null> {
  if (!ctx.caps.has("heures.audit")) return null;
  const tout = await ctx.db.rpc("heures_voit_tout");
  if (tout.error || tout.data !== true) return null;
  const lignes: Row[] = [];
  for (let de = 0; de < 20000; de += 1000) {
    const { data, error } = await ctx.db.from("heures_saisies").select("id,fabrication_objet_id,metier_id,heures_reelles").in("fabrication_objet_id", ids).eq("statut", "valide").order("id").range(de, de + 999);
    if (error) return null;
    for (const r of data ?? []) lignes.push({ objet_id: r.fabrication_objet_id, metier_id: r.metier_id, heures_reelles: r.heures_reelles });
    if ((data?.length ?? 0) < 1000) return lignes;
  }
  return null;
}

export async function readData(ctx: McpAppContext, name: ToolName, args: Args): Promise<{ rows: unknown[]; [key: string]: unknown }> {
  const db = ctx.db;
  validateRange(args);
  if (name === "mon_profil") {
    const profile = await rowsOf(db.from("profiles").select("id,full_name,email").eq("id", ctx.userId));
    const roles = await rowsOf(db.from("user_roles").select("role").eq("user_id", ctx.userId));
    return { rows: [{ ...profile[0], roles: roles.map(r => r.role), capabilities: [...ctx.caps].sort() }] };
  }
  if (name === "relances_a_faire") {
    // Lecteur partagé avec la page « À relancer » : périmètre et montants du pipeline, aucun coût ni marge.
    const { data, error } = await db.rpc("relances_a_faire", { p_tous: !!args.tous });
    if (error) throw new ToolError("Relances inaccessibles avec vos droits.");
    const res = (data ?? {}) as { lignes?: Row[]; parametres?: unknown; nb_actives?: number; date?: string };
    const lignes = (Array.isArray(res.lignes) ? res.lignes : []).map(l => ({ affaire_id: l.affaire_id, numero: l.numero, titre: l.titre, client: l.client, contact: l.contact,
      charge_affaires: l.charge_affaires_nom, statut: l.statut, devis_numero: l.devis_numero, version: l.version, statut_devis: l.statut_redaction,
      date_envoi: l.date_envoi, validite_le: l.validite_le, montant_retenu_ht: l.montant_ht, source_montant: l.source_montant,
      motifs: l.motifs, derniere_action: l.derniere_action, jours_attente: l.jours_attente, prochaine_action_due_le: l.prochaine_action_due_le }));
    const page = pageRows(lignes, args);
    return { ...page, rows: await telephonesContacts(ctx, page.rows as Row[]), date: res.date ?? null, parametres: res.parametres ?? null, nb_actives: res.nb_actives ?? null, nb: lignes.length };
  }
  if (name === "pipeline_opportunites") {
    let query = db.rpc("list_opportunites_active").select("id,numero,nom,client,charge_affaires_id,statut_opportunite,date_opportunite,last_jalon_etape,next_action_due_le,next_action_text,taille");
    if (!ctx.caps.has("opportunites.read.all")) {
      if (!ctx.caps.has("opportunites.read.mine")) throw new ToolError("Droit commercial insuffisant");
      query = query.eq("charge_affaires_id", ctx.userId);
    }
    const ordered = query.order("date_opportunite", { ascending: false }).order("id");
    // Filtre texte (code, intitulé, client) appliqué en mémoire : la source RPC n'accepte pas de recherche partielle.
    let result: { rows: Row[]; [k: string]: unknown };
    if (args.inclure_clos) {
      let closes = db.rpc("list_opportunites_closes").select("id,numero,nom,client,charge_affaires_id,statut_opportunite,date_opportunite,statut_change_le");
      if (!ctx.caps.has("opportunites.read.all")) closes = closes.eq("charge_affaires_id", ctx.userId);
      const all = [...await bounded(ordered), ...await bounded(closes.order("statut_change_le", { ascending: false }).order("id"))];
      result = pageRows(args.filtre ? all.filter(r => matchPipelineFiltre(r, String(args.filtre))) : all, args) as typeof result;
    } else result = args.filtre ? pageRows((await bounded(ordered)).filter(r => matchPipelineFiltre(r, String(args.filtre))), args) as typeof result : await paged(ordered, args);
    const ids = result.rows.map(r => r.id);
    const retained = ids.length ? await rowsOf(db.rpc("devis_retenu_pipeline", { _affaire_ids: ids })) : [];
    const estimates = ids.length ? await rowsOf(db.from("affaires").select("id,ca_estime_ht").in("id", ids)) : [];
    const budgets = await budgetsClient(ctx, ids);
    return { ...result, rows: result.rows.map(r => {
      const d = retained.find(d => d.affaire_id === r.id), estime = estimates.find(a => a.id === r.id)?.ca_estime_ht ?? null;
      const clos = r.statut_opportunite === "termine", gagnePerdu = ["perdu", "gagne"].includes(r.statut_opportunite);
      return { ...r, ca_estime_ht: estime, montant_retenu_ht: d?.net_ht ?? estime, ...(budgets ? { budget_client: budgets.get(r.id) ?? null } : {}),
        devis_retenu: d ? { numero: d.numero, version: d.version, statut: d.statut_redaction } : null,
        source_montant: d?.source_montant ?? (estime != null ? "estime" : null), montant_version: d?.montant_version ?? null,
        clos, totalisable: !clos && !gagnePerdu, urgence: !clos && !gagnePerdu && !!r.next_action_due_le && r.next_action_due_le < new Date().toISOString().slice(0,10) };
    }) };
  }
  if (name === "demandes_clients") {
    await requireAllScope(ctx, "demandes_clients.view");
    let query = db.from("emails_entrants").select("id,source_boite,categorie_ia,received_at,from_name,from_email,subject,conversation_id,opportunite_id,statut").eq("categorie_ia", "opportunite");
    if (args.statut) query = query.eq("statut", args.statut);
    if (args.source_boite) query = query.eq("source_boite", args.source_boite);
    const result = await paged(query.order("received_at", { ascending: false }).order("id"), args);
    const oppIds = [...new Set(result.rows.map((r: any) => r.opportunite_id).filter(Boolean))] as string[];
    const opps = new Map<string, { numero: string | null; nom: string | null }>();
    if (oppIds.length) {
      const { data, error } = await db.from("affaires").select("id,numero,nom").in("id", oppIds);
      if (error) throw new ToolError("Lecture des opportunités rattachées indisponible");
      for (const o of data ?? []) opps.set(o.id, { numero: o.numero, nom: o.nom });
    }
    return { ...result, rows: result.rows.map((r: any) => ({ ...r, opportunite: r.opportunite_id ? opps.get(r.opportunite_id) ?? null : null })) };
  }
  if (name === "rechercher_affaires" || name === "echeances" || name === "fiche_affaire") {
    await requireAllScope(ctx, "section.affaires");
    let query = db.from("affaires").select(AFFAIRE_FIELDS).is("archived_at", null);
    if (name === "fiche_affaire") {
      if (Boolean(args.affaire_id) === Boolean(args.numero)) throw new ToolError("Renseignez affaire_id ou numero, exclusivement.");
      const fiche = () => db.from("affaires").select(`${AFFAIRE_FIELDS},${FICHE_FIELDS}`).is("archived_at", null);
      let trouvees = await rowsOf((args.affaire_id ? fiche().eq("id", args.affaire_id) : fiche().eq("numero", args.numero)).limit(1));
      // Une opportunité signée a changé de numéro : on la retrouve par son ancien code.
      let ancienCode = false;
      if (!trouvees.length && args.numero) {
        trouvees = await rowsOf(fiche().eq("code_opportunite", args.numero).order("signed_at", { ascending: false }).order("id").limit(1));
        ancienCode = trouvees.length > 0;
      }
      const affaires = await enrichAffaires(ctx, trouvees);
      const affaire = affaires[0]; if (!affaire) throw new ToolError("Affaire inaccessible ou introuvable");
      const { client_contact_id, ...identite } = affaire;
      const detail: Row = mapTypologieRow({ ...identite });
      if (ancienCode) detail.trouve_par = `Ancien code d'opportunité ${args.numero} : l'affaire porte maintenant le numéro ${affaire.numero}.`;
      detail.contact_client = client_contact_id ? (await rowsOf(db.from("client_contacts").select("prenom,nom,email,telephone").eq("id", client_contact_id).limit(1)))[0] ?? null : null;
      const bons = await (db as any).from("affaire_bons_commande").select("id,numero,date_reception,mentions_facture,devis_id,document_id,note,created_at")
        .eq("affaire_id", affaire.id).is("annule_le", null).order("date_reception").order("id").limit(100);
      // Table absente tant que la migration n'est pas appliquée : le champ est simplement omis.
      if (!bons.error) detail.bons_de_commande = bons.data ?? [];
      else if (!tableAbsente(bons.error)) throw new ToolError("Bons de commande indisponibles");
      const budgets = await budgetsClient(ctx, [affaire.id]);
      if (budgets) detail.budget_client = budgets.get(affaire.id) ?? null;
      // Colonnes de la partie A : absentes, les champs sont omis.
      const perte = await (db as any).from("affaires").select("perte_raison,perte_detail").eq("id", affaire.id).limit(1);
      if (!perte.error) Object.assign(detail, { perte_raison: perte.data?.[0]?.perte_raison ?? null, perte_detail: perte.data?.[0]?.perte_detail ?? null });
      else if (perte.error.code !== "42703") throw new ToolError("Raison de perte indisponible");
      if (ctx.caps.has("devis.view")) {
        const demandes = await (db as any).from("facturation_demandes").select("id,devis_id,nature,pourcentage,periode,libelle,bon_commande_id,note,demandee_le,facture_numero,facturee_le")
          .eq("affaire_id", affaire.id).is("annulee_le", null).order("demandee_le").order("id").limit(100);
        if (!demandes.error) detail.demandes_facturation = demandes.data ?? [];
        else if (!tableAbsente(demandes.error)) throw new ToolError("Demandes de facturation indisponibles");
      }
      if (ctx.caps.has("affaire.equipe.view")) detail.equipe = await rowsOf(pageQuery(db.from("affaire_equipe").select("id,employe_id,phase,role_terrain,employes(nom,prenom)").eq("affaire_id", affaire.id).is("removed_at", null).order("id"), args));
      if (ctx.caps.has("objet.view")) {
        const objets = await rowsOf(pageQuery(db.from("fabrication_objets").select("id,reference,nom,quantite").eq("affaire_id", affaire.id).eq("archive", false).order("id"), args));
        const ids = objets.map(r => r.id);
        const prevues = ids.length ? await bounded(db.from("objet_heures_metier").select("objet_id,metier_id,heures_prevues").in("objet_id", ids)) : [];
        const planning = ids.length ? await bounded(db.from("atelier_planning").select("objet_id,metier_id,nb_pers,date").in("objet_id", ids)) : [];
        const reelles = ids.length ? await heuresReellesObjets(ctx, ids) : [];
        detail.objets = objets.map(o => ({ ...o, heures_metier: prevues.filter(p => p.objet_id === o.id).map(p => ({ ...p, heures_planifiees: planning.filter(v => v.objet_id === o.id && v.metier_id === p.metier_id).reduce((s,v) => s + Number(v.nb_pers)*8,0), heures_reelles_validees: reelles ? reelles.filter(v => v.objet_id === o.id && v.metier_id === p.metier_id).reduce((s,v) => s+Number(v.heures_reelles),0) : null })) }));
        detail.objets_pagination = { limit: args.limit, cursor: args.cursor, plus: objets.length > args.limit };
      }
      if (ctx.caps.has("devis.view")) detail.devis = await rowsOf(pageQuery(db.from("devis").select("id,numero,libelle,montant_ht,statut").eq("affaire_id", affaire.id).eq("archive", false).order("id"), args));
      if (ctx.caps.has("data.margins")) detail.marge = { disponible: false, raison: "La marge chantier utilise une source distincte non exposée dans MCP v1." };
      detail.currency = "EUR"; detail.amounts = "HT";
      return { rows: [detail] };
    }
    if (name === "echeances") {
      const du = new Date().toISOString().slice(0,10), end = new Date();
      end.setUTCDate(end.getUTCDate() + ({ "14j":14,"1m":31,"3m":92 }[args.fenetre as "14j"|"1m"|"3m"]));
      const au = end.toISOString().slice(0,10);
      const affaires = await bounded(query.neq("statut", "annule").or(`and(date_montage.gte.${du},date_montage.lte.${au}),and(date_demontage.gte.${du},date_demontage.lte.${au})`).order("id"));
      const operations = affaires.flatMap(a => ["montage","demontage"].filter(type => a[`date_${type}`] >= du && a[`date_${type}`] <= au).map(type => ({ affaire_id:a.id,numero:a.numero,nom:a.nom,client:a.client,lieu:a.lieu,type,date:a[`date_${type}`] }))).sort((a,b) => a.date.localeCompare(b.date)||a.affaire_id.localeCompare(b.affaire_id)||a.type.localeCompare(b.type));
      return pageRows(operations,args);
    }
    if (args.q) { const q = args.q.replace(/[^\p{L}\p{N} _-]/gu, " "); query = query.or(`numero.ilike.%${q}%,nom.ilike.%${q}%,client.ilike.%${q}%`); }
    if (args.typologie) query = query.eq("typologie", typologieFromMcp(args.typologie));
    if (args.statut) query = query.eq("statut", args.statut);
    if (args.montage_du) query = query.gte("date_montage",args.montage_du);
    if (args.montage_au) query = query.lte("date_montage",args.montage_au);
    const result = await paged(query.order("numero").order("id"),args);
    return { ...result, rows: (await enrichAffaires(ctx,result.rows)).map(mapTypologieRow) };
  }
  if (name === "heures_affaire") {
    await requireAllScope(ctx, "heures.audit");
    const affaires = await rowsOf(db.from("affaires").select("id").eq("id",args.affaire_id).limit(1));
    if (!affaires.length) throw new ToolError("Affaire inaccessible");
    let query = db.from("heures_saisies").select("id,date,employe_id,metier_id,heures_reelles,statut,employes(nom,prenom),metiers(libelle)").eq("affaire_id",args.affaire_id);
    if (args.du) query=query.gte("date",args.du); if (args.au) query=query.lte("date",args.au);
    const result = await paged(query.order("date").order("id"),args);
    const comparaison = ctx.caps.has("devis.view") ? await bounded(db.from("v_devis_consommation").select("devis_id,metier_id,metier,heures_prevues,heures_assignees,heures_reelles_validees,heures_reelles_soumises").eq("affaire_id",args.affaire_id)) : [];
    return { ...result, comparaison_devis: comparaison, comparaison_periode: "total affaire, hors filtre dates" };
  }
  if (name === "charge_atelier") {
    await requireAllScope(ctx, "section.fabrication");
    let query = db.from("atelier_planning").select("id,date,metier_id,nb_pers").gte("date",args.du).lte("date",args.au).gt("nb_pers",0).order("id");
    if (args.metier) query=query.eq("metier_id",args.metier);
    const planning = await bounded(query), metiers = await rowsOf(db.from("metiers").select("id,libelle,capacite_jour").order("id").limit(100));
    const cells = new Map<string, Row>();
    for (const p of planning) { const key=`${p.date}|${p.metier_id}`; const cell=cells.get(key) ?? {date:p.date,metier_id:p.metier_id,charge:0}; cell.charge+=Number(p.nb_pers); cells.set(key,cell); }
    const rows=[...cells.values()].map((c): Row => { const m=metiers.find(m=>m.id===c.metier_id); const niveau=chargeNiveau(c.charge,m?.capacite_jour ?? null); return {...c,metier:m?.libelle,capacite_jour:m?.capacite_jour ?? null,unite:"personnes/jour",statut:({sous:"vert",plein:"ambre",surcharge:"rouge",neutre:"neutre",vide:"vert"}[niveau])}; }).sort((a,b)=>a.date.localeCompare(b.date)||a.metier_id-b.metier_id);
    return pageRows(rows,args);
  }
  await requireAllScope(ctx, "planning.view");
  let query = db.from("assignations").select("id,employe_id,affaire_id,date,demi_journee,employes(nom,prenom),affaires(numero,nom)").gte("date",args.du).lte("date",args.au).order("date").order("id");
  if (args.employe) query=query.eq("employe_id",args.employe);
  const affectations = await bounded(query);
  let absQuery=db.from("absences").select("id,employe_id,date_debut,date_fin,demi_journee").eq("valide",true).lte("date_debut",args.au).gte("date_fin",args.du).order("id");
  if (args.employe) absQuery=absQuery.eq("employe_id",args.employe);
  const absences=await bounded(absQuery);
  const selected = args.affaire ? affectations.filter(a=>a.affaire_id===args.affaire) : affectations;
  const result=pageRows(selected,args);
  const anomalies=result.rows.flatMap(value=>{ const a=value as QuiAffectation; const cell=affectations.filter(b=>b.employe_id===a.employe_id&&b.date===a.date) as QuiAffectation[]; const abs=absences.filter(b=>b.employe_id===a.employe_id&&b.date_debut<=a.date&&b.date_fin>=a.date) as QuiAbsence[]; return [hasDoubleAffectation(cell)?{employe_id:a.employe_id,date:a.date,type:"double_affectation"}:null,hasAffecteAbsent(cell,abs)?{employe_id:a.employe_id,date:a.date,type:"affecte_absent"}:null].filter(Boolean); });
  return { ...result, absences: pageRows(absences,args), anomalies: [...new Map(anomalies.map(a=>[JSON.stringify(a),a])).values()] };
}