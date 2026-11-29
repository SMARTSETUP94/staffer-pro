import {describe,it,expect} from 'vitest';
import {SCREEN_IDLE_MS,SCREEN_CONTROL_MS,montageUrgent,undoRemaining} from '../ecran-contracts';
import {hashScreenToken,newScreenToken,checkScreenPhoto} from '../ecran-core.server';
describe('Règles écran atelier',()=>{
 it('retour liste après deux minutes',()=>expect(SCREEN_IDLE_MS).toBe(120000));
 it('contrôle de révocation toutes les quinze secondes',()=>expect(SCREEN_CONTROL_MS).toBe(15000));
 it('montage à sept jours rouge',()=>expect(montageUrgent('2026-12-06','2026-11-29')).toBe(true));
 it('montage à huit jours non rouge',()=>expect(montageUrgent('2026-12-07','2026-11-29')).toBe(false));
 it('date absente non rouge',()=>expect(montageUrgent(null,'2026-11-29')).toBe(false));
 it('délai annulation six secondes serveur sans rallongement',()=>expect(undoRemaining('2026-11-29T10:00:06Z','2026-11-29T10:00:02Z',1000)).toBe(3000));
 it('annulation expirée vaut zéro',()=>expect(undoRemaining('2026-11-29T10:00:06Z','2026-11-29T10:00:02Z',5000)).toBe(0));
 it('jeton de 256 bits et empreinte seule',async()=>{const a=newScreenToken();const b=newScreenToken();expect(a).toMatch(/^[0-9a-f]{64}$/);expect(a).not.toBe(b);expect(await hashScreenToken(a)).not.toBe(a);});
 it('photo au-delà de dix Mo refusée',async()=>{await expect(checkScreenPhoto(new File([new Uint8Array(10485761)],'photo.jpg',{type:'image/jpeg'}))).rejects.toThrow('10 Mo');});
 it('fausse signature JPEG refusée',async()=>{await expect(checkScreenPhoto(new File(['not jpeg'],'photo.jpg',{type:'image/jpeg'}))).rejects.toThrow('valide');});
});
