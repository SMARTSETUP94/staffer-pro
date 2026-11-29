// Banc fictif « chef du jour » : remplace, uniquement dans ce serveur local, les fonctions serveur et le client de base.
async function post(path: string, body: unknown) {
  const r = await fetch(`/__chef/${path}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  const dto = await r.json(); if (!r.ok) throw new Error(dto.error ?? 'Refusé'); return dto.result;
}
export const lirePersonnesAtelier = (i: { data: unknown }) => post('fn/lirePersonnesAtelier', i.data);
export const modifierPersonneAtelier = (i: { data: unknown }) => post('fn/modifierPersonneAtelier', i.data);
export const definirChefAtelier = (i: { data: unknown }) => post('fn/definirChefAtelier', i.data);
export const lireEcran = () => post('fn/ecran', {});
const vide = { data: null, error: null };
const chaine: Record<string, unknown> = new Proxy({}, { get: (_t, k) => k === 'then' ? (ok: (v: typeof vide) => unknown) => ok(vide) : () => chaine });
export const supabase = {
  rpc: async (name: string, args?: unknown) => { try { return { data: await post(`rpc/${name}`, args), error: null }; } catch (e) { return { data: null, error: { message: e instanceof Error ? e.message : 'Refusé' } }; } },
  from: () => chaine,
  auth: { getUser: async () => ({ data: { user: null } }) },
};
