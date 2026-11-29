import { describe, expect, it } from 'vitest';
import { sessionPerdue, signatureVersion, versionChangee } from '../ecran-contracts';
import { ScreenAccessError, estRevocation } from '../ecran-core.server';
import { screenLiveStream } from '../ecran-live.server';
import { PLANNING_INACTIVITE_MS, PLANNING_REFRESH_MS } from '../ecran-planning';

describe('Écran : révocation, coupure réseau et version', () => {
 it('session révoquée ou absente : données vidées ; panne ou réseau coupé : affichage conservé', () => {
  expect(sessionPerdue('revoquee')).toBe(true);
  expect(sessionPerdue('absente')).toBe(true);
  expect(sessionPerdue('indisponible')).toBe(false);
  expect(sessionPerdue('active')).toBe(false);
 });
 it('seul le refus 42501 de la base est une révocation', () => {
  expect(estRevocation(new ScreenAccessError('refus', '42501'))).toBe(true);
  expect(estRevocation(new ScreenAccessError('panne', '57014'))).toBe(false);
  expect(estRevocation(new TypeError('fetch failed'))).toBe(false);
 });
 it('le flux annonce « revoked » quand le contrôle répond non, « offline » quand il échoue', async () => {
  const lire = async (verify: () => Promise<boolean>) => {
   const reader = screenLiveStream({ verify, subscribe: async (_c, ready) => { ready(); return () => {}; } }, new AbortController().signal).getReader();
   let texte = ''; const decoder = new TextDecoder();
   for (;;) { const part = await reader.read(); if (part.done) break; texte += decoder.decode(part.value); }
   return texte;
  };
  expect(await lire(async () => false)).toContain('event: revoked');
  const panne = await lire(async () => { throw new Error('réseau'); });
  expect(panne).toContain('event: offline'); expect(panne).not.toContain('revoked');
 });
 it('planning relu toutes les 30 s, retour aux objets après 2 min sans geste', () => {
  expect(PLANNING_REFRESH_MS).toBe(30_000); expect(PLANNING_INACTIVITE_MS).toBe(120_000);
 });
 it('nouvelle version : rechargement seulement si les fichiers publiés changent', () => {
  const v1 = signatureVersion('<script type="module" src="/assets/main-AAA111.js"></script><link href="/assets/styles-BBB.css">');
  const v1bis = signatureVersion('<link href="/assets/styles-BBB.css"><script src="/assets/main-AAA111.js"></script><script src="/assets/main-AAA111.js"></script>');
  const v2 = signatureVersion('<script type="module" src="/assets/main-CCC333.js"></script><link href="/assets/styles-BBB.css">');
  expect(versionChangee(v1, v1bis)).toBe(false);
  expect(versionChangee(v1, v2)).toBe(true);
  expect(versionChangee('', v2)).toBe(false);
  expect(versionChangee(v1, signatureVersion('<script src="/src/main.tsx"></script>'))).toBe(false);
 });
});
