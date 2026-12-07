import {test} from 'node:test';
import assert from 'node:assert/strict';
import {request} from './request.js';

test('restituisce i dati JSON del servizio', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({state:'done'}));
  assert.deepEqual(await request('/api/jobs/example'), {state:'done'});
});

test('conserva il codice 404 per interrompere il polling di operazioni perse', async t => {
  t.mock.method(globalThis, 'fetch', async () => Response.json({error:'Operazione non trovata.'}, {status:404}));
  await assert.rejects(request('/api/jobs/missing'), {status:404, message:'Operazione non trovata.'});
});

test('conserva lo stato HTTP anche quando il server restituisce HTML', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<h1>Errore</h1>', {status:503}));
  await assert.rejects(request('/api/library'), {status:503});
});

test('segnala una risposta non JSON invece di un errore di parsing', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('<html></html>'));
  await assert.rejects(request('/api/library'), /Risposta del server non valida/);
});

test('spiega gli errori di rete', async t => {
  t.mock.method(globalThis, 'fetch', async () => {throw new TypeError('fetch failed');});
  await assert.rejects(request('/api/library'), /Impossibile contattare il server/);
});

test('rispetta l’annullamento del componente', async t => {
  const controller = new AbortController();
  controller.abort();
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    options.signal.throwIfAborted();
  });
  await assert.rejects(request('/api/library', {signal:controller.signal}), {name:'AbortError'});
});
