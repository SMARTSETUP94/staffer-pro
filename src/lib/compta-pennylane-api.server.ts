/** Les appels à Pennylane pour les factures (API v2), serveur uniquement. La liste blanche de compta-pennylane.ts est vérifiée avant chaque appel : créer un brouillon et lire, rien d'autre. Le jeton n'est ni renvoyé ni journalisé. */
import { appelPermis } from "@/lib/compta-pennylane";
import { jetonPennylane, PennylaneErreur } from "@/lib/devis/pennylane-api.server";

const BASE = "https://app.pennylane.com/api/external/v2";
export async function appelFactures(methode: "GET" | "POST", chemin: string, corps?: unknown): Promise<Record<string, unknown>> {
  if (!appelPermis(methode, chemin, corps)) throw new PennylaneErreur("Appel Pennylane interdit", null);
  for (let essai = 0; essai < 3; essai++) {
    const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 20_000); let r: Response;
    try { r = await fetch(`${BASE}${chemin}`, { method: methode, redirect: "manual", signal: ctrl.signal, headers: { Authorization: `Bearer ${jetonPennylane()}`, Accept: "application/json", ...(corps === undefined ? {} : { "Content-Type": "application/json" }) }, ...(corps === undefined ? {} : { body: JSON.stringify(corps) }) }); }
    catch { throw new PennylaneErreur("Pennylane ne répond pas : réessayez dans quelques minutes", null); } finally { clearTimeout(t); }
    if (r.status === 429 && essai < 2) { await new Promise((ok) => setTimeout(ok, 1000 * Math.min(10, Number(r.headers.get("retry-after") ?? 2)))); continue; }
    const texte = await r.text(); if (r.ok) return (texte ? JSON.parse(texte) : {}) as Record<string, unknown>;
    if (r.status === 401) throw new PennylaneErreur("Jeton Pennylane invalide ou expiré", 401); if (r.status === 403) throw new PennylaneErreur("Le jeton Pennylane n'a pas ce droit : ajoutez les factures clients et les comptes", 403);
    let m = ""; try { const j = JSON.parse(texte) as { message?: unknown; error?: unknown }; m = String(j.message ?? j.error ?? "").slice(0, 300); } catch { /* corps non JSON */ } throw new PennylaneErreur(`Pennylane a refusé la demande (${r.status})${m ? ` : ${m}` : ""}`, r.status);
  }
  throw new PennylaneErreur("Pennylane : trop de demandes, réessayez dans une minute", 429);
}
