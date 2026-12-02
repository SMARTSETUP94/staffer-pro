// Page du banc fictif « devis séparés » : liste réelle « Devis de l'affaire », totaux, fenêtre « Nouveau devis séparé… » et mention de l'éditeur ; données 100 % fictives.
// La signature se fait par un bouton propre au banc, qui appelle la fonction réelle de signature (le menu de signature réel lit l'affaire, absente de ce banc).
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import { Toaster } from '../../src/components/ui/sonner';
import { DevisAffaireListe, type LigneDevisAffaire } from '../../src/components/devis/DevisAffaireListe';
import { MentionDevisSepare } from '../../src/components/devis/DevisSepares';
import { HistoriqueStatutsDevis } from '../../src/components/devis/RefuserDevisSigne';
import { post } from './banc-client';
import '../../src/styles.css';
const q0 = new URLSearchParams(location.search);
const moi = q0.get('moi') ?? 'chargee';
const AFFAIRES: Record<string, { id: string; titre: string }> = {
  '9909': { id: '00000000-0000-0000-0000-0000000aff09', titre: '9909 · Opportunité fictive 9' },
  '6001': { id: '00000000-0000-0000-0000-0000000aff01', titre: '6001 · Chantier fictif 1' },
};
const affaire = AFFAIRES[q0.get('affaire') ?? '9909'] ?? AFFAIRES['9909']!;
function Banc() {
  const [ouvert, setOuvert] = useState<string | null>(null);
  const q = useQuery({ queryKey: ['devis-staffing-liste', affaire.id], queryFn: () => post('rpc/devis_lister', { _affaire_id: affaire.id }) as Promise<LigneDevisAffaire[]> });
  const lignes = q.data ?? [];
  const ouvertDevis = lignes.find((l) => l.id === ouvert);
  const signer = async (id: string) => { await post('rpc/devis_signer_version', { _devis_id: id, _date: new Date().toISOString().slice(0, 10) }); await q.refetch(); };
  return <main className="mx-auto max-w-5xl space-y-4 p-4">
    <p className="text-xs text-muted-foreground">BANC FICTIF · devis séparés · connecté en « {moi} »</p>
    <h1 className="text-base font-semibold">{affaire.titre}</h1>
    <DevisAffaireListe affaireId={affaire.id} lignes={lignes} canWrite={moi !== 'autre'} deplacement={false}
      onOuvrir={setOuvert} onNouveau={() => undefined} onRecharger={() => q.refetch()} />
    {ouvertDevis && <section aria-label="Devis ouvert" className="space-y-2 rounded-md border border-border p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-mono font-bold">{ouvertDevis.numero}</span><MentionDevisSepare devisId={ouvertDevis.id} /></div>
      {(ouvertDevis.statut_redaction === 'valide' || ouvertDevis.statut_redaction === 'transfere') && <button type="button" className="rounded border border-border px-2 py-1 text-xs" onClick={() => void signer(ouvertDevis.id)}>Banc : signer {ouvertDevis.numero}</button>}
      <HistoriqueStatutsDevis devisId={ouvertDevis.id} statut={JSON.stringify(lignes)} />
    </section>}
  </main>;
}
const racine = createRootRoute({ component: Banc, notFoundComponent: Banc });
const router = createRouter({ routeTree: racine, history: createMemoryHistory({ initialEntries: ['/'] }) });
const root = document.getElementById('root'); if (!root) throw new Error('Racine absente');
createRoot(root).render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RouterProvider router={router} /><Toaster /></QueryClientProvider>);
