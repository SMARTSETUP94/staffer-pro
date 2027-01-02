export function messageReleve(r:{ok:boolean;deja_fait:boolean;nouveaux:number;soucis:number}) {
 const titre=!r.ok ? 'Le relevé est indisponible' : r.deja_fait ? 'Déjà fait : un relevé est en cours ou vient de finir.' : r.nouveaux===0 ? 'Rien de nouveau' : `${r.nouveaux} nouveau${r.nouveaux===1?'':'x'} mail${r.nouveaux===1?'':'s'}`;
 return {titre,description:r.soucis>0?'Une partie du relevé n’a pas marché. Réessaie dans quelques minutes.':undefined};
}