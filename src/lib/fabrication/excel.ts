import XLSX from 'xlsx-js-style';
import type { Historique } from './contracts';
import { libelleMetier,libelleEvenement } from './helpers';
export async function lireClasseur(file:File):Promise<{nom:string;lignes:string[][]}[]> {
 const book=XLSX.read(await file.arrayBuffer(),{type:'array',cellText:true});
 return book.SheetNames.map(nom=>({nom,lignes:XLSX.utils.sheet_to_json<string[]>(book.Sheets[nom],{header:1,raw:false,defval:''}).map(r=>r.map(String)).filter(r=>r.some(v=>v.trim()))}));
}
export function exporterHistorique(h:Historique):void {
 const rows=[['Date','Chantier','Objet / repère','Métier','Événement','Auteur','Motif'],...h.lignes.map(j=>[new Date(j.survenu_le).toLocaleString('fr-FR'),`${j.chantier_numero} ${j.chantier_nom}`,j.code_piece??j.nom_piece??'Chantier',j.metier_id?libelleMetier(j.metier_id):'—',libelleEvenement(j.evenement),j.acteur_libelle,j.motif??''])];
 const book=XLSX.utils.book_new();const sheet=XLSX.utils.aoa_to_sheet(rows);sheet['!cols']=[{wch:22},{wch:42},{wch:36},{wch:18},{wch:23},{wch:25},{wch:55}];sheet['!autofilter']={ref:`A1:G${rows.length}`};
 XLSX.utils.book_append_sheet(book,sheet,'Historique');XLSX.writeFile(book,`Fabrication-historique-${new Date().toISOString().slice(0,10)}.xlsx`);
}
