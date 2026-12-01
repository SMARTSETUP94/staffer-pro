// Banc fictif « Qualité des données » : remplace, uniquement dans ce serveur local, la lecture admin, l'identité et les liens.
import type { ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
export function useQualite() {
  return useQuery({ queryKey: ['qualite-fictive'], queryFn: async () => { const r = await fetch('/__qualite'); if (!r.ok) throw new Error('Lecture fictive refusée'); return r.json(); } });
}
export function useAuth() { return { roles: ['admin'], user: { id: '00000000-0000-0000-0000-0000000000a1' } }; }
export function Link({ to, params, children, className }: { to: string; params?: Record<string, string>; children?: ReactNode; className?: string }) {
  return <a className={className} href={Object.entries(params ?? {}).reduce((u, [k, v]) => u.replace(`$${k}`, v), to)}>{children}</a>;
}
const refuse = async () => ({ data: null, error: { message: 'Écriture désactivée sur le banc' } });
export const supabase = { rpc: refuse };
export const repriseClassementPj = async () => { throw new Error('Désactivé sur le banc'); };
