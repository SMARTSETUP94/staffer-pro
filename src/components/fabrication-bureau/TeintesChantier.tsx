import { lazy, Suspense, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { AlertTriangle, Check, FileText, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { choisirTeinte, lireTeintes } from '@/lib/fabrication/teintes.functions';
import { ecrireReference, nomTeinte, NUANCIERS, type Nuancier, type TeinteBureau } from '@/lib/fabrication/fiche-finition';
import { useAuth } from '@/lib/auth-context';
import { useCarnetPret } from '@/components/carnet/bureau';
import { lireTeintesChantier } from '@/lib/carnet/carnet.functions';
import type { ChantierTeintes, TeinteDuChantier } from '@/lib/carnet/regles';
const TeinteAuBureau = lazy(() => import('@/components/carnet/TeinteAuBureau').then(m => ({ default: m.TeinteAuBureau })));

const NOM_NUANCIER: Record<Nuancier, string> = { RAL: 'RAL', NCS: 'NCS', Pantone: 'Pantone', libre: 'Autre' };
const EXEMPLE: Record<Nuancier, string> = { RAL: '9005', NCS: 'S 0502-Y', Pantone: '2728 C', libre: 'Comme l’échantillon' };
const cle = (utilisateur: string | undefined, affaireId: string) => ['fabrication-bureau', 'teintes', utilisateur, affaireId];
/** Teintes à peindre du chantier. null : la base ne les connaît pas encore ; [] : rien à peindre. */
export function useTeintesChantier(affaireId: string): TeinteBureau[] | null {
  const { user } = useAuth(); const lire = useServerFn(lireTeintes);
  return useQuery({ queryKey: cle(user?.id, affaireId), queryFn: () => lire({ data: { affaireId } }), staleTime: 30_000, retry: false }).data ?? null;
}
export const aChoisir = (t: readonly TeinteBureau[]) => t.filter(x => !x.choisie && !x.decor).length;

function UneTeinte({ t, affaireId, modifiable, carnet, recharger }: { t: TeinteBureau; affaireId: string; modifiable: boolean; carnet: { chantier: ChantierTeintes; teinte: TeinteDuChantier } | null; recharger: () => Promise<unknown> }) {
  const { user } = useAuth(); const cache = useQueryClient(); const choisir = useServerFn(choisirTeinte);
  const [ouvert, setOuvert] = useState(false); const [nuancier, setNuancier] = useState<Nuancier>(t.choisie?.nuancier ?? 'RAL'); const [code, setCode] = useState(t.choisie?.code ?? ''); const [occupe, setOccupe] = useState(false);
  async function enregistrer(nouveau: string | null) {
    setOccupe(true);
    try { cache.setQueryData(cle(user?.id, affaireId), await choisir({ data: { affaireId, cle: t.cle, nuancier, code: nouveau } })); setOuvert(false); if (nouveau === null) setCode(''); toast.success(nouveau === null ? 'Retour à la référence du décor' : 'Référence enregistrée pour tout le chantier'); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Enregistrement impossible'); } finally { setOccupe(false); }
  }
  const saisie = modifiable && (ouvert || (!t.choisie && !t.decor)); const objets = t.objets.slice(0, 4).join(', ');
  return <li className="flex flex-wrap items-start gap-4 rounded-md border border-border bg-card p-4">
    <span className="h-14 w-14 shrink-0 rounded-md border border-border" style={{ background: t.ecran }} aria-hidden="true" />
    <div className="min-w-48 flex-1 text-sm"><p className="text-base font-semibold">{nomTeinte(t)}</p><p>{t.finition}, {t.m2.toLocaleString('fr-FR')} m²</p><p className="text-xs text-muted-foreground">{objets}{t.objets.length > 4 ? ` et ${t.objets.length - 4} autres` : ''}</p>{t.decor && <p className="mt-1 text-xs text-muted-foreground">Dans le décor : {ecrireReference(t.decor)}</p>}</div>
    <div className="w-full space-y-2 sm:w-96">
      {t.choisie ? <p className="flex items-center gap-2 text-sm"><Check className="h-4 w-4 text-success" /><strong className="text-base">{ecrireReference(t.choisie)}</strong><span className="text-muted-foreground">choisie par {t.choisie.par}</span></p>
        : t.decor ? <p className="text-sm">La tablette montre la référence du décor.</p> : <p className="flex items-center gap-2 text-sm text-warning"><AlertTriangle className="h-4 w-4" />Référence à choisir</p>}
      {saisie && <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); if (code.trim()) void enregistrer(code.trim()); }}>
        <div className="w-28"><Select value={nuancier} onValueChange={v => setNuancier(v as Nuancier)}><SelectTrigger aria-label="Nuancier"><SelectValue /></SelectTrigger><SelectContent>{NUANCIERS.map(n => <SelectItem key={n} value={n}>{NOM_NUANCIER[n]}</SelectItem>)}</SelectContent></Select></div>
        <Input className="min-w-32 flex-1" aria-label="Référence" placeholder={EXEMPLE[nuancier]} maxLength={60} value={code} onChange={e => setCode(e.target.value)} />
        <Button type="submit" disabled={occupe || !code.trim()}>Choisir</Button></form>}
      {modifiable && <div className="flex flex-wrap gap-2">{!saisie && <Button variant="outline" size="sm" onClick={() => setOuvert(true)}>{t.choisie ? 'Changer' : 'Choisir une autre référence'}</Button>}{t.choisie && <Button variant="ghost" size="sm" disabled={occupe} onClick={() => void enregistrer(null)}><RotateCcw />{t.decor ? 'Revenir au décor' : 'Effacer le choix'}</Button>}</div>}
    </div>
    {carnet && <Suspense fallback={null}><TeinteAuBureau chantier={carnet.chantier} teinte={carnet.teinte} recharger={recharger} /></Suspense>}
  </li>;
}

/** La référence choisie ici vaut pour tous les objets du chantier, et s'affiche sur les tablettes de la Peinture. */
export function TeintesChantier({ affaireId, teintes, modifiable }: { affaireId: string; teintes: readonly TeinteBureau[]; modifiable: boolean }) {
  // Le carnet et les échantillons (lot 2.32) : rien de plus tant que la base ne les connaît pas.
  const pret = useCarnetPret(true); const { user } = useAuth(); const lire = useServerFn(lireTeintesChantier);
  const chantier = useQuery({ queryKey: ['carnet-chantier', user?.id, affaireId, teintes.map(t => `${t.cle}:${t.choisie?.code ?? ''}`).join()], enabled: pret, queryFn: () => lire({ data: { affaireId } }), staleTime: 15_000, retry: false, placeholderData: a => a });
  const [fiche, setFiche] = useState(false);
  async function faireFiche(c: ChantierTeintes) {
    setFiche(true);
    try {
      const { blocsFiche, pdfTeintes, rangerFiche } = await import('@/lib/carnet/fiche-teintes');
      const titre = `Fiche des teintes — ${c.affaire.numero ?? ''}`.trim();
      await rangerFiche(affaireId, `${titre}.pdf`, await pdfTeintes(titre, [c.affaire.numero, c.affaire.nom].filter(Boolean).join(' · '), blocsFiche(c.teintes)));
      toast.success('Fiche rangée dans les documents du chantier');
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Fiche non créée'); } finally { setFiche(false); }
  }
  return <div className="space-y-4"><p className="text-sm text-muted-foreground">La référence choisie ici vaut pour tout le chantier et s’affiche sur les tablettes de la Peinture. La couleur de l’écran trompe : la vérifier sur le nuancier.</p>
    {chantier.data && teintes.length > 0 && <Button variant="outline" size="sm" disabled={fiche} onClick={() => void faireFiche(chantier.data!)}><FileText />{fiche ? 'Préparation…' : 'Faire la fiche des teintes'}</Button>}
    {teintes.length === 0 ? <p className="border-y border-border py-10 text-center text-sm text-muted-foreground">Rien à peindre sur ce chantier.</p> : <ul className="space-y-3">{teintes.map(t => { const teinte = chantier.data?.teintes.find(x => x.cle === t.cle); return <UneTeinte key={t.cle} t={t} affaireId={affaireId} modifiable={modifiable} carnet={chantier.data && teinte ? { chantier: chantier.data, teinte } : null} recharger={() => chantier.refetch()} />; })}</ul>}</div>;
}
