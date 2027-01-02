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
// Lot 2.31 : visuels (et les demandes du lot 2.30, éteintes dans ce banc).
export const readScreenVisuels=(input?:{data:unknown})=>call('readScreenVisuels',input);
export const imprimerVisuel=(input?:{data:unknown})=>call('imprimerVisuel',input);
export const readApercuVisuels=(input?:{data:unknown})=>call('readApercuVisuels',input);
export const visuelsPrets=(input?:{data:unknown})=>call('visuelsPrets',input);
export const lireVisuels=(input?:{data:unknown})=>call('lireVisuels',input);
export const historiqueVisuels=(input?:{data:unknown})=>call('historiqueVisuels',input);
export const enregistrerVisuels=(input?:{data:unknown})=>call('enregistrerVisuels',input);
export const relierVisuel=(input?:{data:unknown})=>call('relierVisuel',input);
export const etatVisuel=(input?:{data:unknown})=>call('etatVisuel',input);
export const retirerVisuel=(input?:{data:unknown})=>call('retirerVisuel',input);
export const controlerVisuel=(input?:{data:unknown})=>call('controlerVisuel',input);
export const reglerLes=(input?:{data:unknown})=>call('reglerLes',input);
export const noterDemandeBat=(input?:{data:unknown})=>call('noterDemandeBat',input);
export const documentsPourVisuel=(input?:{data:unknown})=>call('documentsPourVisuel',input);
export const adresseFichierVisuel=(input?:{data:unknown})=>call('adresseFichierVisuel',input);
export const droitsLiens=(input?:{data:unknown})=>call('droitsLiens',input);
export const listeLiens=(input?:{data:unknown})=>call('listeLiens',input);
export const verifierFichiersLien=(input?:{data:unknown})=>call('verifierFichiersLien',input);
export const apercuLien=(input?:{data:unknown})=>call('apercuLien',input);
export const creerLien=(input?:{data:unknown})=>call('creerLien',input);
export const formulaireLien=(input?:{data:unknown})=>call('formulaireLien',input);
// Lot 2.32 : le carnet de teintes. Les photos partent en formulaire, comme vers les vraies fonctions.
async function formulaire(name: string, form: FormData) {
  const response = await fetch(`/__recette/${name}`, { method: 'POST', body: form });
  const dto = await response.json(); if (!response.ok) throw new Error(dto.error ?? 'Recette refusée'); return dto;
}
export const envoyerPhotoEcran = (input: { data: FormData }) => formulaire('envoyerPhotoEcran', input.data);
export const envoyerPhotoBureau = (input: { data: FormData }) => formulaire('envoyerPhotoBureau', input.data);
export const lireTeintesEcran = (input?: { data: unknown }) => call('lireTeintesEcran', input);
export const chercherCarnetEcran = (input?: { data: unknown }) => call('chercherCarnetEcran', input);
export const couleursCarnetEcran = () => call('couleursCarnetEcran');
export const caSecheEcran = () => call('caSecheEcran');
export const enregistrerFicheEcran = (input?: { data: unknown }) => call('enregistrerFicheEcran', input);
export const servirFicheEcran = (input?: { data: unknown }) => call('servirFicheEcran', input);
export const echantillonFaitEcran = (input?: { data: unknown }) => call('echantillonFaitEcran', input);
export const carnetPret = () => call('carnetPret');
export const chercherCarnet = (input?: { data: unknown }) => call('chercherCarnet', input);
export const lireFiche = (input?: { data: unknown }) => call('lireFiche', input);
export const couleursCarnet = () => call('couleursCarnet');
export const enregistrerFiche = (input?: { data: unknown }) => call('enregistrerFiche', input);
export const retirerFiche = (input?: { data: unknown }) => call('retirerFiche', input);
export const servirFiche = (input?: { data: unknown }) => call('servirFiche', input);
export const lireTeintesChantier = (input?: { data: unknown }) => call('lireTeintesChantier', input);
export const noterEchantillon = (input?: { data: unknown }) => call('noterEchantillon', input);
export const noterDemandeAccord = (input?: { data: unknown }) => call('noterDemandeAccord', input);
export const lireSechages = () => call('lireSechages');
export const enregistrerSechages = (input?: { data: unknown }) => call('enregistrerSechages', input);
export const retirerPhotoCarnet = (input?: { data: unknown }) => call('retirerPhotoCarnet', input);
