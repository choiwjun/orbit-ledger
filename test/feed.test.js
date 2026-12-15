import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { labelRecord, summarize, loadX402 } from '../src/x402/feed.js';
import { FACILITATORS } from '../src/x402/facilitators.js';

// Real Horizon transaction records (envelope trimmed to what the classifier reads).
const { records } = JSON.parse(readFileSync(new URL('./fixtures/horizon-records.json', import.meta.url)));
const record = prefix => records.find(r => r.hash.startsWith(prefix));
const label = prefix => { const r = record(prefix); return labelRecord(r, r.network, FACILITATORS); };

test('mainnet rail402 and OpenZeppelin settlements are confirmed x402 payments', () => {
  assert.deepEqual(
    ['84ffec05', '35e8e772'].map(label).map(r => [r.label, r.noise, r.facilitator, r.amount]),
    [['x402-confirmed', null, 'rail402', 10000n], ['x402-confirmed', null, 'openzeppelin', 20000n]]);
});

test('a facilitator paying itself is counted as a self-transfer, not a payment', () => {
  for (const hash of ['eb7401e1', '5774d138']) {
    const r = label(hash);
    assert.equal(r.label, 'x402-confirmed');
    assert.equal(r.noise, 'self-transfer');
    assert.equal(r.from, r.to);
  }
});

test('a 0.0000001 USDC settlement is dust', () => {
  const r = label('651bbb96');
  assert.equal(r.amount, 1n);
  assert.equal(r.noise, 'dust');
});

test('x402 shape without a known facilitator is "likely"; other transactions are not x402', () => {
  assert.equal(label('12bcdf57').label, 'x402-likely');
  assert.equal(label('12bcdf57').facilitator, null);
  assert.equal(label('4b137ff7').label, 'not-x402');
  assert.equal(label('1318eb5c').label, 'not-x402');
});

test('a failed transaction is never counted as a payment', () => {
  const r = { ...record('84ffec05'), successful: false };
  assert.equal(labelRecord(r, 'mainnet', FACILITATORS).label, 'not-x402');
});

test('summary separates payments from noise and totals only confirmed payments', () => {
  const rows = records.filter(r => r.network === 'mainnet').map(r => labelRecord(r, r.network, FACILITATORS));
  const s = summarize([...rows, rows[0]]); // the same tx seen from two facilitator accounts
  assert.equal(s.txs.length, 5);
  assert.deepEqual(s.counts, {
    'x402-confirmed': { total: 4, noise: 2, payments: 2 },
    'x402-likely': { total: 0, noise: 0, payments: 0 },
    'not-x402': { total: 1, noise: 0, payments: 0 },
  });
  assert.equal(s.totals.length, 1);
  assert.equal(s.totals[0].amount, 30000n);
  assert.equal(s.totals[0].count, 2);
});

test('loadX402 reads each facilitator account, survives a missing one, and dedupes shared txs', async () => {
  const mainnet = records.filter(r => r.network === 'mainnet');
  const urls = [];
  const fetchJson = async url => {
    urls.push(url);
    if (url.includes('GBB7PVDR')) return null; // 404: account not found
    if (url.includes('GD44GZFN')) throw new Error('HTTP 503');
    return { _embedded: { records: mainnet } };
  };
  const client = { read: async (token, fn) => (fn === 'symbol' ? 'USDC' : 7) };
  const out = await loadX402('mainnet', { fetchJson, client });
  const watched = FACILITATORS.filter(f => f.network === 'mainnet');
  assert.equal(urls.length, watched.length);
  assert.ok(urls.every(u => u.startsWith('https://horizon.stellar.org/accounts/') && u.endsWith('/transactions?order=desc&limit=200')));
  assert.equal(out.txs.length, 5);
  assert.equal(out.totals[0].symbol, 'USDC');
  assert.equal(out.facilitators.find(f => f.account.startsWith('GBB7PVDR')).error, 'account not found');
  assert.equal(out.facilitators.find(f => f.account.startsWith('GD44GZFN')).error, 'HTTP 503');
  assert.ok(out.facilitators.every(f => f.source.startsWith('https://')));
});
