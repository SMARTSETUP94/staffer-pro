import { createRoot } from 'react-dom/client';
import { QueryClient,QueryClientProvider } from '@tanstack/react-query';
import { AtelierEcran } from '../../src/components/atelier-ecran/AtelierEcran';
import { FabricationBureau } from '../../src/components/fabrication-bureau/FabricationBureau';
import { Toaster } from '../../src/components/ui/sonner';
import { useState } from 'react';
import { PlanningEcran } from '../../src/components/atelier-ecran/PlanningEcran';
import { planningQuarante } from './planning-40-fixture';
import '../../src/styles.css';
import '../../src/lib/fabrication/ecran.css';
const root=document.getElementById('root');if(!root)throw new Error('Racine absente');
const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}});
function PlanningQuarante(){const [tout,setTout]=useState(false);return <main className="atelier-ecran ae-planning-active"><header className="ae-header bg-metier-peinture"><div><h1>Peinture</h1><div className="ae-poste">SET UP · VITRY · RECETTE FICTIVE 40 PERSONNES</div></div><time>08:30</time></header><PlanningEcran planning={planningQuarante()} metier={3} tout={tout} onToutChange={setTout} loading={false} error={null}/></main>;}
createRoot(root).render(<QueryClientProvider client={queryClient}>{location.pathname==='/planning-40'?<PlanningQuarante/>:location.pathname==='/bureau'?<main className="mx-auto max-w-7xl p-8"><header className="mb-6 border-b border-border pb-4"><p className="text-xs text-muted-foreground">SET UP · RECETTE ISOLÉE — DONNÉES FICTIVES</p><h1 className="mt-2 text-2xl font-semibold">REC-6001 · Pavillon des formes</h1></header><FabricationBureau affaireId="00000000-0000-0000-0000-000000000010"/></main>:<AtelierEcran initialIdentity={null}/>}<Toaster/></QueryClientProvider>);