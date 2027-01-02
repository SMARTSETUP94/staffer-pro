import { createRoot } from 'react-dom/client';
import { QueryClient,QueryClientProvider } from '@tanstack/react-query';
import { AtelierEcran } from '../../src/components/atelier-ecran/AtelierEcran';
import { FabricationBureau } from '../../src/components/fabrication-bureau/FabricationBureau';
import { Toaster } from '../../src/components/ui/sonner';
import { useEffect,useState } from 'react';
import { PlanningEcran } from '../../src/components/atelier-ecran/PlanningEcran';
import { planningFictif,type CasPlanning } from './planning-fictif-fixture';
import { ApercuEcrans } from '../../src/components/atelier-ecran/ApercuEcrans';
import { ecranApercu,cadreApercuRecherche } from '../../src/lib/fabrication/apercu';
import { ATELIER_METIERS } from '../../src/lib/fabrication/contracts';
import { ComptesEcran } from '../../src/components/atelier-ecran/ComptesEcran';
import { openScreenLink } from './isolated-client';
import { EtapesPeinture,useEtapesPeinture } from '../../src/components/fabrication-bureau/EtapesPeinture';
import { ObjetsEcran } from '../../src/components/atelier-ecran/ObjetsEcran';
import { tailleCartesSchema } from '../../src/lib/fabrication/ecran-objets-grille';
import type { ScreenPiece } from '../../src/lib/fabrication/ecran-contracts';
import { Button } from '../../src/components/ui/button';
import { createMemoryHistory,createRootRoute,createRouter,RouterProvider } from '@tanstack/react-router';
import { Route as RouteEcrans } from '../../src/routes/_app.ecrans-atelier';
import '../../src/styles.css';
import '../../src/lib/fabrication/ecran.css';
const root=document.getElementById('root');if(!root)throw new Error('Racine absente');
const queryClient=new QueryClient({defaultOptions:{queries:{retry:false}}});
function PlanningDemo(){const q=new URLSearchParams(location.search);const cas=(q.get('cas')??'lundi') as CasPlanning;const [tout,setTout]=useState(q.get('vue')!=='metier');const [now,setNow]=useState(new Date());const injecte=(window as unknown as {__PLANNING_LECTURE__?:ReturnType<typeof planningFictif>}).__PLANNING_LECTURE__;const data=injecte??planningFictif(cas);
 useEffect(()=>{const t=setInterval(()=>setNow(new Date()),1000);return()=>clearInterval(t);},[]);
 return <main className={`atelier-ecran ae-planning-active ${tout?'ae-planning-tout':''}`}><header className="ae-header bg-metier-menuiserie"><div><h1>Menuiserie</h1><div className="ae-poste">SET UP · VITRY · RECETTE FICTIVE</div></div><time>{now.toLocaleTimeString('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'})}</time></header><nav className="ae-view-tabs"><button>Objets</button><button>Planning</button></nav><PlanningEcran planning={data} today={data.today} metier={1} tout={tout} onToutChange={setTout} loading={false} error={null}/></main>;}
// Vue Objets réelle (ObjetsEcran) dans le cadre de l'écran, avec N pièces inventées : ?n=24&reperes=11&taille=automatique&faites=0
function ObjetsDemo(){const q=new URLSearchParams(location.search);const n=Number(q.get('n')??24);const reperes=Number(q.get('reperes')??0);const taille=tailleCartesSchema.catch('automatique').parse(q.get('taille'));
 const [pieces,setPieces]=useState<ScreenPiece[]>(()=>Array.from({length:n},(_,i)=>{const r=i<reperes;const code=r?`${String(i+2).padStart(2,'0')}A`:`${String(20+i).padStart(2,'0')}B`;const noms=['Socle central','Arche d’entrée','Panneau accueil','Présentoir bas','Cadre scénographique','Comptoir d’angle','Totem signalétique','Estrade modulaire'];
  return {id:`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`,code,nom:r?`${code} · Modules arrondis niveau 1`:`${code} · ${noms[i%noms.length]} ${Math.floor(i/noms.length)+1}`,quantite:i%5===0?2:1,emplacement:i%3===0?'Zone centrale':null,dimensions:'1200 × 800 × 240 mm',finition:i%2?'Laque satinée — vert sauge':'Blanc mat',ordre:i+1,statut:i<Number(q.get('faites')??0)?'termine':'a_faire',termine_le:null,par:i<Number(q.get('faites')??0)?'Menuiserie 1':null,prete:i%7!==3,precedent:null,attend_metier_ids:i%7===3?[2]:[]} as ScreenPiece;}));
 const [tout,setTout]=useState(q.get('tout')==='1');const [page,setPage]=useState(0);const [ouverte,setOuverte]=useState('');
 const faites=pieces.filter(p=>p.statut==='termine').length;
 return <main className="atelier-ecran"><header className="ae-header bg-metier-menuiserie"><div><h1>Menuiserie</h1><div className="ae-poste">SET UP · RECETTE FICTIVE</div></div><time>10:24</time></header>
  <nav className="ae-view-tabs" aria-label="Vue du poste"><Button aria-pressed>Objets</Button><Button variant="ghost">Planning</Button></nav>
  <div className="ae-toolbar"><h2>Chantiers</h2><span className="text-muted-foreground text-sm">REC-6001 · Pavillon des formes · fictif</span><span data-testid="fiche-ouverte" className="text-sm">{ouverte}</span><div className="ae-filter"><Button variant={!tout?'default':'ghost'} aria-pressed={!tout} onClick={()=>{setTout(false);setPage(0);}}>À faire</Button><Button variant={tout?'default':'ghost'} aria-pressed={tout} onClick={()=>{setTout(true);setPage(0);}}>Tout</Button></div></div>
  <div className="ae-layout"><aside className="ae-chantiers">{['REC-6001 · Pavillon des formes · fictif','REC-6002 · Vitrine fictive'].map((c,i)=><Button key={c} variant="ghost" className="ae-chantier" aria-pressed={i===0}><strong>{c}</strong><span className="ae-montage text-muted-foreground">Montage 03/12/2026</span><progress max={n||1} value={i?0:faites} className="ae-progress w-full"/><span className="ae-count">{i?'12 pièces · 0 terminées':`${n} pièces · ${faites} terminées`}</span></Button>)}</aside>
   <ObjetsEcran pieces={pieces} loading={false} affaire="demo" titre="Pavillon des formes · fictif" tout={tout} metier={1} reglage={taille} disabled={false} page={page} onPageChange={setPage} onOuvrir={id=>setOuverte(`Fiche ${pieces.find(p=>p.id===id)?.code}`)} onTerminer={id=>setPieces(l=>l.map(p=>p.id===id?{...p,statut:'termine',par:'Menuiserie 1'}:p))}/></div></main>;}
// Mêmes composants que les routes /apercu-ecrans et /apercu-ecran-cadre, sans routeur.
function PageApercu(){const [ecran,setEcran]=useState(()=>ecranApercu(new URLSearchParams(location.search).get('ecran')));return <ApercuEcrans ecran={ecran} onEcranChange={setEcran} cadreUrl={choix=>`/apercu-ecran-cadre?${new URLSearchParams(Object.entries(cadreApercuRecherche(choix)).map(([k,v])=>[k,String(v)])).toString()}`}/>;}
function CadreApercu(){const q=new URLSearchParams(location.search);const choix=ATELIER_METIERS.find(m=>m.id===Number(q.get('metier')));return choix?<AtelierEcran initialIdentity={null} apercu={{metier:choix.id,atelier:q.get('vue')==='atelier'}}/>:<p role="alert">Écran inconnu.</p>;}
// Même enchaînement que la route /atelier-ecran/l/$jeton : ouverture par lien puis écran, sans saisie.
function EcranParLien(){const [data,setData]=useState<{identity:Parameters<typeof AtelierEcran>[0]['initialIdentity'];vue:'poste'|'atelier';etat:string}|null>(null);
 useEffect(()=>{void openScreenLink({data:{jeton:location.pathname.slice('/atelier-ecran/l/'.length)}}).then(setData);},[]);
 if(!data)return <p>Ouverture…</p>;
 return <AtelierEcran key={data.identity?.poste_id??data.etat} initialIdentity={data.identity} initialVue={data.vue} message="Lien indisponible : il a été régénéré ou le poste est désactivé."/>;}
// L'onglet « Étapes de peinture » d'Écrans atelier, sans le routeur : rien tant que la base ne le connaît pas.
function PageEtapes(){const etapes=useEtapesPeinture();return <main className="mx-auto max-w-4xl p-4 sm:p-8"><h1 className="mb-4 text-2xl font-semibold">Écrans atelier</h1>{etapes===null?<p>Onglet absent</p>:<EtapesPeinture etapes={etapes}/>}</main>;}
// La vraie page « Écrans atelier », dans un routeur en mémoire (sans la garde d'accès ni le menu).
const pageEcrans=RouteEcrans.options.component;
const routeurEcrans=createRouter({routeTree:createRootRoute({component:pageEcrans}),history:createMemoryHistory()});
createRoot(root).render(<QueryClientProvider client={queryClient}>{location.pathname==='/ecrans-demo'?<RouterProvider router={routeurEcrans}/>:location.pathname==='/etapes-demo'?<PageEtapes/>:location.pathname==='/planning-demo'?<PlanningDemo/>:location.pathname==='/objets-demo'?<ObjetsDemo/>:location.pathname==='/bureau'?<main className="mx-auto max-w-7xl p-8"><header className="mb-6 border-b border-border pb-4"><p className="text-xs text-muted-foreground">SET UP · RECETTE ISOLÉE — DONNÉES FICTIVES</p><h1 className="mt-2 text-2xl font-semibold">REC-6001 · Pavillon des formes</h1></header><FabricationBureau affaireId="00000000-0000-0000-0000-000000000010"/></main>:location.pathname==='/apercu-ecrans'?<PageApercu/>:location.pathname==='/apercu-ecran-cadre'?<CadreApercu/>:location.pathname.startsWith('/atelier-ecran/l/')?<EcranParLien/>:location.pathname==='/comptes-ecran'?<ComptesEcran/>:<AtelierEcran initialIdentity={null}/>}<Toaster/></QueryClientProvider>);