import type { PlanningPresence,ScreenPlanning } from '../../src/lib/fabrication/ecran-planning';
export function planningQuarante():ScreenPlanning {
 const jours=['2026-11-30','2026-12-01','2026-12-02'];
 const noms=['Alice','Amadou','Anaïs','Antoine','Arthur','Baptiste','Bruno','Camille','Chloé','Clara','David','Dylan','Élodie','Émile','Emma','Enzo','Éric','Fatou','Gabriel','Hugo','Inès','Jade','Jules','Kevin','Laura','Léa','Louis','Lucas','Manon','Marie','Maxime','Mehdi','Nadia','Nicolas','Paul','Romain','Sarah','Sofia','Thomas','Yanis'];
 const metiers=[3,1,2,4,5];const codes=['6064','6067','6072','6058','6081','6090'];const titres=['Modules arrondis','Galerie des couleurs','Pavillon central','Scène modulable','Mobilier exposition','Décor événement'];
 const lignes:PlanningPresence[]=[];
 noms.forEach((prenom,index)=>jours.forEach((date,j)=>{
  const metier=metiers[Math.floor(index/8)]??3;
  for(const demi_journee of ['AM','PM'] as const){const absent=index>=37;const codeIndex=(Math.floor(index/3)+j+(index%4===0&&demi_journee==='PM'?1:0))%codes.length;
   lignes.push({date,demi_journee,prenom,initiale:String.fromCharCode(65+index%26),metier_id:metier,chantier_code:absent?'':codes[codeIndex]??'6064',chantier_nom:absent?'':titres[codeIndex]??'Projet',absent});
  }
 }));
 const premiere=lignes[0];
 if(premiere)lignes.push({...premiere,chantier_code:'6099',chantier_nom:'Salle Marseille The Ring'});
 return {jours,total:lignes.length,lignes};
}