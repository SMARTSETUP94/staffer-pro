// Page du banc fictif « dimensions des matériaux » : panneau d'objet de l'éditeur, fenêtre d'ajout et recherche réels ; données 100 % fictives.
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import { Toaster } from '../../src/components/ui/sonner';
import { ObjetPanel } from '../../src/components/devis/editeur/ObjetPanel';
import { useDevis, useDevisRpc, usePatchCache } from '../../src/components/devis/editeur/api';
import { STATUT_DEVIS_LABEL } from '../../src/lib/devis/statuts';
import { post } from './banc-client';
import '../../src/styles.css';
type Etat = { id: string; numero: string; statut_redaction: keyof typeof STATUT_DEVIS_LABEL; note_mcp: string | null; ligne_id: string };
const parametres = new URLSearchParams(location.search);
function Editeur({ etat }: { etat: Etat }) {
  const q = useDevis(etat.id); const call = useDevisRpc(etat.id); const patch = usePatchCache(etat.id);
  if (!q.data) return <p className="text-sm text-muted-foreground">Chargement…</p>;
  const ligne = q.data.lignes.find((l) => l.id === etat.ligne_id);
  if (!ligne) return <p>Objet fictif introuvable</p>;
  return <ObjetPanel data={q.data} ligne={ligne} montants={q.data.calcul.lignes} readOnly={q.data.devis.statut_redaction !== 'brouillon'} call={call} patch={patch} save={(_k, run) => void run()} onSelect={() => undefined} />;
}
function Banc() {
  const q = useQuery({ queryKey: ['banc-materiaux'], queryFn: () => post('etat-materiaux', {}) as Promise<Etat[]>, refetchInterval: 2000 });
  const voulu = parametres.get('devis') === 'envoye' ? 'transfere' : 'brouillon';
  const etat = (q.data ?? []).find((d) => d.statut_redaction === voulu);
  return <main className="mx-auto max-w-4xl space-y-4 p-3 sm:p-4">
    <p className="text-xs text-muted-foreground">BANC FICTIF · dimensions des matériaux · {parametres.get('fonction') === 'absente' ? 'base avant migration' : 'base après migration'}</p>
    {etat && <>
      <h1 className="text-base font-semibold">{etat.numero} · {STATUT_DEVIS_LABEL[etat.statut_redaction]}</h1>
      <section aria-label="Note du devis" className="whitespace-pre-wrap rounded-md border border-border p-3 text-xs">{etat.note_mcp ?? 'Aucune note'}</section>
      <section aria-label="Objet du devis" className="rounded-md border border-border p-3"><Editeur etat={etat} /></section>
    </>}
  </main>;
}
const racine = createRootRoute({ component: Banc, notFoundComponent: Banc });
const router = createRouter({ routeTree: racine, history: createMemoryHistory({ initialEntries: ['/'] }) });
const root = document.getElementById('root'); if (!root) throw new Error('Racine absente');
createRoot(root).render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RouterProvider router={router} /><Toaster /></QueryClientProvider>);
