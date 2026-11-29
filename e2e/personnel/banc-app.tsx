// Page du banc fictif : composants réels (import et archivage, barème, fiche du personnel), données fictives.
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryHistory, createRootRoute, createRouter, RouterProvider } from '@tanstack/react-router';
import { Toaster } from '../../src/components/ui/sonner';
import { ImportPersonnel } from '../../src/components/personnel/ImportPersonnel';
import { BaremeCharges } from '../../src/components/personnel/BaremeCharges';
import { useMetiers } from '../../src/hooks/use-metiers';
import { Route as Fiches } from '../../src/routes/_app.employes';
import '../../src/styles.css';
const vue = new URLSearchParams(location.search).get('vue') ?? 'import';
function Import() { const { metiers } = useMetiers(); return <ImportPersonnel metiers={metiers} />; }
const PageFiches = Fiches.options.component as () => React.ReactNode;
function Vue() {
  return <main className="mx-auto max-w-5xl space-y-4 p-4"><p className="text-xs text-muted-foreground">BANC FICTIF · données inventées</p>
    {vue === 'import' ? <Import /> : vue === 'bareme' ? <BaremeCharges /> : <PageFiches />}</main>;
}
const router = createRouter({ routeTree: createRootRoute({ component: Vue }), history: createMemoryHistory({ initialEntries: ['/'] }) });
const root = document.getElementById('root'); if (!root) throw new Error('Racine absente');
createRoot(root).render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><RouterProvider router={router} /><Toaster /></QueryClientProvider>);
