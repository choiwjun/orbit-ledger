import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decodeEvent, buildChannel, channelsForRecipient } from '../src/mpp/channels.js';

const { events: raw } = JSON.parse(readFileSync(new URL('./fixtures/events-testnet.json', import.meta.url)));
const DEMO = 'CCZ6GSKQ4X2NG6AFTMFIEV6H5VPXPX4BAVJC2IMIGJ3LO6S3P7T4NHTF';
const SELLER = 'GA33XL34YQ7GA5TTP4B54DJYWC523W4BQNMN3RPZKS5SD25QR3AD37KY';
const eventsOf = contract => raw.filter(e => e.contractId === contract).map(decodeEvent);
const demoEvents = eventsOf(DEMO);
const at = (latestLedger, events = demoEvents, liveBalance = null) =>
  buildChannel(DEMO, events, { latestLedger, secondsPerLedger: 5, liveBalance });

test('our demo channel: open → withdraw → close → refund, each amount tied to its transaction', () => {
  const c = at(6255609, demoEvents, 0n);
  assert.equal(c.state, 'refunded');
  assert.equal(c.from, 'GDABJ53DLFWPGRDGHBNYJJXZ4ISX3FWKLOVWUDUOHZVM4JDLFN4XMYXX');
  assert.equal(c.to, SELLER);
  assert.equal(c.token, 'CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC');
  assert.equal(c.refundWaitingPeriod, 24);
  assert.deepEqual([c.deposit.amount, c.deposit.txHash.slice(0, 8)], [50000000n, '59ca57d0']);
  assert.deepEqual([c.settled.amount, c.settled.txs.map(t => t.txHash.slice(0, 8))], [12000000n, ['2aa3ee52']]);
  assert.deepEqual([c.close.effectiveAtLedger, c.close.txHash.slice(0, 8)], [6248497, '55eb6a31']);
  assert.deepEqual([c.refunded.amount, c.refunded.txs.map(t => t.txHash.slice(0, 8))], [38000000n, ['43b48489']]);
  assert.equal(c.balance, 0n);
  assert.equal(c.atRisk, false);
  assert.deepEqual(c.events.map(e => e.type), ['open', 'withdraw', 'close', 'refund']);
});

test('the same channel during the refund wait is "closing" and at risk for the seller', () => {
  const c = at(6248480, demoEvents.slice(0, 3));
  assert.equal(c.state, 'closing');
  assert.equal(c.balance, 38000000n); // 5 XLM deposit − 1.2 XLM settled
  assert.equal(c.ledgersLeft, 17);    // effective at 6248497
  assert.equal(c.secondsLeft, 85);
  assert.equal(c.atRisk, true);
});

test('once the wait is over and money is still inside, it is "refundable" now', () => {
  const c = at(6248497, demoEvents.slice(0, 3));
  assert.equal(c.state, 'refundable');
  assert.equal(c.ledgersLeft, 0);
  assert.equal(c.atRisk, true);
});

test('before any close the channel is "open" and nothing is at risk yet', () => {
  const c = at(6248470, demoEvents.slice(0, 1));
  assert.equal(c.state, 'open');
  assert.equal(c.ledgersLeft, null);
  assert.equal(c.atRisk, false);
});

test('money added without an event (top_up) shows up as untracked, from the live balance', () => {
  // CAE4OFBX… opened with 0, later paid out 0.0088 and refunded 0.0412: 0.05 came in via top_up.
  const c = buildChannel('CAE4OFBXRLOCVJGNTUZVXLLFFRWS3VPHHKSXSZOV63IDKW4N4DPK4UMK', eventsOf('CAE4OFBXRLOCVJGNTUZVXLLFFRWS3VPHHKSXSZOV63IDKW4N4DPK4UMK'),
    { latestLedger: 6255609, secondsPerLedger: 5, liveBalance: 0n });
  assert.equal(c.deposit.amount, 0n);
  assert.equal(c.settled.amount, 88000n);
  assert.equal(c.refunded.amount, 412000n);
  assert.equal(c.untrackedDeposits, 500000n);
  assert.equal(c.state, 'refunded');
});

test('a recipient close after a close_start replaces the pending close', () => {
  const C = 'CBTLR4VPLWL7TBCINO5Q4QEU4ZIWQQILCFHFUP7XGKHS25QTH7UG46OL';
  const c = buildChannel(C, eventsOf(C), { latestLedger: 6255609, secondsPerLedger: 5, liveBalance: 0n });
  assert.equal(c.events.filter(e => e.type === 'close').length, 2);
  assert.equal(c.close.effectiveAtLedger, 6250661);
  assert.equal(c.state, 'refunded');
});

test('seller view lists at-risk channels first, soonest refund first', () => {
  const refunded = at(6255609, demoEvents, 0n);
  const closing = { ...at(6248480, demoEvents.slice(0, 3)), contract: 'CLOSING' };
  const other = { ...refunded, to: 'GSOMEONEELSE' };
  const list = channelsForRecipient([refunded, other, closing], SELLER);
  assert.deepEqual(list.map(c => c.contract), ['CLOSING', DEMO]);
});
