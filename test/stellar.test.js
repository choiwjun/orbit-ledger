import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nativeToScVal } from '@stellar/stellar-sdk';
import { ContractCallError, createRpcClient, readTokenInfo } from '../src/stellar.js';

const TOKEN = 'CCW67TSZV3SSS2HXMBQ5JFGCKJNXKZM7UQUWUZPUTHXSTZLEO7SJMI75';
const NO_WAIT = [0, 0, 0];
const ok = value => ({ latestLedger: 1, transactionData: {}, result: { retval: nativeToScVal(value) } });

// A fake rpc.Server: each simulateTransaction call takes the next answer; an Error or {code} is thrown.
function clientWith(answers) {
  const server = { calls: 0, async simulateTransaction() {
    const a = answers[Math.min(server.calls++, answers.length - 1)];
    if (a instanceof Error || a.code) throw a;
    return a;
  } };
  return { server, client: createRpcClient('mainnet', { server, waits: NO_WAIT }) };
}
const queueFull = { code: -32603, message: 'preflight queue full; retry later' };
const http429 = Object.assign(new Error('Request failed with status code 429'), { response: { status: 429 } });

test('a read is tried again when the public RPC is busy (queue full, HTTP 429)', async () => {
  const { server, client } = clientWith([queueFull, http429, ok('USDC')]);
  assert.equal(await client.read(TOKEN, 'symbol'), 'USDC');
  assert.equal(server.calls, 3);
});

test('a contract that refuses the call is not asked again', async () => {
  const { server, client } = clientWith([{ latestLedger: 1, error: 'HostError: Error(WasmVm, MissingValue)' }]);
  await assert.rejects(client.read(TOKEN, 'refund_waiting_period'), ContractCallError);
  assert.equal(server.calls, 1);
});

test('an RPC that stays busy rejects with its own error, not ContractCallError', async () => {
  const { server, client } = clientWith([http429]);
  await assert.rejects(client.read(TOKEN, 'symbol'), e => e === http429);
  assert.equal(server.calls, 4);
});

test('a token the RPC did not answer for is read again, a token without a symbol is not', async () => {
  const cache = new Map();
  let busy = true, reads = 0;
  const client = { async read(_, fn) { reads++; if (busy) throw http429; return fn === 'symbol' ? 'USDC' : 7; } };
  assert.deepEqual(await readTokenInfo(client, cache, TOKEN), { symbol: null, decimals: 7 });
  busy = false;
  assert.deepEqual(await readTokenInfo(client, cache, TOKEN), { symbol: 'USDC', decimals: 7 });
  await readTokenInfo(client, cache, TOKEN);
  assert.equal(reads, 4);
});
