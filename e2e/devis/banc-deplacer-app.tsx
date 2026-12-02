// Page du banc fictif « Déplacer un devis » : fenêtre, menu de ligne et historique réels ; données 100 % fictives.
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Toaster } from '../../src/components/ui/sonner';
import { DevisStatutBadge } from '../../src/components/devis/DevisStatutBadge';
import { DevisMenuDeplacer, HistoriqueDeplacementsDevis } from '../../src/components/devis/DeplacerDevis';
import { STATUT_DEVIS_LABEL, type StatutDevisVisible } from '../../src/lib/devis/statuts';
import { post } from './banc-client';
import '../../src/styles.css';
type Devis = { id: string; numero: string; version: number; statut: StatutDevisVisible; pennylane: string | null };
type Chantier = { affaire_id: string; chantier: string; nom: string; phase: string; archivee: boolean; ca_signe: number; pieces: number; validations: number; devis: Devis[] | null };
const moi = new URLSearchParams(location.search).get('moi') ?? 'chargee';
function Banc() {
  const q = useQuery({ queryKey: ['etat'], queryFn: () => post('etat', {}) as Promise<Chantier[]> });
  const cle = JSON.stringify(q.data ?? []);
  return <main className="mx-auto max-w-4xl space-y-4 p-4">
    <p className="text-xs text-muted-foreground">BANC FICTIF · déplacer un devis · connecté en « {moi} »</p>
    {q.data?.map((c) => <section key={c.affaire_id} aria-label={`Affaire ${c.chantier}`} className="space-y-2 rounded-md border border-border p-3">
      <h2 className="text-base font-semibold">{c.chantier} · {c.nom}</h2>
      <p className="text-sm" data-etat-affaire>{c.phase === 'signe' ? 'Chantier signé' : 'Opportunité'}{c.archivee ? ' · ARCHIVÉE' : ''} · Chiffre signé : <strong>{c.ca_signe.toLocaleString('fr-FR')} € HT</strong> · Fabrication : {c.pieces} pièces, {c.validations} validation(s)</p>
      {!(c.devis ?? []).length && <p className="text-sm text-muted-foreground">Aucun devis.</p>}
      {(c.devis ?? []).map((d) => <div key={d.id} data-devis={d.numero} className="space-y-2 border-t border-border pt-2">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2">
          <span className="min-w-0 truncate text-sm font-medium">{d.numero} · R{d.version}{d.pennylane ? ` · Pennylane ${d.pennylane}` : ''}</span>
          <DevisStatutBadge statut={d.statut} label={STATUT_DEVIS_LABEL[d.statut]} />
          <DevisMenuDeplacer devisId={d.id} numero={d.numero} onDone={async () => { await q.refetch(); }} />
        </div>
        <HistoriqueDeplacementsDevis devisId={d.id} cle={cle} />
      </div>)}
    </section>)}
  </main>;
}
const root = document.getElementById('root'); if (!root) throw new Error('Racine absente');
createRoot(root).render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Banc /><Toaster /></QueryClientProvider>);
