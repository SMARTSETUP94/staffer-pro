// Page du banc fictif « export équipe » : fenêtre « Version équipe » réelle (Excel et PDF produits par le vrai code) ; données 100 % fictives.
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Toaster } from '../../src/components/ui/sonner';
import { Button } from '../../src/components/ui/button';
import { ExportEquipeDialog } from '../../src/components/devis/ExportEquipeDialog';
import { post } from './banc-client';
import '../../src/styles.css';
type Etat = { id: string; numero: string; statut_redaction: string };
function Banc() {
  const q = useQuery({ queryKey: ['banc-equipe'], queryFn: () => post('etat-materiaux', {}) as Promise<Etat[]> });
  const [ouvert, setOuvert] = useState(false);
  const devis = (q.data ?? []).find((d) => d.statut_redaction === 'brouillon');
  return <main className="mx-auto max-w-4xl space-y-4 p-3 sm:p-4">
    <p className="text-xs text-muted-foreground">BANC FICTIF · export équipe · fournitures par objet</p>
    {devis && <>
      <h1 className="text-base font-semibold">Devis {devis.numero}</h1>
      <Button onClick={() => setOuvert(true)}>Version équipe (PDF ou Excel)</Button>
      <ExportEquipeDialog devisId={devis.id} open={ouvert} onOpenChange={setOuvert} />
    </>}
  </main>;
}
const root = document.getElementById('root'); if (!root) throw new Error('Racine absente');
createRoot(root).render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}><Banc /><Toaster /></QueryClientProvider>);
