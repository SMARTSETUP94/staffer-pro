// Page du banc fictif : fenêtre de confirmation, historique et règle du bandeau Fabrication réels ; données fictives.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Toaster } from '../../src/components/ui/sonner';
import { Button } from '../../src/components/ui/button';
import { DevisStatutBadge } from '../../src/components/devis/DevisStatutBadge';
import { RefuserDevisSigneDialog, HistoriqueStatutsDevis, useRefusSigneDisponible } from '../../src/components/devis/RefuserDevisSigne';
import { actionsStatutListe } from '../../src/lib/devis/actions-liste';
import { bandeauxDevisNonSignes, type DevisNonSigne } from '../../src/lib/devis/refus-signe';
import { STATUT_DEVIS_LABEL, type StatutDevisVisible } from '../../src/lib/devis/statuts';
import { post } from './banc-client';
import '../../src/styles.css';
type Devis = { id: string; numero: string; version: number; statut: StatutDevisVisible; pennylane: string | null };
type Chantier = { affaire_id: string; chantier: string; nom: string; phase: string; ca_signe: number; pieces: number; validations: number; devis: Devis[] | null };
const moi = new URLSearchParams(location.search).get('moi') ?? 'chargee';
function Fabrication({ affaireId, cle }: { affaireId: string; cle: string }) {
  const q = useQuery({ queryKey: ['non-signes', affaireId, cle], queryFn: () => post('rpc/fabrication_devis_non_signes_lire', { _affaire: affaireId }) as Promise<DevisNonSigne[]> });
  return <>{bandeauxDevisNonSignes([], q.data ?? []).map((b) => <p key={b.numero} className="border-l-4 border-warning bg-warning/10 p-3 text-sm text-warning">{b.texte}</p>)}</>;
}
function Banc() {
  const q = useQuery({ queryKey: ['etat'], queryFn: () => post('etat', {}) as Promise<Chantier[]> });
  const [ouvert, setOuvert] = useState<Devis | null>(null);
  const [cree, setCree] = useState<string | null>(null);
  const cle = JSON.stringify(q.data ?? []);
  const premierSigne = q.data?.flatMap((c) => c.devis ?? []).find((d) => d.statut === 'signe');
  const refusDisponible = useRefusSigneDisponible(premierSigne?.id ?? '', !!premierSigne && moi !== 'autre');
  return <main className="mx-auto max-w-4xl space-y-4 p-4" data-refus-disponible={premierSigne ? String(refusDisponible) : 'verification'}>
    <p className="text-xs text-muted-foreground">BANC FICTIF · devis signé → refusé · connecté en « {moi} »</p>
    {cree && <p role="status" className="rounded-md border border-border p-2 text-sm">Nouvelle version ouverte : {q.data?.flatMap((c) => c.devis ?? []).find((d) => d.id === cree)?.numero ?? '…'}</p>}
    {q.data?.map((c) => <section key={c.affaire_id} aria-label={`Chantier ${c.chantier}`} className="space-y-2 rounded-md border border-border p-3">
      <h2 className="text-base font-semibold">{c.chantier} · {c.nom}</h2>
      <p className="text-sm" data-etat-chantier>Phase du chantier : <strong>{c.phase === 'signe' ? 'Signé' : c.phase}</strong> · Chiffre signé : <strong>{c.ca_signe.toLocaleString('fr-FR')} € HT</strong></p>
      <p className="text-xs text-muted-foreground">Fabrication : {c.pieces} pièces · {c.validations} validation(s) atelier</p>
      {moi === 'admin' && <Fabrication affaireId={c.affaire_id} cle={cle} />}
      {(c.devis ?? []).map((d) => <div key={d.id} data-devis={d.numero} className="space-y-2 border-t border-border pt-2">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:flex sm:flex-wrap">
          <span className="min-w-0 truncate text-sm font-medium">{d.numero} · R{d.version}{d.pennylane ? ` · Pennylane ${d.pennylane}` : ''}</span>
          <DevisStatutBadge statut={d.statut} label={STATUT_DEVIS_LABEL[d.statut]} />
          {actionsStatutListe(d.statut, true, moi !== 'autre', null, null, refusDisponible).includes('refuse_signe') &&
            <Button size="sm" variant="outline" className="col-span-2 text-destructive sm:col-span-1" onClick={() => setOuvert(d)}>Refusé (après signature)…</Button>}
        </div>
        <HistoriqueStatutsDevis devisId={d.id} statut={d.statut} />
      </div>)}
    </section>)}
    {ouvert && <RefuserDevisSigneDialog devisId={ouvert.id} numero={ouvert.numero} open onOpenChange={(o) => { if (!o) setOuvert(null); }}
      onDone={async ({ nouvelleVersionId }) => { setCree(nouvelleVersionId); await q.refetch(); }} />}
  </main>;
}
const root = document.getElementById('root'); if (!root) throw new Error('Racine absente');
createRoot(root).render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Banc /><Toaster /></QueryClientProvider>);
