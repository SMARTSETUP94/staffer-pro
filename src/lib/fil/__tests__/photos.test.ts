import { describe, expect, it } from 'vitest';
import { photoSansMetadonnees } from '../jpeg';
import { reduite } from '@/lib/chantier/photo';
// JPEG synthétique : marqueur de taille, scan puis image ; données inventées, aucun fichier envoyé.
const debut=[255,216],taille=[255,192,0,8,8,0,1,0,1,0],scan=[255,218,0,2,10,20,255,217];
const app=[255,225,0,12,69,120,105,102,0,71,80,83,0,0];
describe('photos du fil',()=>{
 it('position GPS et toutes les autres métadonnées sont retirées',()=>{
  const propre=photoSansMetadonnees(new Uint8Array([...debut,...app,...taille,...scan]));
  expect(propre).toEqual(new Uint8Array([...debut,...taille,...scan]));
  expect(new TextDecoder().decode(propre!)).not.toContain('GPS');
 });
 it('métadonnées entre deux scans progressifs aussi retirées',()=>{
  const propre=photoSansMetadonnees(new Uint8Array([...debut,...taille,255,218,0,2,10,20,...app,...scan]));
  expect(propre).toEqual(new Uint8Array([...debut,...taille,255,218,0,2,10,20,...scan]));
 });
 it('HTML renommé et image de 20 Mo non allégée sont refusés au serveur',()=>{
  expect(photoSansMetadonnees(new TextEncoder().encode('<html>Fausse image.jpg</html>'))).toBeNull();
  const lourd=new Uint8Array(20*1024*1024);lourd.set([...debut,...taille]);lourd.set([255,217],lourd.length-2);expect(photoSansMetadonnees(lourd)).toBeNull();
 });
 it('une grande photo est réduite à 2048 sans agrandissement',()=>{expect(reduite(6000,4000)).toEqual({l:2048,h:1365});expect(reduite(800,600)).toEqual({l:800,h:600});});
});
