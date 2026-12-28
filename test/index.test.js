import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createChannelIndex } from '../src/mpp/index.js';
import { ContractCallError } from '../src/stellar.js';

const { events: RAW } = JSON.parse(readFileSync(new URL('./fixtures/events-testnet.json', import.meta.url)));
const CHANNELS = new Set(['CCZ6GSKQ4X2NG6AFTMFIEV6H5VPXPX4BAVJC2IMIGJ3LO6S3P7T4NHTF',
  'CAE4OFBXRLOCVJGNTUZVXLLFFRWS3VPHHKSXSZOV63IDKW4N4DPK4UMK', 'CBTLR4VPLWL7TBCINO5Q4QEU4ZIWQQILCFHFUP7XGKHS25QTH7UG46OL']);
const cursorAt = ledger => `${(BigInt(ledger) << 32n).toString().padStart(19, '0')}-0000000000`;

// A fake RPC that behaves like Soroban RPC getEvents: each page covers at most `span` ledgers,
// so pages in quiet stretches are empty even though more events follow.
function fakeRpc(events, { oldest = 6134554, latest = 6255609, span = 10_000 } = {}) {
  const state = { latest, calls: 0 };
  return {
    state,
    async getHealth() {
      return { oldestLedger: oldest, latestLedger: state.latest, oldestLedgerCloseTime: '1796696419', latestLedgerCloseTime: String(1796696419 + (state.latest - oldest) * 5) };
    },
    async getEvents({ startLedger, cursor }) {
      state.calls++;
      const from = cursor ? Number(BigInt(cursor.split('-')[0]) >> 32n) + 1 : startLedger;
      const to = Math.min(from + span - 1, state.latest);
      const page = events.filter(e => e.ledger >= from && e.ledger <= to);
      return { events: page, cursor: cursorAt(to), latestLedger: state.latest, oldestLedger: oldest };
    },
    async read(contract, fn) {
      if (!CHANNELS.has(contract)) throw new ContractCallError('not a channel');
      if (fn === 'refund_waiting_period') return 24;
      if (fn === 'balance') return 0n;
      if (fn === 'symbol') throw new ContractCallError('not a token');
      return null;
    },
  };
}

test('finds the real channels among contracts that only share the event names', async () => {
  const snap = await createChannelIndex({ network: 'testnet', client: fakeRpc(RAW) }).refresh();
  assert.equal(snap.topicEvents, RAW.length);
  assert.equal(snap.topicContracts, 6);
  assert.equal(snap.topicOnlyContracts, 3);
  assert.equal(snap.channelContractsInWindow, 3);
  assert.deepEqual(new Set(snap.channels.map(c => c.contract)), CHANNELS);
  const demo = snap.channels.find(c => c.contract.startsWith('CCZ6'));
  assert.equal(demo.state, 'refunded');
  assert.deepEqual(demo.events.map(e => e.type), ['open', 'withdraw', 'close', 'refund']);
  assert.equal(snap.secondsPerLedger, 5);
});

test('keeps paging through long empty stretches (events ~112,000 ledgers after the first page)', async () => {
  // The fixture has events at ledgers 6,134,973… then nothing until 6,248,468: eleven empty pages.
  const rpc = fakeRpc(RAW);
  const snap = await createChannelIndex({ network: 'testnet', client: rpc }).refresh();
  assert.ok(snap.channels.some(c => c.contract.startsWith('CCZ6')));
  assert.equal(rpc.state.calls, 13);
});

test('a mainnet-like window with only look-alike contracts reports 0 channels', async () => {
  const lookalikes = RAW.filter(e => !CHANNELS.has(e.contractId));
  const snap = await createChannelIndex({ network: 'mainnet', client: fakeRpc(lookalikes) }).refresh();
  assert.equal(snap.channels.length, 0);
  assert.equal(snap.channelContractsInWindow, 0);
  assert.equal(snap.topicOnlyContracts, 3);
  assert.equal(snap.topicEvents, 3);
});

test('a second refresh reads only new ledgers and does not count events twice', async () => {
  const rpc = fakeRpc(RAW.filter(e => e.ledger < 6250000), { latest: 6249000 });
  const index = createChannelIndex({ network: 'testnet', client: rpc });
  const first = await index.refresh();
  assert.equal(first.channels.length, 2);
  rpc.state.latest = 6255609;
  const all = fakeRpc(RAW, { latest: 6255609 });
  rpc.getEvents = all.getEvents; // the later ledgers now hold CBTLR4VP's events
  const second = await index.refresh();
  assert.equal(second.topicEvents, RAW.length);
  assert.equal(second.channels.length, 3);
});

test('archived channel events stay on the map after they leave the RPC window', async () => {
  const demo = RAW.filter(e => e.contractId.startsWith('CCZ6'));
  const snap = await createChannelIndex({ network: 'testnet', client: fakeRpc([], { oldest: 6300000, latest: 6400000 }), archive: demo }).refresh();
  assert.equal(snap.channels.length, 1);
  assert.equal(snap.channels[0].inRpcWindow, false);
  assert.equal(snap.channels[0].deposit.txHash.slice(0, 8), '59ca57d0');
  assert.equal(snap.topicEvents, 0);
});

test('a channel the RPC was too busy to check is reported as unchecked, then found on the next refresh', async () => {
  const rpc = fakeRpc(RAW), read = rpc.read;
  const busy = [...CHANNELS][0];
  rpc.read = async (contract, fn) => {
    if (contract === busy) throw { code: -32603, message: 'preflight queue full; retry later' };
    return read(contract, fn);
  };
  const index = createChannelIndex({ network: 'mainnet', client: rpc });
  const first = await index.refresh();
  assert.equal(first.uncheckedContracts, 1);
  assert.equal(first.topicOnlyContracts, 3);
  assert.equal(first.channels.length, 2);
  rpc.read = read;
  const second = await index.refresh();
  assert.equal(second.uncheckedContracts, 0);
  assert.equal(second.channels.length, 3);
  assert.equal(second.channels.find(c => c.contract === busy).events.length, 4);
});

test('events from a refresh that failed halfway are read again', async () => {
  const rpc = fakeRpc(RAW), getEvents = rpc.getEvents;
  rpc.getEvents = async request => { if (rpc.state.calls === 5) throw new Error('RPC down'); return getEvents(request); };
  const index = createChannelIndex({ network: 'testnet', client: rpc });
  await assert.rejects(index.refresh(), /RPC down/);
  rpc.getEvents = getEvents;
  assert.equal((await index.refresh()).topicEvents, RAW.length);
});
