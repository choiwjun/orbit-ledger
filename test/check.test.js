import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createChannelIndex } from '../src/mpp/index.js';
import { check } from '../src/check.js';

const { events: RAW } = JSON.parse(readFileSync(new URL('./fixtures/events-testnet.json', import.meta.url)));
const DEMO = 'CCZ6GSKQ4X2NG6AFTMFIEV6H5VPXPX4BAVJC2IMIGJ3LO6S3P7T4NHTF';
const DEMO_SELLER = 'GA33XL34YQ7GA5TTP4B54DJYWC523W4BQNMN3RPZKS5SD25QR3AD37KY';
const NOBODY = 'GDABJ53DLFWPGRDGHBNYJJXZ4ISX3FWKLOVWUDUOHZVM4JDLFN4XMYXX'; // the demo buyer: no channel pays it

// Offline testnet snapshot at ledger 6248480: our demo channel after open, withdraw and close,
// 17 ledgers before the refund wait ends, 3.8 XLM still inside.
function closingSnapshot() {
  const latest = 6248480;
  const client = {
    getHealth: async () => ({ oldestLedger: latest - 100, latestLedger: latest, oldestLedgerCloseTime: '0', latestLedgerCloseTime: '500' }),
    getEvents: async () => ({ events: [], cursor: `${(BigInt(latest) << 32n).toString()}-0000000000`, latestLedger: latest }),
    read: async (contract, fn) => {
      if (fn === 'balance') return 38000000n;
      if (fn === 'symbol') return 'native';
      if (fn === 'decimals') return 7;
      throw new Error('no such function');
    },
  };
  const archive = RAW.filter(e => e.contractId === DEMO && e.ledger < 6248499); // open, withdraw, close (no refund yet)
  return createChannelIndex({ network: 'testnet', client, archive }).refresh();
}

const run = async (to, loadSnapshot = closingSnapshot) => {
  const out = [], err = [];
  const code = await check({ to, loadSnapshot, print: l => out.push(l), fail: l => err.push(l) });
  return { code, out, err };
};

test('the demo seller has one channel at risk: exit 1, one line with channel, amount and time left', async () => {
  const { code, out } = await run(DEMO_SELLER);
  assert.equal(code, 1);
  assert.deepEqual(out, [`${DEMO}  3.8 XLM  1m 25s left (17 ledgers)`]);
});

test('an address with no channels: exit 0, nothing printed', async () => {
  const { code, out } = await run(NOBODY);
  assert.equal(code, 0);
  assert.deepEqual(out, []);
});

test('a failed lookup or a bad address: exit 2', async () => {
  assert.equal((await run(DEMO_SELLER, async () => { throw new Error('rpc down'); })).code, 2);
  assert.equal((await run('GABC')).code, 2);
  assert.equal((await run(undefined)).code, 2);
});

test('nothing at risk but some contracts unchecked because the RPC was busy: exit 2, not 0', async () => {
  const { code, err } = await run(NOBODY, async () => ({ ...await closingSnapshot(), uncheckedContracts: 2 }));
  assert.equal(code, 2);
  assert.match(err[0], /check 2 contract/);
});
