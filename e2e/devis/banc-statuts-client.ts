// Banc fictif « statuts des devis » : remplace, uniquement dans ce serveur local, le client de base (fonctions + lecture de la table devis).
import { post } from './banc-client';
type Ligne = Record<string, unknown>;
class Lecture implements PromiseLike<{ data: Ligne[] | null; error: { message: string; code?: string } | null }> {
  private ids: string[] | null = null; private filtres: ((l: Ligne) => boolean)[] = []; private max = 200; private un = false;
  constructor(private table: string, private colonnes: string) {}
  in(c: string, v: string[]) { if (c === 'id') this.ids = v; else this.filtres.push((l) => v.includes(String(l[c]))); return this; }
  eq(c: string, v: unknown) { if (c === 'id') this.ids = [String(v)]; else this.filtres.push((l) => l[c] === v); return this; }
  not(c: string, _o: string, _v: null) { this.filtres.push((l) => l[c] != null); return this; }
  limit(n: number) { this.max = n; return this; }
  maybeSingle() { this.un = true; return this; }
  then<A, B>(ok?: ((v: { data: any; error: any }) => A | PromiseLike<A>) | null, ko?: ((e: unknown) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    const p = post(`table/${this.table}`, { ids: this.ids, colonnes: this.colonnes })
      .then((rows: Ligne[]) => { const r = rows.filter((l) => this.filtres.every((f) => f(l))).slice(0, this.max); return { data: this.un ? r[0] ?? null : r, error: null }; })
      .catch((e: Error & { code?: string }) => ({ data: null, error: { message: e.message, code: e.code } }));
    return p.then(ok, ko);
  }
}
export const supabase = {
  rpc: async (name: string, args?: unknown) => { try { return { data: await post(`rpc/${name}`, args), error: null }; } catch (e) { return { data: null, error: { message: e instanceof Error ? e.message : 'Refusé', code: (e as { code?: string }).code } }; } },
  from: (table: string) => ({ select: (colonnes: string) => new Lecture(table, colonnes) }),
};
