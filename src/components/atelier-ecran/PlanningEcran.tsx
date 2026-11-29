import { useEffect,useMemo,useRef,useState } from 'react';
import { ChevronLeft,ChevronRight,Pause,Play } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select,SelectContent,SelectItem,SelectTrigger,SelectValue } from '@/components/ui/select';
import { metierPlanning,type ScreenPlanning } from '@/lib/fabrication/ecran-planning';
import { blocsJour,compteJour,couleurChantier,paginerGrille,pageSuivante,personnesGrille,PLANNING_PAGE_MS,type PersonneGrille } from '@/lib/fabrication/ecran-planning-grille';

export function PlanningEcran({planning,metier,loading,error,tout,onToutChange}:{planning:ScreenPlanning|undefined;metier:number;loading:boolean;error:Error|null;tout:boolean;onToutChange:(tout:boolean)=>void}) {
 const [page,setPage]=useState(0);const [pause,setPause]=useState(false);const [hauteur,setHauteur]=useState(320);const [mobile,setMobile]=useState(false);const [jourMobile,setJourMobile]=useState('');
 const body=useRef<HTMLDivElement>(null);
 const personnes=useMemo(()=>personnesGrille(planning?.lignes??[],metier,tout),[planning,metier,tout]);
 const pages=useMemo(()=>paginerGrille(personnes,hauteur,tout),[personnes,hauteur,tout]);
 const current=Math.min(page,pages.length-1);const lignes=pages[current]??[];
 useEffect(()=>{setPage(0);},[metier,tout]);
 useEffect(()=>{const el=body.current;if(!el)return;const observer=new ResizeObserver(entries=>{const entry=entries[0];if(entry)setHauteur(entry.contentRect.height);});observer.observe(el);return()=>observer.disconnect();},[loading,error,Boolean(planning)]);
 useEffect(()=>{const query=window.matchMedia('(max-width:700px)');const change=()=>setMobile(query.matches);change();query.addEventListener('change',change);return()=>query.removeEventListener('change',change);},[]);
 useEffect(()=>{if(pause||pages.length<2)return;const timer=setInterval(()=>setPage(p=>pageSuivante(p,pages.length,false)),PLANNING_PAGE_MS);return()=>clearInterval(timer);},[pause,pages.length]);
 const dates=planning?.jours??[];const selected=dates.includes(jourMobile)?jourMobile:dates[0];const jours=mobile?dates.filter(d=>d===selected):dates;
 const visibles=lignes.flatMap(l=>l.kind==='personne'?l.personne.lignes:[]);
 const legend=[...new Map(visibles.filter(p=>!p.absent&&jours.includes(p.date)).map(p=>[p.chantier_code,{code:p.chantier_code,nom:p.chantier_nom}])).values()].sort((a,b)=>a.code.localeCompare(b.code));
 const dateLabel=(date:string)=>new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'short',timeZone:'Europe/Paris'}).format(new Date(`${date}T12:00:00Z`));
 return <section className={`ae-planning ae-planning-grille ${mobile?'ae-planning-mobile':''}`} aria-label="Planning des personnes atelier" onPointerDownCapture={()=>setPause(true)} onKeyDownCapture={()=>setPause(true)}>
  <div className="ae-planning-controls"><h2>{tout?'Qui est où – Atelier':metierPlanning(metier).nom}</h2><Button variant={tout?'default':'outline'} aria-pressed={tout} onClick={()=>onToutChange(!tout)}>{tout?'Ce métier':'Tout l’atelier'}</Button>{mobile&&<Select value={selected??''} onValueChange={setJourMobile}><SelectTrigger aria-label="Jour du planning"><SelectValue/></SelectTrigger><SelectContent>{dates.map(d=><SelectItem key={d} value={d}>{dateLabel(d)}</SelectItem>)}</SelectContent></Select>}<div className="ae-pagination"><Button variant="ghost" size="icon" aria-label="Page précédente" disabled={pages.length<2} onClick={()=>setPage(p=>(p+pages.length-1)%pages.length)}><ChevronLeft/></Button><span aria-label="Page du planning">{current+1}/{pages.length}</span><Button variant="ghost" size="icon" aria-label="Page suivante" disabled={pages.length<2} onClick={()=>setPage(p=>pageSuivante(p,pages.length,false))}><ChevronRight/></Button><Button variant="outline" size="icon" disabled={pages.length<2} title={pause?'Reprendre le défilement automatique':'Suspendre le défilement automatique'} aria-label={pause?'Reprendre les pages automatiques':'Suspendre les pages automatiques'} onClick={()=>setPause(!pause)}>{pause?<Play/>:<Pause/>}</Button></div></div>
  {loading?<p role="status" className="ae-empty">Chargement du planning…</p>:error?<p role="alert" className="ae-empty">Planning indisponible. Nouvelle lecture dans deux minutes.</p>:<>
   <div className="ae-grille-head ae-grille-tracks"><div className="ae-grille-name-head">Personnes</div>{jours.map(date=>{const compte=compteJour(personnes.flatMap(p=>p.lignes),date);return <div key={date} className="ae-grille-day-head"><h3>{dateLabel(date)}</h3><p>{compte.presents} présents · {compte.absents} absents</p><div><span>Matin</span><span>Après-midi</span></div></div>;})}</div>
   <div className="ae-grille-body" ref={body}>{lignes.map((ligne,i)=>ligne.kind==='metier'?<h3 key={`metier-${i}`} className="ae-grille-metier"><span className={`ae-metier-dot ${metierPlanning(ligne.metier).fond}`}/>{metierPlanning(ligne.metier).nom}</h3>:<div key={ligne.personne.key} className="ae-grille-row ae-grille-tracks"><div className="ae-grille-name">{ligne.personne.prenom} {ligne.personne.initiale?`${ligne.personne.initiale}.`:''}</div>{jours.map(d=><JourPersonne key={d} date={d} personne={ligne.personne}/>)}</div>)}{!personnes.length&&<p className="ae-empty">Aucune personne affectée à ce métier.</p>}</div>
   <footer className="ae-grille-legend" aria-label="Légende des chantiers">{legend.map(p=><span key={p.code}><b className={couleurChantier(p.code)}>{p.code}</b><span>{p.nom}</span></span>)}{!legend.length&&<span>Aucun chantier sur cette page</span>}</footer>
  </>}
 </section>;
}
function JourPersonne({personne,date}:{personne:PersonneGrille;date:string}) {
 const {codes,absents,fusion}=blocsJour(personne,date);
 if(fusion){const code=codes[0]?.[0]??'';return <div className="ae-grille-day"><span className={`ae-grille-block ae-grille-full ${couleurChantier(code)}`}>{code}</span></div>;}
 return <div className="ae-grille-day">{codes.map((list,i)=><div key={i} className="ae-grille-slot">{absents[i]?<span className="ae-grille-absent">Absent</span>:list.length?list.map(code=><span key={code} className={`ae-grille-block ${couleurChantier(code)}`}>{code}</span>):<span className="ae-grille-vide">—</span>}</div>)}</div>;
}