import { useEffect, useImperativeHandle, useReducer, useRef, useState, type Ref } from 'react';
import { Minus, Plus, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { creerCompteur, nettoyerPrenom, PRENOM_MAX, type Compteur } from '@/lib/fabrication/ecran-suivi';

/** « Qui travaille ? » : les prénoms du planning du jour, ou un autre prénom. Aucun compte, aucun mot de passe. */
export function QuiTravaille({ ouvert, prenoms, actuel, onChoisir, onFermer }: {
  ouvert: boolean; prenoms: readonly string[]; actuel: string | null; onChoisir: (prenom: string | null) => void; onFermer: () => void;
}) {
  const [autre, setAutre] = useState('');
  const [refus, setRefus] = useState(false);
  const fermer = () => { setAutre(''); setRefus(false); onFermer(); };
  const choisir = (prenom: string | null) => { onChoisir(prenom); fermer(); };
  return (
    <Dialog open={ouvert} onOpenChange={o => { if (!o) fermer(); }}>
      <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto">
        <DialogHeader><DialogTitle className="text-2xl">Qui travaille ?</DialogTitle></DialogHeader>
        {prenoms.length > 0 && <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {prenoms.map(p => <Button key={p} variant={p === actuel ? 'default' : 'outline'} aria-pressed={p === actuel} className="h-16 text-xl" onClick={() => choisir(p)}>{p}</Button>)}
        </div>}
        <form className="flex items-end gap-3" onSubmit={e => { e.preventDefault(); const p = nettoyerPrenom(autre); if (p) choisir(p); else setRefus(true); }}>
          <label className="min-w-0 flex-1 text-base">Autre prénom
            <Input className="h-14 text-lg" value={autre} maxLength={PRENOM_MAX} autoComplete="off" autoCapitalize="words" onChange={e => { setAutre(e.target.value); setRefus(false); }} />
          </label>
          <Button type="submit" className="h-14 px-6 text-lg" disabled={!autre.trim()}>Valider</Button>
        </form>
        {refus && <p role="alert" className="text-destructive">Des lettres seulement.</p>}
        {actuel && <Button variant="ghost" className="h-14 text-lg" onClick={() => choisir(null)}>Ce n’est pas moi</Button>}
      </DialogContent>
    </Dialog>
  );
}
export function BoutonQui({ prenom, inactif, onOuvrir }: { prenom: string | null; inactif: boolean; onOuvrir: () => void }) {
  return (
    <button type="button" className="ae-qui" disabled={inactif} onClick={onOuvrir} aria-label={prenom ? `Qui travaille : ${prenom}` : 'Qui travaille ?'}>
      <User aria-hidden="true" /><span>{prenom ?? 'Qui travaille ?'}</span>
    </button>
  );
}

export type PoigneeCompte = Pick<Compteur, 'vider'>;
/**
 * « Faits 2 sur 4 » avec deux gros boutons (règles : creerCompteur). `vider` envoie ce qui reste avant « Terminer » ; fermer la
 * fiche l'envoie aussi. `lu` change à chaque relecture du suivi. `demander` : question à poser avant de compter.
 */
export function CompteFaits({ ref, faits, lu, total, inactif, onCompter, demander }: {
  ref?: Ref<PoigneeCompte>; faits: number; lu: number; total: number; inactif: boolean; onCompter: (ecart: number) => Promise<number | null>; demander?: (() => void) | undefined;
}) {
  const envoyer = useRef(onCompter); envoyer.current = onCompter;
  const [, redessiner] = useReducer((n: number) => n + 1, 0);
  const [compteur] = useState(() => creerCompteur(faits, total, ecart => envoyer.current(ecart), redessiner));
  useEffect(() => { compteur.relire(faits, total); }, [compteur, faits, total, lu]);
  useImperativeHandle(ref, () => ({ vider: compteur.vider }), [compteur]);
  useEffect(() => () => { void compteur.vider(); }, [compteur]);
  const nombre = compteur.lire();
  const toucher = (pas: 1 | -1) => { if (demander) demander(); else compteur.toucher(pas); };
  return (
    <div className="ae-compte" role="group" aria-label="Pièces faites">
      <Button variant="outline" size="icon" aria-label="Une de moins" disabled={inactif || nombre <= 0} onClick={() => toucher(-1)}><Minus /></Button>
      <p aria-live="polite"><span>Faits</span> <b>{nombre} sur {total}</b></p>
      <Button variant="outline" size="icon" aria-label="Une de plus" disabled={inactif || nombre >= total} onClick={() => toucher(1)}><Plus /></Button>
    </div>
  );
}
