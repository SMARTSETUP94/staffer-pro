// Page du banc fictif : la page « Qualité des données » réelle, alimentée par la base jetable (données inventées).
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { QualiteDonneesPage } from '../../src/components/admin/QualiteDonneesPage';
import '../../src/styles.css';
const root = document.getElementById('root'); if (!root) throw new Error('Racine absente');
createRoot(root).render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><p className="px-4 pt-3 text-xs text-muted-foreground">BANC FICTIF · Qualité des données</p><QualiteDonneesPage /></QueryClientProvider>);
