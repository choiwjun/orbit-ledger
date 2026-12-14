import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classifyX402 } from '../src/x402/classify.js';

const fixture = name => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url)));
const classify = name => { const f = fixture(name); return classifyX402(f.envelope_xdr, f.network); };

test('Coinbase testnet settle is x402 by Coinbase (facilitator signs the inner tx)', () => {
  const r = classify('1807f4a5');
  assert.equal(r.kind, 'x402');
  assert.equal(r.facilitator, 'coinbase');
  assert.equal(r.amount, 5000n);
  assert.equal(r.selfPayment, false);
});

test('OpenZeppelin testnet settle is x402 by OpenZeppelin (facilitator pays the fee-bump)', () => {
  const r = classify('ef45000d');
  assert.equal(r.kind, 'x402');
  assert.equal(r.facilitator, 'openzeppelin');
  assert.equal(r.from, 'GDABJ53DLFWPGRDGHBNYJJXZ4ISX3FWKLOVWUDUOHZVM4JDLFN4XMYXX');
  assert.equal(r.amount, 1000000n);
});

test('same x402 shape from an unknown facilitator is only "likely"', () => {
  const f = fixture('1807f4a5');
  const r = classifyX402(f.envelope_xdr, f.network, []);
  assert.equal(r.kind, 'x402-likely');
  assert.equal(r.facilitator, null);
});

test('an MPP channel deploy and a plain account funding are not x402', () => {
  assert.equal(classify('59ca57d0').kind, 'other');
  assert.equal(classify('7bff4c8b').kind, 'other');
});
