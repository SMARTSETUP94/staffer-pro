/**
 * Banc du tri de devis@ (Claude Haiku 5.5), consigne actuelle de l'application.
 * Lancer :  bun e2e/ia/banc-tri-devis.ts [passes=1] [modele]
 * - Jeu de référence : les 30 mails du banc avant / après (e2e/ia/banc-modeles.ts), figés par identifiant
 *   dans banc-tri-devis.cas.json pour que les passages restent comparables.
 * - Jeu de contrôle : 60 autres opportunités validées, et les mails de devis@ écartés par l'équipe avec une
 *   catégorie « autre », « logistique » ou « pub » (indicatif : un mail écarté n'est pas forcément mal classé).
 *   Il a servi à resserrer la formulation générale de la consigne, jamais comme exemple.
 * - Réserve (argument « reserve ») : les 60 opportunités validées suivantes, jamais regardées pour écrire la
 *   consigne ; seul le nombre d'opportunités gardées est affiché.
 * - Lecture seule : aucune écriture en base (journal ia_appels neutralisé), secours Gemini interdit.
 *   Aucun contenu de mail n'est affiché : seuls des comptes le sont. Le détail va dans /tmp, hors dépôt.
 */
import { plugin } from 'bun';
import { createClient } from '@supabase/supabase-js';
import { existsSync } from 'node:fs';

const passes = Number(process.argv[2] ?? 1) || 1;
const modele = process.argv[3]?.includes('/') ? process.argv[3] : 'anthropic/claude-haiku-5-5';
const key = process.env['LOVABLE_API_KEY']; const url = process.env['SUPABASE_URL']; const service = process.env['SUPABASE_SERVICE_ROLE_KEY'];
if (!key || !url || !service) throw new Error('Environnement incomplet');
const reel = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

plugin({ name: 'banc-tri', setup(b) {
  b.module('@/integrations/supabase/client.server', () => ({ exports: { supabaseAdmin: { from: () => ({ insert: async () => ({ error: null }) }) } }, loader: 'object' }));
} });
const vraiFetch = globalThis.fetch; let secours = 0;
globalThis.fetch = (async (entree: any, init?: any) => {
  const adresse = String(typeof entree === 'string' ? entree : entree?.url ?? entree);
  if (adresse.startsWith('https://ai.gateway.lovable.dev/') && !adresse.startsWith('https://ai.gateway.lovable.dev/v1/messages')) { secours++; return new Response('secours interdit dans le banc', { status: 403 }); }
  return vraiFetch(entree, init);
}) as typeof fetch;

const { classifySharedEmail } = await import('@/lib/shared-inbox-classify');
const COLS = 'id,from_name,from_email,subject,body_full,body_content_type,body_preview,received_at,categorie_ia,statut';
type Cas = { id: string; categorie_ia: string; statut: string; [k: string]: unknown };

const fichier = new URL('./banc-tri-devis.cas.json', import.meta.url).pathname;
let ids: string[] = [];
if (existsSync(fichier)) ids = JSON.parse(await Bun.file(fichier).text()).reference;
else {
  for (const [categorie, n] of [['opportunite', 21], ['autre', 5], ['logistique', 4]] as const) {
    const { data } = await reel.from('emails_entrants').select('id').eq('source_boite', 'devis').eq('statut', 'validated').eq('categorie_ia', categorie).order('received_at', { ascending: false }).limit(n);
    ids.push(...(data ?? []).map((d) => d.id as string));
  }
  await Bun.write(fichier, JSON.stringify({ reference: ids }, null, 1));
}
const { data: ref } = await reel.from('emails_entrants').select(COLS).in('id', ids);
const reference = (ref ?? []) as Cas[];
const { data: opp } = await reel.from('emails_entrants').select(COLS).eq('source_boite', 'devis').eq('statut', 'validated').eq('categorie_ia', 'opportunite').not('id', 'in', `(${ids.join(',')})`).order('received_at', { ascending: false }).limit(60);
const { data: neg } = await reel.from('emails_entrants').select(COLS).eq('source_boite', 'devis').eq('statut', 'dismissed').in('categorie_ia', ['autre', 'logistique', 'pub']);
const controle = [...((opp ?? []) as Cas[]), ...((neg ?? []) as Cas[])];
async function lot(cas: Cas[]): Promise<(string | null)[]> {
  const sorties: (string | null)[] = new Array(cas.length).fill(null); let suivant = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (;;) { const i = suivant++; const e = cas[i]; if (!e) return;
      for (let essai = 0; essai < 2 && sorties[i] === null; essai++) {
        try { sorties[i] = (await classifySharedEmail(key!, { fromName: e['from_name'] as string, fromEmail: e['from_email'] as string, subject: e['subject'] as string, body: e['body_full'] as string, bodyContentType: e['body_content_type'] as string, bodyPreview: e['body_preview'] as string, receivedAt: e['received_at'] as string }, 'devis', '', modele)).categorie; } catch (err) { if (essai === 1) console.error('échec', String((err as Error).message).slice(0, 100)); }
      }
    }
  }));
  return sorties;
}
const detail: unknown[] = [];
console.log(`TRI devis@ — ${modele.split('/')[1]} — ${passes} passage(s)\n`);
for (let p = 1; p <= passes; p++) {
  const r = await lot(reference); const c = await lot(controle);
  const ok = reference.filter((e, i) => r[i] === e.categorie_ia).length;
  const opps = reference.filter((e) => e.categorie_ia === 'opportunite'); const oppsOk = reference.filter((e, i) => e.categorie_ia === 'opportunite' && r[i] === 'opportunite').length;
  const conf = new Map<string, number>(); reference.forEach((e, i) => { if (r[i] !== e.categorie_ia) { const k = `${e.categorie_ia}→${r[i]}`; conf.set(k, (conf.get(k) ?? 0) + 1); } });
  const cOpp = controle.map((e, i) => [e, c[i]] as const).filter(([e]) => e.statut === 'validated'); const cNeg = controle.map((e, i) => [e, c[i]] as const).filter(([e]) => e.statut === 'dismissed');
  console.log(`passage ${p} — référence ${ok}/${reference.length} ; opportunités gardées ${oppsOk}/${opps.length} ; écarts : ${[...conf].map(([k, n]) => `${k} ×${n}`).join(' ; ') || 'aucun'}`);
  console.log(`            contrôle : opportunités validées gardées ${cOpp.filter(([, s]) => s === 'opportunite').length}/${cOpp.length} ; mails écartés non-opportunité classés hors « opportunité » ${cNeg.filter(([, s]) => s !== 'opportunite').length}/${cNeg.length}`);
  reference.forEach((e, i) => { if (r[i] !== e.categorie_ia) detail.push({ jeu: 'reference', passage: p, id: e.id, attendu: e.categorie_ia, obtenu: r[i], de: e['from_email'], sujet: e['subject'], corps: String(e['body_full'] ?? e['body_preview'] ?? '').slice(0, 3000) }); });
  controle.forEach((e, i) => { const faux = e.statut === 'validated' ? c[i] !== 'opportunite' : c[i] === 'opportunite'; if (faux) detail.push({ jeu: 'controle', passage: p, id: e.id, statut: e.statut, attendu: e.categorie_ia, obtenu: c[i], de: e['from_email'], sujet: e['subject'], corps: String(e['body_full'] ?? e['body_preview'] ?? '').slice(0, 3000) }); });
}
if (process.argv.includes('reserve')) {
  const { data: res } = await reel.from('emails_entrants').select(COLS).eq('source_boite', 'devis').eq('statut', 'validated').eq('categorie_ia', 'opportunite').not('id', 'in', `(${ids.join(',')})`).order('received_at', { ascending: false }).range(60, 119);
  const reserve = (res ?? []) as Cas[]; const s = await lot(reserve);
  reserve.forEach((e, i) => { if (s[i] !== 'opportunite') detail.push({ jeu: 'reserve', passage: 0, id: e.id, statut: e.statut, attendu: e.categorie_ia, obtenu: s[i], de: e['from_email'], sujet: e['subject'], corps: String(e['body_full'] ?? e['body_preview'] ?? '').slice(0, 3000) }); });
  console.log(`réserve — opportunités validées gardées ${s.filter((x) => x === 'opportunite').length}/${reserve.length}`);
}
console.log(`\n${secours} retombée(s) sur le secours (interdites).`);
await Bun.write('/tmp/banc-tri-devis-detail.json', JSON.stringify(detail, null, 1));
