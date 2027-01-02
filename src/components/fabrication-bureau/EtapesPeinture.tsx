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
import { useCarnetPret } from '@/components/carnet/bureau';
import { enregistrerSechages, lireSechages } from '@/lib/carnet/carnet.functions';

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
  // « Attendre … heures avant la suite » (lot 2.32) : absent tant que la base ne le connaît pas.
  const pret = useCarnetPret(true); const lire = useServerFn(lireSechages); const ecrireDurees = useServerFn(enregistrerSechages);
  const durees = useQuery({ queryKey: [...CLE, 'sechages', user?.id], enabled: pret, queryFn: () => lire(), retry: false, staleTime: 60_000 });
  const [saisies, setSaisies] = useState<Record<string, string>>({});
  useEffect(() => { setSaisies(Object.fromEntries(Object.entries(durees.data ?? {}).map(([k, v]) => [k, String(v).replace('.', ',')]))); }, [durees.data]);
  const avecDurees = pret && Boolean(durees.data);
  const valeur = (cle: string) => { const t = (saisies[cle] ?? '').trim().replace(',', '.'); return t ? Number(t) : null; };
  const dureesFausses = avecDurees && lignes.some(l => { const v = valeur(l.cle); return v !== null && !(v > 0 && v <= 720); });
  const dureesChangees = avecDurees && lignes.some(l => valeur(l.cle) !== (durees.data?.[l.cle] ?? null));
  const change = JSON.stringify(lignes) !== JSON.stringify(etapes) || dureesChangees; const vide = lignes.some(l => !l.t.trim());
  const modifier = (i: number, p: Partial<EtapePeinture>) => setLignes(l => l.map((x, k) => (k === i ? { ...x, ...p } : x)));
  const deplacer = (i: number, de: number) => setLignes(l => { const r = [...l]; const [x] = r.splice(i, 1); if (x) r.splice(i + de, 0, x); return r; });
  async function garder() {
    setOccupe(true);
    try {
      cache.setQueryData([...CLE, user?.id], await enregistrer({ data: { etapes: lignes.map(l => ({ cle: l.cle, t: l.t.trim(), x: l.x.trim() })) } }));
      if (avecDurees) cache.setQueryData([...CLE, 'sechages', user?.id], await ecrireDurees({ data: { sechages: Object.fromEntries(lignes.map(l => [l.cle, valeur(l.cle)])) } }));
      toast.success('Étapes enregistrées');
    }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Enregistrement impossible'); } finally { setOccupe(false); }
  }
  return <div className="max-w-3xl space-y-4"><p className="text-sm text-muted-foreground">Ces étapes s’affichent sur les tablettes de la Peinture, dans cet ordre, pour chaque pièce qui a des teintes. Chaque étape faite garde un prénom, jamais une heure. Liste vide : la tablette ne montre pas « Étapes ».</p>
    {lignes.length === 0 && <p className="border-y border-border py-8 text-center text-sm text-muted-foreground">Aucune étape réglée.</p>}
    <ol className="space-y-2">{lignes.map((l, i) => <li key={l.cle} className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card p-3"><span className="w-6 text-center font-semibold tabular-nums">{i + 1}</span>
      {modifiable ? <><Input className="min-w-40 flex-1" aria-label={`Étape ${i + 1}`} placeholder="Poncer et dépoussiérer" maxLength={80} value={l.t} onChange={e => modifier(i, { t: e.target.value })} /><Input className="min-w-40 flex-1" aria-label={`Précision de l’étape ${i + 1}`} placeholder="Précision, facultative" maxLength={160} value={l.x} onChange={e => modifier(i, { x: e.target.value })} />
        {avecDurees && <label className="flex items-center gap-1.5 text-xs text-muted-foreground">Attendre<Input className="w-20 text-right" inputMode="decimal" maxLength={6} aria-label={`Heures à attendre après l’étape ${i + 1}`} value={saisies[l.cle] ?? ''} onChange={e => setSaisies(s => ({ ...s, [l.cle]: e.target.value }))} />heures avant la suite</label>}
        <span className="flex"><Button variant="ghost" size="icon" aria-label={`Monter l’étape ${i + 1}`} disabled={i === 0} onClick={() => deplacer(i, -1)}><ArrowUp /></Button><Button variant="ghost" size="icon" aria-label={`Descendre l’étape ${i + 1}`} disabled={i === lignes.length - 1} onClick={() => deplacer(i, 1)}><ArrowDown /></Button><Button variant="ghost" size="icon" aria-label={`Retirer l’étape ${i + 1}`} onClick={() => setLignes(x => x.filter((_, k) => k !== i))}><Trash2 /></Button></span></>
        : <p className="flex-1 text-sm"><strong>{l.t}</strong>{l.x && <span className="block text-xs text-muted-foreground">{l.x}</span>}{avecDurees && durees.data?.[l.cle] ? <span className="block text-xs text-muted-foreground">Attendre {String(durees.data[l.cle]).replace('.', ',')} heures avant la suite</span> : null}</p>}</li>)}</ol>
    {modifiable ? <div className="flex flex-wrap gap-2"><Button variant="outline" disabled={lignes.length >= ETAPES_MAX} onClick={() => setLignes(l => [...l, nouvelle()])}><Plus />Ajouter une étape</Button><Button disabled={!change || vide || dureesFausses || occupe} onClick={() => void garder()}>Enregistrer</Button>{change && <Button variant="ghost" disabled={occupe} onClick={() => { setLignes([...etapes]); setSaisies(Object.fromEntries(Object.entries(durees.data ?? {}).map(([k, v]) => [k, String(v).replace('.', ',')]))); }}>Annuler</Button>}</div> : <p className="text-xs text-muted-foreground">Réglées par le chef d’atelier ou un administrateur.</p>}
  </div>;
}
