import type { BrouillonFil } from './types';
/** Un brouillon par compte, photos comprises. Aucun contenu du fil n'est mis en cache. */
async function base():Promise<IDBDatabase>{return new Promise((ok,non)=>{const r=indexedDB.open('staffing-fil-brouillons',1);r.onupgradeneeded=()=>r.result.createObjectStore('brouillons');r.onsuccess=()=>ok(r.result);r.onerror=()=>non(r.error);});}
async function geste<T>(qui:string,mode:IDBTransactionMode,faire:(s:IDBObjectStore)=>IDBRequest):Promise<T>{const db=await base();return new Promise((ok,non)=>{const t=db.transaction('brouillons',mode);const r=faire(t.objectStore('brouillons'));t.oncomplete=()=>{db.close();ok(r.result as T);};t.onerror=t.onabort=()=>{db.close();non(t.error);};});}
export const garderBrouillonFil=(qui:string,b:BrouillonFil)=>geste(qui,'readwrite',s=>s.put(b,qui));
export const lireBrouillonFil=(qui:string)=>geste<BrouillonFil|undefined>(qui,'readonly',s=>s.get(qui));
export const effacerBrouillonFil=(qui:string)=>geste(qui,'readwrite',s=>s.delete(qui));
