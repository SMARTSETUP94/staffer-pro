import Papa from 'papaparse';
import type { Piece, Etat, Repere, AjoutPiece, Heures } from './contracts';
import { repereSchema, ajoutSchema } from './contracts';
export function extraireCodes(libelle:string):string[] {
 return [...new Set((libelle.match(/\b\d{1,4}[A-Za-z](?:-[A-Za-z]+)?\b/g)??[]))];
}
const norm=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
export function proposerRattachement(filename:string,pieces:Pick<Piece,'id'|'nom'|'code'>[]):{pieceId:string|null;raison:string;ambigu:boolean} {
 const base=norm(filename.replace(/\.[^.]+$/,''));
 const exact=pieces.filter(p=>p.code && new RegExp(`(^|[^a-z0-9])${norm(p.code).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}([^a-z0-9]|$)`).test(base));
 if(exact.length===1)return {pieceId:exact[0].id,raison:'Repère dans le nom du fichier',ambigu:false};
 if(exact.length>1)return {pieceId:null,raison:'Plusieurs repères possibles',ambigu:true};
 const stop=new Set(['plan','photo','objet','piece','module','pour','avec','dans','sans','niveau','image']);
 const words=(s:string)=>norm(s).split(/[^a-z0-9]+/).filter(w=>w.length>2&&!stop.has(w));
 const f=new Set(words(base));const scores=pieces.map(p=>({p,score:[...new Set(words(p.nom))].filter(w=>f.has(w)).length}));
 const max=Math.max(0,...scores.map(s=>s.score));const matches=scores.filter(s=>s.score===max&&max>0);
 return matches.length===1?{pieceId:matches[0].p.id,raison:'Nom de l’objet',ambigu:false}:{pieceId:null,raison:matches.length?'Correspondance ambiguë : à vérifier':'Chantier entier',ambigu:matches.length>1};
}
export function genererReperes(prefixe:string,debut:number,fin:number,largeur=2):Repere[] {
 if(!Number.isInteger(debut)||!Number.isInteger(fin)||debut<0||fin<debut||fin-debut>=500)throw new Error('Plage de 1 à 500 repères attendue');
 return Array.from({length:fin-debut+1},(_,i)=>repereSchema.parse({code:`${prefixe}${String(debut+i).padStart(largeur,'0')}`}));
}
export function verifierReperes(reperes:Repere[],quantite:number,codesOccupes:string[]=[]):string[] {
 const errors:string[]=[];
 if(!Number.isInteger(quantite)||quantite<1||quantite>500)errors.push('Quantité entière de 1 à 500 nécessaire');
 if(reperes.length!==quantite)errors.push(`${reperes.length} repères pour ${quantite} pièces attendues`);
 const seen=new Set<string>();const occupied=new Set(codesOccupes.map(c=>norm(c.trim())));
 for(const r of reperes){const k=norm(r.code.trim());if(!repereSchema.safeParse(r).success)errors.push('Repère invalide');if(seen.has(k))errors.push(`Code en double : ${r.code}`);if(occupied.has(k))errors.push(`Code déjà utilisé : ${r.code}`);seen.add(k);}
 return [...new Set(errors)];
}
export function lireListeTexte(texte:string):string[][] {
 const result=Papa.parse<string[]>(texte.trim(),{skipEmptyLines:'greedy',delimitersToGuess:['\t',';',',']});
 if(result.errors.some(e=>e.type==='Quotes'))throw new Error('Guillemets incomplets dans la liste');
 const rows=result.data.map(row=>row.map(v=>String(v).trim()));
 if(rows.length>501)throw new Error('Liste limitée à 500 lignes');
 return rows;
}
export function listeVersReperes(rows:string[][],colonnes=[0,1,2]):Repere[] {
 return rows.filter((r,i)=>!(i===0&&/^(rep[eè]re|code|reference|référence)$/i.test(r[colonnes[0]]??''))).map(r=>repereSchema.parse({code:r[colonnes[0]]??'',emplacement:r[colonnes[1]]??'',dimensions:r[colonnes[2]]??''}));
}
export function listeVersObjets(rows:string[][],metiers:AjoutPiece['metiers'],colonnes=[0,1,2]):AjoutPiece[] {
 return rows.filter((r,i)=>!(i===0&&/^(nom|objet|libell[eé]|designation|désignation)$/i.test(r[colonnes[0]]??'')&&/^(quantit[eé]|qt[eé]|qty)$/i.test(r[colonnes[1]]??''))).map(r=>ajoutSchema.parse({nom:r[colonnes[0]]??'',quantite:Number((r[colonnes[1]]??'1').replace(',','.'))|| (r[colonnes[1]]?.trim()?NaN:1),dimensions:r[colonnes[2]]??'',metiers}));
}
export function progressionGroupe(groupe:Piece,pieces:Piece[],etats:Etat[]) {
 const children=pieces.filter(p=>p.groupe_id===groupe.id);const done=children.filter(p=>{const mets=etats.filter(m=>m.piece_id===p.id);return mets.length>0&&mets.every(m=>m.statut==='termine');});
 return {total:children.reduce((a,p)=>a+p.quantite,0),terminees:done.reduce((a,p)=>a+p.quantite,0)};
}
export function heuresObjet(piece:Piece,heures:Heures|null,pieces:Piece[]):number {
 if(!heures)return 0;const ids=piece.est_groupe?new Set(pieces.filter(p=>p.groupe_id===piece.id).map(p=>p.id)):new Set([piece.id]);
 return heures.lignes.filter(h=>ids.has(h.piece_id)&&h.concerne&&!h.est_groupe).reduce((a,h)=>a+h.heures_prevues,0);
}
export function peutAnnuler(termineLe:string,auteur:string,acteur:string,now=Date.now()):boolean {return auteur===acteur&&now>=Date.parse(termineLe)&&now<=Date.parse(termineLe)+6000;}
export function resultatValidation(etat:Etat):{dejaTermine:boolean;par:string|null}{return {dejaTermine:etat.statut==='termine',par:etat.par};}
export function checkFichier(file:{name:string;size:number;type:string}):{extension:string;mime:string} {
 const extension=file.name.split('.').at(-1)?.toLowerCase()??'';
 const mimes:Record<string,string>={pdf:'application/pdf',jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp',heic:'image/heic',skp:'application/octet-stream',glb:'model/gltf-binary',gltf:'model/gltf+json',stl:'model/stl',obj:'model/obj',fbx:'application/octet-stream'};
 const mime=mimes[extension];if(!mime)throw new Error('PDF, image ou fichier 3D attendu');
 if(file.size<=0||file.size>10*1024*1024)throw new Error('Fichier limité à 10 Mo');
 if(file.type&&file.type!=='application/octet-stream'&&!['skp','glb','gltf','stl','obj','fbx'].includes(extension)&&file.type!==mime)throw new Error('Type de fichier incohérent');
 return {extension,mime};
}
export const formatHeures=(n:number)=>`${n.toLocaleString('fr-FR',{maximumFractionDigits:2})} h`;
const NOMS_METIERS:Record<number,string>={1:'Menuiserie',2:'Métallerie',3:'Peinture',4:'Numérique',5:'Tapisserie',9:'Impression UV'};
export const libelleMetier=(id:number)=>NOMS_METIERS[id]??'—';
export const bureauRoleAutorise=(roles:readonly string[],ecrans=false)=>!roles.includes('ecran_atelier')&&!roles.includes('atelier_metier')&&roles.some(r=>['admin','bureau_etude','commercial','chef_chantier',...(ecrans?['atelier_chef']:[])].includes(r));

/** Only explicit sales units are interpreted; material purchase units are not sales units. */
export function uniteVenteLibelle(nom:string):string {
 const value=norm(nom);
 if(/prix au (?:metre lineaire|ml)\b/.test(value))return 'ml';
 if(/prix au (?:m[²2]|metre carre)/.test(value))return 'm²';
 if(/prix au (?:m[³3]|metre cube)/.test(value))return 'm³';
 if(/prix (?:a l.heure|par heure)/.test(value))return 'h';
 if(/\bforfait\b/.test(value))return 'forfait';
 return 'u';
}
export function quantiteFabrication(quantite:number,unite:string):number {return ['u','ens','pce'].includes(unite.trim().toLowerCase())?quantite:1;}
export function nomRepere(nom:string,code:string|null|undefined):string {
 if(!code)return nom;
 let result=nom.replace(new RegExp(`^${code.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}\\s*[·–—-]?\\s*`,'i'),'');
 // Strip only a suffix made of codes; preserve prose, dimensions and single codes in a title.
 result=result.replace(/\s*[–—-]\s*\d{1,4}[A-Za-z](?:-[A-Za-z]+)?(?:\s*[,;…]\s*\d{1,4}[A-Za-z](?:-[A-Za-z]+)?)+(?:[.…]*)\s*$/,'');
 return result.trim();
}
export function dimensionsCompletes(value:string|null):string|null {return value&&/^\s*\d+(?:[.,]\d+)?\s*[×x]\s*\d+(?:[.,]\d+)?(?:\s*[×x]\s*\d+(?:[.,]\d+)?)?\s*(?:mm|cm|m)?\s*$/i.test(value)?value:null;}
export const EVENEMENTS_ATELIER=new Set(['termine','rouvert','signalement','signale']);
export const evenementAtelier=(evenement:string)=>EVENEMENTS_ATELIER.has(evenement);
export const libelleEvenement=(evenement:string)=>({modifie:'Modifié',metiers:'Métiers modifiés',document:'Document rattaché',signalement:'Signalé',traite:'Traité',affichage:'Affichage modifié',cree:'Créé',eclate:'Éclaté',termine:'Terminé',rouvert:'Rouvert',signale:'Signalé',annule:'Annulé',validation_annulee:'Annulé',supprime:'Supprimé',suppression_annulee:'Suppression annulée',regroupe:'Regroupé',duplique:'Dupliqué',photo:'Photo ajoutée',photo_ajoutee:'Photo ajoutée',piece_modifiee:'Modifié',metiers_modifies:'Métiers modifiés',signalement_traite:'Signalement traité',affichage_modifie:'Affichage modifié',document_rattache:'Document rattaché',reprise_erreur:'Reprise à vérifier'} as Record<string,string>)[evenement]??evenement.replaceAll('_',' ');
export function chantierAVenir(c:{date_montage:string|null;metiers:{total:number;terminees:number}[]},today:string):boolean {return Boolean(c.date_montage&&c.date_montage>=today)||c.metiers.some(m=>m.terminees<m.total);}
