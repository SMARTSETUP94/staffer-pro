// Aliased only by the standalone test server; production imports never resolve here.
async function call(name: string, input?: {data:unknown}) {
  const response = await fetch(`/__recette/${name}`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input?.data ?? {})});
  const dto=await response.json(); if(!response.ok)throw new Error(dto.error ?? 'Recette refusée');return dto;
}
export const identifyScreen=()=>call('identifyScreen');
export const pairScreen=(input:{data:unknown})=>call('pairScreen',input);
export const readScreen=(input:{data:unknown})=>call('readScreen',input);
export const mutateScreen=(input:{data:unknown})=>call('mutateScreen',input);
export const readScreenEvents=(input:{data:unknown})=>call('readScreenEvents',input);
export const uploadScreenPhoto=()=>{throw new Error('Photo hors périmètre de ce banc');};
export const saveScreenDescription=(input:{data:unknown})=>call('saveScreenDescription',input);
export const lireFabrication=(input:{data:unknown})=>call('lireFabrication',input);
export const lireHeuresFabrication=(input:{data:unknown})=>call('lireHeuresFabrication',input);
export const lirePanneauFabrication=(input:{data:unknown})=>call('lirePanneauFabrication',input);
export const lireHistoriqueFabrication=(input:{data:unknown})=>call('lireHistoriqueFabrication',input);
export const modifierFabrication=(input:{data:unknown})=>call('modifierFabrication',input);
export const lireChantiersFabrication=()=>{throw new Error('Hors périmètre');};
export const lireDocumentsFabrication=()=>{throw new Error('Hors périmètre');};
export const deposerFichierFabrication=()=>{throw new Error('Hors périmètre');};
export const readScreenReglages=()=>call('readScreenReglages');
export const readScreenChaines=(input:{data:unknown})=>call('readScreenChaines',input);
export const readApercuChaines=(input:{data:unknown})=>call('readApercuChaines',input);
export const readScreenPlanning=(input:{data:unknown})=>call('readScreenPlanning',input);
export const readApercu=(input:{data:unknown})=>call('readApercu',input);
export const readApercuPlanning=(input:{data:unknown})=>call('readApercuPlanning',input);
export const openScreenLink=(input:{data:unknown})=>call('openScreenLink',input);
export const listScreenAccounts=()=>call('listScreenAccounts');
export const editScreenAccount=(input:{data:unknown})=>call('editScreenAccount',input);
export const readScreenTous=(input:{data:unknown})=>call('readScreenTous',input);
export const readApercuTous=(input:{data:unknown})=>call('readApercuTous',input);
export const readScreenSuivi=(input:{data:unknown})=>call('readScreenSuivi',input);
export const readApercuSuivi=(input:{data:unknown})=>call('readApercuSuivi',input);

export const readScreenFiche=(input:{data:unknown})=>call('readScreenFiche',input);
export const readScreenFicheContenu=(input:{data:unknown})=>call('readScreenFicheContenu',input);
export const readApercuFiche=(input:{data:unknown})=>call('readApercuFiche',input);
export const readApercuFicheContenu=(input:{data:unknown})=>call('readApercuFicheContenu',input);

export const lireTeintes=(input:{data:unknown})=>call('lireTeintes',input);
export const choisirTeinte=(input:{data:unknown})=>call('choisirTeinte',input);
export const lireEtapesPeinture=()=>call('lireEtapesPeinture');
export const enregistrerEtapesPeinture=(input:{data:unknown})=>call('enregistrerEtapesPeinture',input);
export const readScreenAtelier=(input:{data:unknown})=>call('readScreenAtelier',input);
export const readScreenAtelierContenu=(input:{data:unknown})=>call('readScreenAtelierContenu',input);
export const readApercuAtelier=(input:{data:unknown})=>call('readApercuAtelier',input);
export const readApercuAtelierContenu=(input:{data:unknown})=>call('readApercuAtelierContenu',input);
