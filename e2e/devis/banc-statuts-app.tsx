// Page du banc fictif « statuts des devis » : menu de statut, pastilles, fenêtres et historique réels ; données 100 % fictives.
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import { Toaster } from '../../src/components/ui/sonner';
import { DevisStatutListe, type DevisLigneAction } from '../../src/components/devis/DevisActionsListe';
import { BadgeClaude, useDevisClaude } from '../../src/components/devis/RedactionClaude';
import { BadgeARelire, BadgesReferencesDevis, useInfosStatutDevis } from '../../src/components/devis/StatutsDevis';
import { HistoriqueStatutsDevis } from '../../src/components/devis/RefuserDevisSigne';
import { STATUTS_DEVIS_VISIBLES, STATUT_DEVIS_LABEL } from '../../src/lib/devis/statuts';
import { post } from './banc-client';
import '../../src/styles.css';
type Ligne = DevisLigneAction & { version: number; cree_par_mcp: boolean };
const moi = new URLSearchParams(location.search).get('moi') ?? 'chargee';
function Banc() {
  const q = useQuery({ queryKey: ['devis-staffing-global'], queryFn: () => post('etat-statuts', {}) as Promise<Ligne[]> });
  const ids = (q.data ?? []).map((d) => d.id);
  const claude = useDevisClaude(ids); const infos = useInfosStatutDevis(ids, (q.data ?? []).map((d) => `${d.statut_redaction}${d.numero_progbat ?? ""}`).join("|"));
  const cle = JSON.stringify(q.data ?? []);
  return <main className="mx-auto max-w-4xl space-y-4 p-4">
    <p className="text-xs text-muted-foreground">BANC FICTIF · statuts des devis · connecté en « {moi} »</p>
    <div aria-label="Filtre par statut" className="flex flex-wrap gap-1 text-xs">{STATUTS_DEVIS_VISIBLES.map((s) => <span key={s} className="rounded-full border border-border px-2 py-0.5">{STATUT_DEVIS_LABEL[s]}</span>)}</div>
    <h1 className="text-base font-semibold">9909 · Opportunité fictive 9</h1>
    {q.data?.map((d) => <section key={d.id} aria-label={`Devis ${d.numero}`} className="space-y-2 rounded-md border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 text-sm font-medium">{d.numero} <span className="text-xs text-muted-foreground">R{d.version}</span>{claude.data?.has(d.id) && <BadgeClaude />}{infos.data?.get(d.id)?.aRelire && <BadgeARelire />}</span>
        <div className="flex flex-wrap items-center gap-1"><DevisStatutListe row={d} /><BadgesReferencesDevis references={infos.data?.get(d.id)?.references ?? []} /></div>
        <span className="text-sm tabular-nums text-muted-foreground" data-montant>{d.net_ht == null ? '—' : `${d.net_ht.toLocaleString('fr-FR', { minimumFractionDigits: 2 })} € HT`}</span>
      </div>
      <HistoriqueStatutsDevis devisId={d.id} statut={cle} />
    </section>)}
  </main>;
}
const racine = createRootRoute({ component: Banc, notFoundComponent: Banc });
const router = createRouter({ routeTree: racine, history: createMemoryHistory({ initialEntries: ['/'] }) });
const root = document.getElementById('root'); if (!root) throw new Error('Racine absente');
createRoot(root).render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RouterProvider router={router} /><Toaster /></QueryClientProvider>);
