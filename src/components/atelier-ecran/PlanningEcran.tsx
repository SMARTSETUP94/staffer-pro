import { metierPlanning,metiersPlanning,type ScreenPlanning } from '@/lib/fabrication/ecran-planning';

export function PlanningEcran({planning,metier,today,loading,error}:{planning:ScreenPlanning|undefined;metier:number;today:string;loading:boolean;error:Error|null}) {
 if(loading)return <p role="status" className="ae-empty">Chargement du planning…</p>;
 if(error)return <p role="alert" className="ae-empty">Planning indisponible. Nouvelle lecture dans deux minutes.</p>;
 if(!planning)return null;
 const presences=planning.lignes.filter(p=>!p.absent);
 const absents=planning.lignes.filter(p=>p.absent&&p.date===today);
 const dateLabel=(date:string)=>new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'short',timeZone:'Europe/Paris'}).format(new Date(`${date}T12:00:00Z`));
 return <section className="ae-planning" aria-label="Planning des personnes atelier">
  {metiersPlanning(presences,metier).map(id=>{const trade=metierPlanning(id);return <section key={id} className={`ae-planning-metier ${id===metier?'ae-planning-prioritaire':''}`}>
   <h2><span className={`ae-metier-dot ${trade.fond}`}/>{trade.nom}</h2>
   <div className="ae-planning-days">{planning.jours.map(date=><section key={date} className="ae-planning-day"><h3>{dateLabel(date)}</h3><div className="ae-planning-halves">{(['AM','PM'] as const).map(slot=>{const rows=presences.filter(p=>p.metier_id===id&&p.date===date&&p.demi_journee===slot);return <div key={slot} className="ae-planning-half"><h4>{slot==='AM'?'Matin':'Après-midi'}</h4>{rows.map((p,i)=><div key={`${p.prenom}-${p.initiale}-${p.chantier_code}-${i}`} className="ae-planning-person"><strong>{p.prenom} {p.initiale?`${p.initiale}.`:''}</strong><span><b>{p.chantier_code}</b> · {p.chantier_nom}</span></div>)}{!rows.length&&<p className="ae-planning-empty">—</p>}</div>;})}</div></section>)}</div>
  </section>;})}
  {!presences.length&&<><div className="ae-planning-days">{planning.jours.map(d=><h3 key={d}>{dateLabel(d)}</h3>)}</div><p className="ae-empty">Aucune affectation atelier sur ces trois jours.</p></>}
  {absents.length>0&&<footer className="ae-planning-absents" aria-label="Absents du jour">{[...new Set(absents.map(p=>`${p.prenom} ${p.initiale?`${p.initiale}.`:''}`))].map(nom=><span key={nom}>{nom} · Absent</span>)}</footer>}
 </section>;
}