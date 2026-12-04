// Banc fictif « dimensions des matériaux » : remplace, uniquement dans ce serveur local, le client de base (fonctions seulement ; tables et fichiers vides).
import { post } from './banc-client';
const vide = () => { const r: Record<string, unknown> = { data: [], error: null }; const p: any = new Proxy(() => p, { get: (_t, k) => (k === 'then' ? (ok: (v: unknown) => unknown) => Promise.resolve(r).then(ok) : () => p), apply: () => p }); return p; };
export const supabase = {
  rpc: async (name: string, args?: unknown) => { try { return { data: await post(`rpc/${name}`, args), error: null }; } catch (e) { return { data: null, error: { message: e instanceof Error ? e.message : 'Refusé', code: (e as { code?: string }).code } }; } },
  from: (_table: string) => vide(),
  storage: { from: (_b: string) => ({ createSignedUrls: async () => ({ data: [], error: null }), upload: async () => ({ data: null, error: { message: 'Indisponible dans le banc' } }) }) },
};
