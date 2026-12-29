/**
 * Notre facture vers Pennylane (module pur : ni réseau, ni jeton). Toujours un brouillon : la comptable le relit et le finalise dans Pennylane, qui donne le numéro officiel.
 * Jamais d'envoi au client, jamais de finalisation, jamais de « payé » d'ici.
 */
import { codeTva } from "@/lib/devis/pennylane";
import type { Destinataire, Ligne } from "./compta";

export type Reserve = { id: string; client_id: string | null; client: Destinataire; customer_id: string | null; nature: string; objet: string; lignes: Ligne[]; ht: number; tva_pct: number; motif_tva: string | null; le: string; echeance: string; conditions: string | null; bdc: string | null; mentions: string | null; attention: string | null; chantier: string; comptes: { acompte?: string | null; fabrication?: string | null; prestation?: string | null }; mode: string };
export const referenceFacture = (id: string) => `staffing-${id}`;
const PAIEMENT: Record<string, string> = { "Payable dès réception": "upon_receipt", "Paiement sous 30 jours": "30_days", "Paiement 30 jours fin de mois": "30_days_end_of_month", "Paiement sous 45 jours": "45_days", "Paiement 45 jours fin de mois": "45_days_end_of_month", "Paiement sous 60 jours": "60_days" };
/** Les numéros de compte dont on a besoin pour cette facture : Pennylane demande son identifiant interne, pas le numéro. */
export const comptesUtiles = (r: Reserve) => [...new Set(r.lignes.map((l) => r.comptes[l.nature]).filter((c): c is string => !!c))];
export function factureVersPennylane(r: Reserve, customerId: number, comptes: ReadonlyMap<string, number>) {
  const vat = codeTva(r.tva_pct); if (!vat) throw new Error(`Taux de TVA de ${r.tva_pct} % : Pennylane ne le connaît pas`); if (!r.lignes.length) throw new Error("La facture n'a pas de ligne");
  const lignes = r.lignes.map((l) => { const n = r.comptes[l.nature], id = n ? comptes.get(n) : undefined; return { label: l.libelle.slice(0, 250), ...(l.detail ? { description: l.detail.slice(0, 2000) } : {}), quantity: 1, unit: "forfait", raw_currency_unit_price: Number(l.ht).toFixed(2), vat_rate: vat, ...(id ? { ledger_account_id: id } : {}) }; });
  const somme = lignes.reduce((s, l) => s + Math.round(Number(l.raw_currency_unit_price) * 100), 0) / 100; if (Math.abs(somme - r.ht) > 0.005) throw new Error("Les lignes ne font pas le total de la facture");
  // draft: true est écrit en dur : c'est la seule forme que ce module sait envoyer.
  return { customer_id: customerId, date: r.le, deadline: r.echeance, draft: true as const, currency: "EUR", language: "fr_FR", external_reference: referenceFacture(r.id), pdf_invoice_subject: r.objet.slice(0, 250), special_mention: [r.motif_tva, r.attention ? `À l'attention de ${r.attention}` : null, r.mentions].filter(Boolean).join("\n").slice(0, 2000), ...(r.bdc ? { purchase_order_reference: r.bdc.slice(0, 50) } : {}), invoice_lines: lignes };
}
export function clientVersPennylane(r: Reserve) {
  const c = r.client, m = [!c.nom && "le nom", !c.adresse && "l'adresse", !c.ville && "la ville"].filter(Boolean); if (m.length) throw new Error(`Fiche client à compléter : ${m.join(", ")}`);
  return { name: c.nom!, billing_address: { address: c.adresse!, postal_code: c.code_postal ?? "", city: c.ville!, country_alpha2: (c.pays ?? "FR").toUpperCase() }, ...(c.siren ? { reg_no: c.siren } : {}), ...(c.tva ? { vat_number: c.tva } : {}), ...(c.emails?.length ? { emails: c.emails } : {}), ...(c.destinataire ? { recipient: c.destinataire } : {}), payment_conditions: PAIEMENT[c.conditions ?? ""] ?? "30_days", external_reference: `staffing-client-${r.client_id}`, billing_language: "fr_FR" };
}
export type Relu = { numero: string | null; brouillon: boolean; le: string | null; echeance: string | null; ht: number | null; reste: number | null; lien: string | null };
const nombre = (v: unknown) => (v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? null : Math.round(Number(v) * 100) / 100);
/** Ce qu'on retient d'une facture relue là-bas. Tant que c'est un brouillon, il n'y a ni numéro officiel ni paiement. */
export function lireFacturePennylane(q: Record<string, unknown> | null | undefined): Relu {
  const s = String(q?.["status"] ?? ""), brouillon = q?.["draft"] === true || s === "draft"; return { brouillon, numero: brouillon ? null : ((q?.["invoice_number"] as string | null) ?? null), le: (q?.["date"] as string | null) ?? null, echeance: (q?.["deadline"] as string | null) ?? null, ht: nombre(q?.["currency_amount_before_tax"] ?? q?.["amount_before_tax"]), reste: brouillon ? null : q?.["paid"] === true || s === "paid" ? 0 : nombre(q?.["remaining_amount_with_tax"]), lien: (q?.["public_file_url"] as string | null) ?? null };
}
/** Les seuls appels permis. Finaliser, envoyer, marquer payé ou supprimer n'y sont pas : ils se font dans Pennylane, par une personne. */
export function appelPermis(methode: string, chemin: string, corps?: unknown): boolean {
  const c = chemin.split("?")[0]!; if (methode === "GET") return /^\/(customer_invoices(\/\d+)?|ledger_accounts|customers)$/.test(c); if (methode !== "POST") return false; return c === "/company_customers" || (c === "/customer_invoices" && (corps as { draft?: unknown } | undefined)?.draft === true);
}
type Appel = (methode: "GET" | "POST", chemin: string, corps?: unknown) => Promise<Record<string, unknown>>;
type Rpc = (nom: string, args: Record<string, unknown>) => Promise<unknown>;
const filtre = (champ: string, valeur: string) => encodeURIComponent(JSON.stringify([{ field: champ, operator: "eq", value: valeur }]));
const liste = (r: Record<string, unknown>) => (r?.["items"] as Record<string, unknown>[] | undefined) ?? [];
/** Le dépôt d'un brouillon, pas à pas. La base réserve la facture (un seul envoi à la fois), Pennylane reçoit le brouillon, on relit son total, la base note le résultat ou l'échec. */
export async function deposerBrouillon(id: string, appel: Appel, rpc: Rpc, trouverClient: (r: Reserve) => Promise<string | null>): Promise<{ phrase: string; ecart: boolean }> {
  const r = (await rpc("compta_pennylane_reserver", { _facture: id })) as Reserve; let customer = r.customer_id, cree = false;
  try {
    // Une demande coupée après la création : la référence retrouve le brouillon, on n'en fait pas un deuxième.
    let q = liste(await appel("GET", `/customer_invoices?limit=5&filter=${filtre("external_reference", referenceFacture(id))}`)).find((x) => x["external_reference"] === referenceFacture(id)) ?? null;
    if (!q) {
      if (!customer) { customer = await trouverClient(r); if (!customer) { const c = await appel("POST", "/company_customers", clientVersPennylane(r)); customer = String(c["id"] ?? ""); cree = true; } if (!/^\d+$/.test(customer)) throw new Error("Pennylane n'a pas rendu l'identifiant du client"); }
      const comptes = new Map<string, number>(); for (const n of comptesUtiles(r)) { const c = liste(await appel("GET", `/ledger_accounts?limit=5&filter=${filtre("number", n)}`)).find((x) => String(x["number"]) === n); if (!c) throw new Error(`Le compte ${n} n'existe pas dans Pennylane : changez-le dans les réglages`); comptes.set(n, Number(c["id"])); }
      q = await appel("POST", "/customer_invoices", factureVersPennylane(r, Number(customer), comptes));
    }
    const pid = String(q["id"] ?? ""); if (!pid) throw new Error("Pennylane n'a pas rendu d'identifiant"); let relu = lireFacturePennylane(q); try { relu = lireFacturePennylane(await appel("GET", `/customer_invoices/${encodeURIComponent(pid)}`)); } catch { /* le brouillon existe : la relecture se refera */ }
    const ecart = relu.ht !== null && Math.abs(relu.ht - r.ht) > 0.005; const s = (await rpc("compta_pennylane_rendre", { _facture: id, _resultat: { etat: ecart ? "ecart" : "brouillon", id: pid, lien: relu.lien, customer_id: customer, detail: ecart ? `Pennylane lit ${relu.ht} HT au lieu de ${r.ht}` : cree ? "Client créé dans Pennylane" : null } })) as { phrase: string }; return { phrase: s.phrase, ecart };
  } catch (e) { const m = e instanceof Error ? e.message : "Erreur inattendue"; await rpc("compta_pennylane_rendre", { _facture: id, _resultat: { etat: "echec", detail: m, customer_id: cree ? customer : null } }).catch(() => null); throw new Error(m); }
}
/** Relire ce qui a bougé là-bas : numéro officiel, date, règlements. */
export async function relireTout(appel: Appel, rpc: Rpc): Promise<{ lues: number; phrases: string[]; erreurs: string[] }> {
  const L = (await rpc("compta_pennylane_a_relire", {})) as { id: string; pennylane_id: string }[], phrases: string[] = [], erreurs: string[] = [];
  for (const x of L) { try { const u = lireFacturePennylane(await appel("GET", `/customer_invoices/${encodeURIComponent(x.pennylane_id)}`)), r = (await rpc("compta_pennylane_rendre", { _facture: x.id, _resultat: { etat: "relu", numero: u.numero, brouillon: u.brouillon, le: u.le, echeance: u.echeance, reste: u.reste, lien: u.lien } })) as { phrase: string | null }; if (r.phrase) phrases.push(r.phrase); } catch (e) { const m = e instanceof Error ? e.message : "Lecture impossible"; if (!erreurs.includes(m)) erreurs.push(m); if (/jeton|droit/i.test(m)) break; } }
  return { lues: L.length, phrases, erreurs };
}
