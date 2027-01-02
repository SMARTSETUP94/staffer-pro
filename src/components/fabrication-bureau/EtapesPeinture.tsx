import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { enregistrerEtapesPeinture, lireEtapesPeinture } from '@/lib/fabrication/teintes.functions';
import { ETAPES_MAX, type EtapePeinture } from '@/lib/fabrication/fiche-finition';
import { useAuth } from '@/lib/auth-context';

const CLE = ['fabrication-bureau', 'etapes-peinture'];
/** null : la base ne les connaît pas encore, ou ce compte ne les voit pas ; [] : rien n'est réglé. */
export function useEtapesPeinture(): EtapePeinture[] | null {
  const { user } = useAuth(); const lire = useServerFn(lireEtapesPeinture);
  return useQuery({ queryKey: [...CLE, user?.id], queryFn: () => lire(), staleTime: 60_000, retry: false }).data ?? null;
}
/** La clé d'une étape ne change jamais : c'est elle que les tablettes cochent. */
const nouvelle = (): EtapePeinture => ({ cle: crypto.randomUUID().replace(/-/g, '').slice(0, 10), t: '', x: '' });

/** Les étapes de la Peinture, dans l'ordre, pour toutes les pièces. Réglées par le chef d'atelier ou un administrateur. */
export function EtapesPeinture({ etapes }: { etapes: readonly EtapePeinture[] }) {
  const { user, roles } = useAuth(); const cache = useQueryClient(); const enregistrer = useServerFn(enregistrerEtapesPeinture); const modifiable = roles.some(r => r === 'admin' || r === 'atelier_chef');
  const [lignes, setLignes] = useState<EtapePeinture[]>([...etapes]); const [occupe, setOccupe] = useState(false); useEffect(() => { setLignes([...etapes]); }, [etapes]);
  const change = JSON.stringify(lignes) !== JSON.stringify(etapes); const vide = lignes.some(l => !l.t.trim());
  const modifier = (i: number, p: Partial<EtapePeinture>) => setLignes(l => l.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const deplacer = (i: number, de: number) => setLignes(l => { const r = [...l]; const [x] = r.splice(i, 1); if (x) r.splice(i + de, 0, x); return r; });
  async function garder() {
    setOccupe(true);
    try { cache.setQueryData([...CLE, user?.id], await enregistrer({ data: { etapes: lignes.map(l => ({ cle: l.cle, t: l.t.trim(), x: l.x.trim() })) } })); toast.success('Étapes enregistrées'); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Enregistrement impossible'); } finally { setOccupe(false); }
  }
  return <div className="max-w-3xl space-y-4"><p className="text-sm text-muted-foreground">Ces étapes s’affichent sur les tablettes de la Peinture, dans cet ordre, pour chaque pièce qui a des teintes. Chaque étape faite garde un prénom, jamais une heure. Liste vide : la tablette ne montre pas « Étapes ».</p>
    {lignes.length === 0 && <p className="border-y border-border py-8 text-center text-sm text-muted-foreground">Aucune étape réglée.</p>}
    <ol className="space-y-2">{lignes.map((l, i) => <li key={l.cle} className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card p-3"><span className="w-6 text-center font-semibold tabular-nums">{i + 1}</span>
      {modifiable ? <><Input className="min-w-40 flex-1" aria-label={`Étape ${i + 1}`} placeholder="Poncer et dépoussiérer" maxLength={80} value={l.t} onChange={e => modifier(i, { t: e.target.value })} /><Input className="min-w-40 flex-1" aria-label={`Précision de l’étape ${i + 1}`} placeholder="Précision, facultative" maxLength={160} value={l.x} onChange={e => modifier(i, { x: e.target.value })} />
        <span className="flex"><Button variant="ghost" size="icon" aria-label={`Monter l’étape ${i + 1}`} disabled={i === 0} onClick={() => deplacer(i, -1)}><ArrowUp /></Button><Button variant="ghost" size="icon" aria-label={`Descendre l’étape ${i + 1}`} disabled={i === lignes.length - 1} onClick={() => deplacer(i, 1)}><ArrowDown /></Button><Button variant="ghost" size="icon" aria-label={`Retirer l’étape ${i + 1}`} onClick={() => setLignes(x => x.filter((_, k) => k !== i))}><Trash2 /></Button></span></>
        : <p className="flex-1 text-sm"><strong>{l.t}</strong>{l.x && <span className="block text-xs text-muted-foreground">{l.x}</span>}</p>}</li>)}</ol>
    {modifiable ? <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={lignes.length >= ETAPES_MAX} onClick={() => setLignes(l => [...l, nouvelle()])}><Plus />Ajouter une étape</Button><Button disabled={!change || vide || occupe} onClick={() => void garder()}>Enregistrer</Button>{change && <Button variant="ghost" disabled={occupe} onClick={() => setLignes([...etapes])}>Annuler</Button>}</div> : <p className="text-xs text-muted-foreground">Réglées par le chef d’atelier ou un administrateur.</p>}
  </div>;
}
