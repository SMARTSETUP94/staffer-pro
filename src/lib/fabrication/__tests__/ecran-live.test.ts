import { afterEach, describe, expect, it, vi } from 'vitest';
import { screenLiveStream, type ScreenLiveSource } from '../ecran-live.server';

afterEach(() => vi.useRealTimers());

describe('Relais écran : contrôle de session sans Cloud', () => {
 it('révocation recontrôlée à quinze secondes et connexion fermée', async () => {
  vi.useFakeTimers();
  let active = true;
  const dispose = vi.fn();
  const verify = vi.fn(async () => active);
  const source: ScreenLiveSource = {
   verify,
   subscribe: async (_change, ready) => { ready(); return dispose; },
  };
  const reader = screenLiveStream(source, new AbortController().signal).getReader();
  const decoder = new TextDecoder();
  expect(decoder.decode((await reader.read()).value)).toContain('event: ready');
  expect(decoder.decode((await reader.read()).value)).toContain('event: reload');
  active = false;
  await vi.advanceTimersByTimeAsync(14_999);
  expect(verify).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(verify).toHaveBeenCalledTimes(2);
  expect(decoder.decode((await reader.read()).value)).toContain('event: revoked');
  expect((await reader.read()).done).toBe(true);
  expect(dispose).toHaveBeenCalledTimes(1);
 });

 it('échec de contrôle ferme le flux au lieu de confirmer une connexion', async () => {
  vi.useFakeTimers();
  const dispose = vi.fn();
  const source: ScreenLiveSource = {
   verify: async () => { throw new Error('Transport fictif indisponible'); },
   subscribe: async (_change, ready) => { ready(); return dispose; },
  };
  const reader = screenLiveStream(source, new AbortController().signal).getReader();
  await reader.read();
  expect(new TextDecoder().decode((await reader.read()).value)).toContain('event: offline');
  expect((await reader.read()).done).toBe(true);
  expect(dispose).toHaveBeenCalledTimes(1);
 });

 it('déconnexion du navigateur libère abonnement et minuterie', async () => {
  vi.useFakeTimers();
  const abort = new AbortController();
  const dispose = vi.fn();
  const verify = vi.fn(async () => true);
  const reader = screenLiveStream({ verify, subscribe: async () => dispose }, abort.signal).getReader();
  await Promise.resolve();
  abort.abort();
  expect((await reader.read()).done).toBe(true);
  expect(dispose).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(120_000);
  expect(verify).not.toHaveBeenCalled();
 });
});