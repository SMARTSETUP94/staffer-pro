// Page du banc fictif : composants réels (fenêtre d'affectation atelier, planning logistique, écran atelier), données fictives.
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { Toaster } from '../../src/components/ui/sonner';
import { PersonnesAtelier } from '../../src/components/planning-simple/PersonnesAtelier';
import { PlanningEquipes } from '../../src/components/logistique/PlanningEquipes';
import { PlanningEcran } from '../../src/components/atelier-ecran/PlanningEcran';
import { identiteAtelier, mentionChef, nomAtelier, nomsBarre, plagesAtelier, type PersonneAtelier, type PresenceAtelier } from '../../src/lib/atelier-personnes';
import { FILTRES_VIDES } from '../../src/lib/logistique/planning-semaine';
import type { ScreenPlanning } from '../../src/lib/fabrication/ecran-planning';
import { lireEcran, lirePersonnesAtelier } from './banc-client';
import '../../src/styles.css';
import '../../src/lib/fabrication/ecran.css';
const A = '00000000-0000-0000-0000-00000000000a';
const q = new URLSearchParams(location.search); const vue = q.get('vue') ?? 'atelier';
function Atelier() {
  const pq = useQuery({ queryKey: ['atelier'], queryFn: () => lirePersonnesAtelier({ data: {} }) as Promise<{ personnes: PersonneAtelier[]; presences: PresenceAtelier[] }> });
  const ps = pq.data?.presences ?? [], personnes = pq.data?.personnes ?? [];
  return <main className="mx-auto max-w-3xl space-y-4 p-4"><p className="text-xs text-muted-foreground">BANC FICTIF · Planning atelier</p>
    <section aria-label="Grille" className="space-y-1 rounded border border-border p-3 text-sm"><p className="font-semibold">Barre métier : REC-6064 · Menuiserie · {nomsBarre(ps, personnes)}</p>
      {[...new Set(ps.map(identiteAtelier))].map(id => { const p = personnes.find(p => p.id === id); return <p key={id} data-personne={p?.prenom}>{p ? nomAtelier(p) : ''} : {plagesAtelier(ps.filter(x => identiteAtelier(x) === id)).map(x => `${x.chefs ? '★ ' : ''}REC-6064 · Menuiserie · ${x.jours} j/h${x.chefs && x.chefs < x.jours ? ` · ${mentionChef(x.chefs, x.jours)}` : ''}`).join(' | ')}</p>; })}</section>
    <PersonnesAtelier affaire={A} metier={1} debut="2026-11-30" fin="2026-12-04" personnes={personnes} presences={ps} editable={q.get('lecture') !== '1'} onSaved={() => pq.refetch()} /></main>;
}
function Ecran() {
  const e = useQuery({ queryKey: ['ecran'], queryFn: () => lireEcran() as Promise<ScreenPlanning> });
  return <main className="atelier-ecran ae-planning-active ae-planning-tout"><header className="ae-header bg-metier-menuiserie"><div><h1>Menuiserie</h1><div className="ae-poste">BANC FICTIF</div></div></header><PlanningEcran planning={e.data} today="2026-11-30" metier={1} tout onToutChange={() => {}} loading={e.isPending} error={null} /></main>;
}
const root = document.getElementById('root'); if (!root) throw new Error('Racine absente');
createRoot(root).render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
  {vue === 'atelier' ? <Atelier /> : vue === 'ecran' ? <Ecran /> : <main className="mx-auto max-w-6xl space-y-3 p-4"><p className="text-xs text-muted-foreground">BANC FICTIF · Planning logistique</p><PlanningEquipes debut="2026-11-30" vue={vue === 'personnes' ? 'personnes' : 'equipes'} filtres={FILTRES_VIDES} alertes={[]} /></main>}
  <Toaster /></QueryClientProvider>);
