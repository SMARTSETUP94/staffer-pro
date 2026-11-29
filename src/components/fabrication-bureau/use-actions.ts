import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { modifierFabrication, type MutationFabrication } from '@/lib/fabrication/bureau.functions';
export function useActionsFabrication() {
 const call=useServerFn(modifierFabrication);const cache=useQueryClient();const [busy,setBusy]=useState(false);
 async function execute(data:MutationFabrication) {
  setBusy(true);
  try {
   const result=await call({data});
   if(data.action==='terminer'&&result.deja_termine)toast.info(`Déjà terminé par ${result.par??'un utilisateur'}`);
   else if(data.action==='terminer'&&result.validation_id){const validation=result.validation_id;toast.success('Métier terminé',{duration:6000,action:{label:'Annuler',onClick:()=>{void execute({action:'annuler',affaireId:data.affaireId,pieceId:data.pieceId,metierId:data.metierId,validation});}}});}
   else if(data.action==='supprimer'&&result.suppression_id){const suppression=result.suppression_id;toast.success('Objet supprimé',{duration:6000,action:{label:'Annuler',onClick:()=>{void execute({action:'suppression_annuler',affaireId:data.affaireId,pieceId:data.pieceId,suppression});}}});}
   else if(data.action==='reprendre')toast.success(`${result.ajoutes??0} nouvel(s) objet(s) repris`);
   else toast.success('Enregistré');
   await cache.invalidateQueries({queryKey:['fabrication-bureau'],refetchType:'all'});return result;
  } catch(error){toast.error(error instanceof Error?error.message:'Action impossible');return null;}
  finally{setBusy(false);}
 }
 return {execute,busy};
}
