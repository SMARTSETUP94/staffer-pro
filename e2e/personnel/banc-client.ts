// Banc fictif « personnel » : remplace, uniquement dans ce serveur local, la fonction serveur, le client de base et les droits.
const role = new URLSearchParams(location.search).get('role') ?? 'admin';
async function post(path: string, body: unknown) {
  const fd = body instanceof FormData;
  const r = await fetch(`/__p/${path}`, { method: 'POST', headers: { 'x-banc-role': role, ...(fd ? {} : { 'Content-Type': 'application/json' }) }, body: fd ? body : JSON.stringify(body ?? {}) });
  const dto = await r.json(); if (!r.ok) throw new Error(dto.error ?? 'Refusé'); return dto.result;
}
export const analyserClasseurPersonnel = (i: { data: FormData }) => post('fn/analyser', i.data);
type Res = { data: unknown; error: { message: string; code?: string } | null };
const sur = async (f: () => Promise<unknown>): Promise<Res> => { try { return { data: await f(), error: null }; } catch (e) { const message = e instanceof Error ? e.message : 'Refusé'; return { data: null, error: { message, code: /ACCES_REFUSE|CHAMPS_RESERVES/.test(message) ? '42501' : undefined } }; } };
function requete(table: string) {
  const q = { table, op: 'select' as 'select' | 'update', filtres: [] as unknown[], ordre: [] as unknown[], limite: undefined as number | undefined, unique: false, valeurs: undefined as unknown };
  const b: Record<string, unknown> = {
    select: () => b, update: (v: unknown) => { q.op = 'update'; q.valeurs = v; return b; }, insert: () => b, delete: () => b, upsert: () => b,
    eq: (col: string, val: unknown) => { q.filtres.push({ t: 'eq', col, val }); return b; },
    in: (col: string, val: unknown) => { q.filtres.push({ t: 'in', col, val }); return b; },
    lte: (col: string, val: unknown) => { q.filtres.push({ t: 'lte', col, val }); return b; },
    gt: (col: string, val: unknown) => { q.filtres.push({ t: 'gt', col, val }); return b; },
    not: (col: string) => { q.filtres.push({ t: 'non_nul', col }); return b; },
    is: () => b, neq: () => b, or: () => b, gte: () => b, lt: () => b, range: () => b,
    order: (col: string, o?: { ascending?: boolean }) => { q.ordre.push({ col, asc: o?.ascending !== false }); return b; },
    limit: (n: number) => { q.limite = n; return b; },
    maybeSingle: () => { q.unique = true; return b; }, single: () => { q.unique = true; return b; },
    then: (ok: (v: Res) => unknown, ko?: (e: unknown) => unknown) => sur(() => post('q', q)).then(ok, ko),
  };
  return b;
}
export const supabase = {
  rpc: (name: string, args?: unknown) => sur(() => post(`rpc/${name}`, args ?? {})),
  from: (table: string) => requete(table),
  auth: { getUser: async () => ({ data: { user: null } }), getSession: async () => ({ data: { session: null } }) },
  channel: () => ({ on: () => ({ subscribe: () => ({}) }), subscribe: () => ({}) }), removeChannel: () => {},
};
// Droits : l'admin a tout ; le chef d'équipe ne fait que gérer les fiches, sans les rémunérations.
const CAPS_CHEF = new Set(['employes.edit']);
export const useCapability = (cap: string) => role === 'admin' || (role === 'rh' ? cap !== 'section.admin' : CAPS_CHEF.has(cap));
export const useCapabilities = (caps: string[]) => Object.fromEntries(caps.map((c) => [c, useCapability(c)]));
export const useCapabilitiesSet = () => ({ data: new Set<string>(), isLoading: false });
export const useCapabilityScope = () => 'all';
export const requireCapability = async () => {};
