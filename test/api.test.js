import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { createHandler, cached } from '../src/api.js';
import { createChannelIndex } from '../src/mpp/index.js';

const { events: RAW } = JSON.parse(readFileSync(new URL('./fixtures/events-testnet.json', import.meta.url)));
const DEMO = 'CCZ6GSKQ4X2NG6AFTMFIEV6H5VPXPX4BAVJC2IMIGJ3LO6S3P7T4NHTF';
const DEMO_TO = 'GA33XL34YQ7GA5TTP4B54DJYWC523W4BQNMN3RPZKS5SD25QR3AD37KY';

// A testnet snapshot built offline: the demo channel comes from the archive, the RPC window is empty.
async function testnetSnapshot() {
  const client = {
    getHealth: async () => ({ oldestLedger: 6300000, latestLedger: 6300100, oldestLedgerCloseTime: '0', latestLedgerCloseTime: '500' }),
    getEvents: async () => ({ events: [], cursor: `${(6300100n << 32n).toString()}-0000000000`, latestLedger: 6300100 }),
    read: async (contract, fn) => {
      if (fn === 'balance') return 0n;
      if (fn === 'symbol') return 'USDC';
      if (fn === 'decimals') return 7;
      throw new Error('no such function');
    },
  };
  return createChannelIndex({ network: 'testnet', client, archive: RAW.filter(e => e.contractId === DEMO) }).refresh();
}

async function serve(t, handler) {
  const server = createServer(handler).listen(0);
  await new Promise(r => server.once('listening', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  return async (path, init) => {
    const r = await fetch(base + path, init);
    const type = r.headers.get('content-type');
    return { status: r.status, type, body: type.startsWith('application/json') ? await r.json() : await r.text() };
  };
}

test('/api/channels?to= returns the seller\'s channels with amounts as strings and tx hashes', async t => {
  const snap = await testnetSnapshot();
  const get = await serve(t, createHandler({ channels: { testnet: async () => snap }, x402: {} }));
  const { status, body } = await get(`/api/channels?network=testnet&to=${DEMO_TO}`);
  assert.equal(status, 200);
  assert.equal(body.explorer, 'https://stellar.expert/explorer/testnet');
  assert.equal(body.to, DEMO_TO);
  assert.equal(body.atRisk, 0);
  assert.equal(body.channels.length, 1);
  const c = body.channels[0];
  assert.equal(c.contract, DEMO);
  assert.equal(c.state, 'refunded');
  assert.deepEqual([c.deposit.amount, c.settled.amount, c.refunded.amount, c.balance], ['50000000', '12000000', '38000000', '0']);
  assert.deepEqual(c.events.map(e => e.txHash.slice(0, 8)), ['59ca57d0', '2aa3ee52', '55eb6a31', '43b48489']);
});

test('bad input is a 400, unknown paths a 404, other methods a 405', async t => {
  const get = await serve(t, createHandler({ channels: { testnet: async () => ({ channels: [] }) }, x402: {} }));
  assert.equal((await get('/api/channels?network=futurenet')).status, 400);
  assert.equal((await get('/api/channels?to=GABC')).status, 400);
  assert.equal((await get(`/api/channels?contract=${DEMO_TO}`)).status, 400);
  const missing = await get('/nope');
  assert.equal(missing.status, 404);
  assert.deepEqual(missing.body.endpoints, ['/api/channels', '/api/x402']);
  assert.equal((await get('/api/channels', { method: 'POST' })).status, 405);
});

test('an upstream failure is a 502 with the reason', async t => {
  const get = await serve(t, createHandler({ channels: {}, x402: { mainnet: async () => { throw new Error('horizon down'); } } }));
  const r = await get('/api/x402?network=mainnet');
  assert.deepEqual([r.status, r.body.error], [502, 'horizon down']);
});

test('/ serves the page', async t => {
  const get = await serve(t, createHandler({ channels: {}, x402: {} }));
  const r = await get('/');
  assert.equal(r.status, 200);
  assert.match(r.type, /^text\/html/);
  assert.match(r.body, /<script[^>]+app\.js/);
});

test('cached(): one load at a time, then the stale value while a refresh fails', async () => {
  let calls = 0, fail = false;
  let release;
  const load = () => { calls++; return fail ? Promise.reject(new Error('rpc timeout')) : new Promise(r => { release = () => r({ n: calls }); }); };
  const get = cached(0, load);
  const a = get(), b = get();
  release();
  assert.deepEqual([await a, await b], [{ n: 1 }, { n: 1 }]);
  assert.equal(calls, 1);
  fail = true;
  await get(); // starts the failing refresh, answers with the old value
  await new Promise(r => setImmediate(r));
  assert.deepEqual(await get(), { n: 1, staleBecause: 'rpc timeout' });
});
