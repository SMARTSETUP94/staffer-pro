import {addDays,diffDays,holidaysRange,isWorkingDay} from "@/lib/staffing/date-utils";
export type PersonneAtelier={id:string;prenom:string;nom:string;origine:"employe"|"dispos";actif:boolean};
export type PresenceAtelier={id:string;affaire_id:string;metier_id:number|null;date:string;employe_id:string|null;dispos_intervenant_id:string|null;badge_atelier:string|null;est_chef_jour?:boolean};
export const nomAtelier=(p:Pick<PersonneAtelier,"prenom"|"nom">)=>`${p.prenom} ${p.nom.slice(0,1)}.`.trim();
export const identiteAtelier=(p:PresenceAtelier)=>p.employe_id??p.dispos_intervenant_id??"";
export function joursAtelier(debut:string,fin:string,choisis?:string[]){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(debut)||!/^\d{4}-\d{2}-\d{2}$/.test(fin)||fin<debut||diffDays(debut,fin)>130)return [];
  const holidays=holidaysRange(Number(debut.slice(0,4)),Number(fin.slice(0,4)));
  const jours=choisis??Array.from({length:diffDays(debut,fin)+1},(_,i)=>addDays(debut,i));
  return [...new Set(jours)].filter(j=>j>=debut&&j<=fin&&isWorkingDay(j,holidays)).sort();
}
export function nomsBarre(presences:PresenceAtelier[],personnes:PersonneAtelier[]){
  const chef=(id:string)=>presences.some(x=>x.est_chef_jour&&identiteAtelier(x)===id);
  // Le chef du jour passe en tête pour rester visible même quand la liste est coupée à trois noms.
  const ids=[...new Set(presences.map(identiteAtelier))].sort((a,b)=>Number(chef(b))-Number(chef(a)));
  const noms=ids.map(id=>{const p=personnes.find(p=>p.id===id);return (chef(id)?"★ ":"")+(p?nomAtelier(p):"Personne");});
  return noms.slice(0,3).join(", ")+(noms.length>3?` · +${noms.length-3}`:"");
}
/** Des jours absents restent de vrais trous, jamais une fausse barre continue. */
export function plagesAtelier(presences:PresenceAtelier[]){
  const groupes=new Map<string,PresenceAtelier[]>();
  for(const p of presences){const key=`${identiteAtelier(p)}:${p.affaire_id}:${p.metier_id}:${p.badge_atelier??""}`;groupes.set(key,[...(groupes.get(key)??[]),p]);}
  const out:{presence:PresenceAtelier;debut:string;fin:string;jours:number;chefs:number}[]=[];
  for(const rows of groupes.values()){
    let current:typeof out[number]|undefined;
    for(const p of rows.sort((a,b)=>a.date.localeCompare(b.date))){
      const joint=current&&joursAtelier(addDays(current.fin,1),p.date).length===1;
      if(current&&joint){current.fin=p.date;current.jours++;current.chefs+=p.est_chef_jour?1:0;}
      else{current={presence:p,debut:p.date,fin:p.date,jours:1,chefs:p.est_chef_jour?1:0};out.push(current);}
    }
  }
  return out;
}
/** Jours où la personne est chef du jour à l'atelier sur ce chantier (un seul chef par chantier et par jour, tous métiers confondus). */
export function joursChefAtelier(presences:PresenceAtelier[],affaire:string,personne:string){
  return [...new Set(presences.filter(p=>p.est_chef_jour&&p.affaire_id===affaire&&identiteAtelier(p)===personne).map(p=>p.date))].sort();
}
/** Mention d'une barre : étoile seule si chef tous les jours, sinon le décompte. */
export const mentionChef=(chefs:number,jours:number)=>chefs<=0?"":chefs>=jours?"★ chef":`★ chef ${chefs}/${jours} j`;

/** « lun. 23/11 » : jour civil formaté à midi UTC, sans dépendre du fuseau du navigateur. */
export function libelleJourAtelier(jour: string) {
  const [, mois, numero] = jour.split("-");
  const nom = new Intl.DateTimeFormat("fr-FR", { weekday: "short", timeZone: "UTC" }).format(new Date(`${jour}T12:00:00Z`));
  return `${nom} ${numero}/${mois}`;
}
