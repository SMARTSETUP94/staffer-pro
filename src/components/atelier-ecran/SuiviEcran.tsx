import { useState } from 'react';
import { Minus, Plus, User } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { nettoyerPrenom, PRENOM_MAX } from '@/lib/fabrication/ecran-suivi';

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

/** « Faits : 2 sur 4 » avec deux gros boutons. */
export function CompteFaits({ faits, total, inactif, onCompter }: { faits: number; total: number; inactif: boolean; onCompter: (faits: number) => void }) {
  return (
    <div className="ae-compte" role="group" aria-label="Pièces faites">
      <Button variant="outline" size="icon" aria-label="Une de moins" disabled={inactif || faits <= 0} onClick={() => onCompter(faits - 1)}><Minus /></Button>
      <p aria-live="polite">Faits : <b>{faits} sur {total}</b></p>
      <Button variant="outline" size="icon" aria-label="Une de plus" disabled={inactif || faits >= total} onClick={() => onCompter(faits + 1)}><Plus /></Button>
    </div>
  );
}
