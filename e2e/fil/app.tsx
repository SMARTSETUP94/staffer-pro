import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient,QueryClientProvider } from '@tanstack/react-query';
import { Fil, SansPhoto } from '../../src/components/fil/Fil';
import { ReglagesFil } from '../../src/components/fil/ReglagesFil';
import { initialiser } from './stubs';
import '../../src/styles.css';
await initialiser();
function App(){const [vue,setVue]=useState('fil');return <QueryClientProvider client={client}><p className="p-3 text-sm">BANC FICTIF — aucun compte réel</p><nav className="flex gap-4 p-3"><button onClick={()=>setVue('fil')}>Le fil (banc)</button><button onClick={()=>setVue('reglages')}>Réglages (banc)</button><button onClick={()=>setVue('chantier')}>Chantier (banc)</button><button onClick={()=>setVue('client')}>Client (banc)</button></nav>{vue==='reglages'?<ReglagesFil/>:vue==='chantier'?<Fil affaire="00000000-0000-4000-8000-000000000011"/>:vue==='client'?<SansPhoto client="00000000-0000-4000-8000-000000000010"/>:<Fil/>}</QueryClientProvider>}
const client=new QueryClient({defaultOptions:{queries:{retry:false}}});createRoot(document.getElementById('root')!).render(<App/>);
