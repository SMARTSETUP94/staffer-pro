import {describe,it,expect} from 'vitest';
import {messageReleve} from '../releve-message';
describe('textes du bouton de relevé',()=>{
 it.each([[0,'Rien de nouveau'],[1,'1 nouveau mail'],[3,'3 nouveaux mails']])('nombre %s', (nouveaux,titre)=>expect(messageReleve({ok:true,deja_fait:false,nouveaux:nouveaux as number,soucis:0})).toEqual({titre,description:undefined}));
 it('déjà fait',()=>expect(messageReleve({ok:true,deja_fait:true,nouveaux:0,soucis:0}).titre).toBe('Déjà fait : un relevé est en cours ou vient de finir.'));
 it('souci en plus des mails trouvés',()=>expect(messageReleve({ok:true,deja_fait:false,nouveaux:3,soucis:1})).toEqual({titre:'3 nouveaux mails',description:'Une partie du relevé n’a pas marché. Réessaie dans quelques minutes.'}));
 it('aucune boîte lue',()=>expect(messageReleve({ok:false,deja_fait:false,nouveaux:0,soucis:2}).titre).toBe('Le relevé est indisponible'));
});