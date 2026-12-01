import { useEffect,useRef,useState } from 'react';
import { ExternalLink,MonitorPlay } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ecranApercu,type EcranApercu } from '@/lib/fabrication/apercu';

const LARGEUR=1920,HAUTEUR=1080;
/** Cadre 16:9 : l'écran est rendu en 1920 × 1080 dans sa propre page, puis réduit à la largeur disponible. */
export function ApercuEcrans({ecran,onEcranChange,cadreUrl}:{ecran:EcranApercu;onEcranChange:(ecran:EcranApercu)=>void;cadreUrl:(ecran:EcranApercu)=>string}) {
 const cadre=useRef<HTMLDivElement>(null);const [largeur,setLargeur]=useState(0);
 useEffect(()=>{const el=cadre.current;if(!el)return;const mesurer=()=>setLargeur(el.clientWidth);mesurer();const observer=new ResizeObserver(mesurer);observer.observe(el);return()=>observer.disconnect();},[]);
 const echelle=largeur/LARGEUR;const url=cadreUrl(ecran);
 return <main className="min-w-0 space-y-4 p-4 md:p-6">
  <header className="flex items-start gap-3"><MonitorPlay className="mt-1 h-6 w-6 shrink-0 text-primary"/><div className="min-w-0"><h1 className="text-2xl font-semibold">Aperçu des écrans</h1><p className="mt-1 text-sm text-muted-foreground">Ce qu’affiche une tablette de l’atelier, sans en appairer une. Lecture seule : rien n’est validé ni enregistré depuis cette page.</p></div></header>
  {/* Deux écrans seulement : les métiers se choisissent par les onglets de l'écran lui-même, comme sur une tablette. */}
  <div className="sticky top-0 z-20 -mx-4 flex flex-wrap items-center gap-2 border-b border-border bg-background px-4 py-2 md:-mx-6 md:px-6">
   <div role="group" aria-label="Écran à afficher" className="flex w-full min-w-0 gap-1 rounded-md border border-border bg-muted p-1 sm:w-auto">
    {([{nom:'Écran des pièces',actif:!ecran.atelier,cible:ecran.atelier?ecranApercu(undefined):ecran},{nom:'Qui est où',actif:ecran.atelier,cible:ecranApercu('atelier')}] as const).map(c=><button key={c.nom} type="button" aria-pressed={c.actif} onClick={()=>{if(!c.actif)onEcranChange(c.cible);}} className={`min-h-11 min-w-0 flex-1 whitespace-nowrap rounded px-3 text-sm font-semibold sm:flex-none sm:text-base ${c.actif?'bg-background text-foreground shadow-xs':'text-muted-foreground hover:text-foreground'}`}>{c.nom}</button>)}
   </div>
   <Button asChild variant="outline" className="min-h-11 shrink-0 sm:ml-auto"><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink/>Ouvrir en grand</a></Button>
  </div>
  <div ref={cadre} className="relative w-full overflow-hidden rounded-md border border-border bg-muted" style={{height:largeur?Math.round(largeur*HAUTEUR/LARGEUR):undefined,aspectRatio:largeur?undefined:'16 / 9'}}>
   {largeur>0&&<iframe key={url} src={url} title={`Aperçu de l’écran ${ecran.nom}`} allow="fullscreen" className="absolute left-0 top-0 origin-top-left border-0" style={{width:LARGEUR,height:HAUTEUR,transform:`scale(${echelle})`}}/>}
  </div>
  <p className="text-xs text-muted-foreground">Cadre 16:9 à l’échelle d’un écran 1920 × 1080. Les données se relisent toutes les 30 secondes.</p>
 </main>;
}
