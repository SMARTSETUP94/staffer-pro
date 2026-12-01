// Banc fictif « devis signé → refusé » : remplace, uniquement dans ce serveur local, le client de base.
const parametres = new URLSearchParams(location.search);
const moi = parametres.get('moi') ?? 'chargee';
const fonction = parametres.get('fonction') ?? 'presente';
export async function post(path: string, body: unknown) {
  const r = await fetch(`/__devis/${path}?moi=${moi}&fonction=${fonction}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) });
  const dto = await r.json(); if (!r.ok) throw Object.assign(new Error(dto.error ?? 'Refusé'), { code: dto.code }); return dto.result;
}
export const supabase = {
  rpc: async (name: string, args?: unknown) => { try { return { data: await post(`rpc/${name}`, args), error: null }; } catch (e) { return { data: null, error: { message: e instanceof Error ? e.message : 'Refusé', code: (e as { code?: string }).code } }; } },
};
