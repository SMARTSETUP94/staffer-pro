import type { PlanningPresence } from './ecran-planning';
export const PLANNING_PAGE_MS=15_000;
export const PLANNING_ROW_PX=32;
export type PersonneGrille={key:string;prenom:string;initiale:string;metier:number;lignes:PlanningPresence[]};
export type LigneGrille={kind:'metier';metier:number}|{kind:'personne';personne:PersonneGrille};
export const identiteGrille=(p:PlanningPresence)=>`${p.prenom}\u0000${p.initiale}`;
export function personnesGrille(lignes:readonly PlanningPresence[],metier:number,tout:boolean) {
 const map=new Map<string,PersonneGrille>();
 for(const p of lignes){if(p.absent||(!tout&&p.metier_id!==metier))continue;
  const key=`${p.metier_id}:${identiteGrille(p)}`;const person=map.get(key)??{key,prenom:p.prenom,initiale:p.initiale,metier:p.metier_id,lignes:[]};
  person.lignes.push(p);map.set(key,person);
 }
 return [...map.values()].sort((a,b)=>(a.metier===metier?0:1)-(b.metier===metier?0:1)||a.metier-b.metier||a.prenom.localeCompare(b.prenom,'fr')||a.initiale.localeCompare(b.initiale,'fr'));
}
export function compteJour(lignes:readonly PlanningPresence[],date:string) {
 const jour=lignes.filter(p=>p.date===date);
 return {presents:new Set(jour.filter(p=>!p.absent).map(identiteGrille)).size};
}
export function blocsJour(personne:PersonneGrille,date:string) {
 const codes=[...new Set(personne.lignes.filter(p=>p.date===date&&!p.absent&&p.chantier_code).map(p=>p.chantier_code))].sort();
 return codes.length>2?codes.slice(0,1).map(code=>({code,supplement:codes.length-1})):codes.map(code=>({code,supplement:0}));
}
export function legendeGrille(lignes:readonly LigneGrille[],jours:readonly string[]) {
 const noms=new Map<string,string>();
 for(const ligne of lignes){if(ligne.kind!=='personne')continue;
  for(const date of jours)for(const bloc of blocsJour(ligne.personne,date)){
   const source=ligne.personne.lignes.find(p=>!p.absent&&p.date===date&&p.chantier_code===bloc.code);
   if(source)noms.set(bloc.code,source.chantier_nom);
  }
 }
 return [...noms].map(([code,nom])=>({code,nom})).sort((a,b)=>a.code.localeCompare(b.code));
}
export function paginerGrille(personnes:readonly PersonneGrille[],hauteur:number,tout:boolean):LigneGrille[][] {
 const capacite=Math.max(tout?2:1,Math.floor(hauteur/PLANNING_ROW_PX));
 const pages:LigneGrille[][]=[];let page:LigneGrille[]=[];let dernier:number|undefined;
 for(const personne of personnes){
  const titre=tout&&dernier!==personne.metier;
  if(page.length+(titre?2:1)>capacite){pages.push(page);page=[];dernier=undefined;}
  if(tout&&dernier!==personne.metier)page.push({kind:'metier',metier:personne.metier});
  page.push({kind:'personne',personne});dernier=personne.metier;
 }
 if(page.length)pages.push(page);
 return pages.length?pages:[[]];
}
export function pageSuivante(page:number,total:number,pause:boolean) {return pause?page:(page+1)%Math.max(1,total);}
const BLOCK_COLORS=['ae-job-0','ae-job-1','ae-job-2','ae-job-3','ae-job-4','ae-job-5'] as const;
export function couleurChantier(code:string){let hash=0;for(const c of code)hash=(hash*31+c.charCodeAt(0))>>>0;return BLOCK_COLORS[hash%BLOCK_COLORS.length]??'ae-job-0';}