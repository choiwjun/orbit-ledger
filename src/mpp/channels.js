// One-way payment channel (MPP "channel" intent) state, rebuilt from the contract's own events.
// Event shapes: stellar-experimental/one-way-channel contracts/channel/src/event.rs
//   open     {from, commitment_key, to, token, amount, refund_waiting_period}
//   withdraw {to, amount}            (settle or close paid the recipient)
//   close    {effective_at_ledger}   (close_start: now + waiting period; close: now)
//   refund   {from, amount}          (funder took back the whole remaining balance)
import { xdr, scValToNative } from '@stellar/stellar-sdk';

export const TOPICS = ['open', 'close', 'withdraw', 'refund'];

const fromXdr = b64 => scValToNative(xdr.ScVal.fromXDR(b64, 'base64'));

// Raw getEvents JSON → plain event. Returns null for events whose first topic is not one of TOPICS.
export function decodeEvent(raw) {
  const type = fromXdr(raw.topic[0]);
  if (!TOPICS.includes(type)) return null;
  return {
    id: raw.id, type, contract: raw.contractId, ledger: raw.ledger,
    closedAt: raw.ledgerClosedAt, txHash: raw.txHash,
    value: fromXdr(raw.value),
  };
}

const sum = list => list.reduce((s, e) => s + BigInt(e.value.amount), 0n);
const ref = e => ({ amount: BigInt(e.value.amount), txHash: e.txHash, ledger: e.ledger, closedAt: e.closedAt });

// events: decoded events of ONE channel contract, any order.
// config: {from, to, token, refundWaitingPeriod} read from the contract, used when the open event
//   is outside the data we have.
// liveBalance: balance() read now, or null if the read failed.
export function buildChannel(contract, events, { latestLedger, secondsPerLedger, liveBalance = null, config = null }) {
  const evs = [...events].sort((a, b) => a.ledger - b.ledger || a.id.localeCompare(b.id));
  const open = evs.find(e => e.type === 'open') ?? null;
  const withdrawals = evs.filter(e => e.type === 'withdraw');
  const refunds = evs.filter(e => e.type === 'refund');
  const close = evs.filter(e => e.type === 'close').at(-1) ?? null; // close_start may be repeated; last one wins

  const settled = sum(withdrawals), refunded = sum(refunds);
  // Deposit comes from the open event. deposited() is NOT used: after a refund it returns
  // withdrawn + balance, not what was put in. top_up emits no event, so live balance can exceed this.
  const deposit = open ? BigInt(open.value.amount) : null;
  const eventBalance = deposit === null ? null : deposit - settled - refunded;
  const balance = liveBalance ?? eventBalance;
  // Money that came in without an event (top_up, or a plain transfer to the contract):
  // what left or is still inside, minus the opening deposit. Needs the live balance.
  const untrackedDeposits = deposit === null || liveBalance === null ? null : liveBalance + settled + refunded - deposit;

  const effectiveAt = close ? Number(close.value.effective_at_ledger) : null;
  let state;
  if (effectiveAt === null) state = 'open';
  else if (latestLedger < effectiveAt) state = 'closing';
  else if (balance === null || balance > 0n) state = 'refundable';
  else state = refunds.length ? 'refunded' : 'closed';

  const ledgersLeft = state === 'closing' ? effectiveAt - latestLedger : state === 'refundable' ? 0 : null;
  const meta = open?.value ?? config ?? {};
  const rwp = open ? Number(open.value.refund_waiting_period) : config?.refundWaitingPeriod ?? null;
  return {
    contract,
    from: meta.from ?? null, to: meta.to ?? null, token: meta.token ?? null,
    refundWaitingPeriod: rwp,
    state,
    deposit: open ? ref(open) : null,
    settled: { amount: settled, txs: withdrawals.map(ref) },
    refunded: { amount: refunded, txs: refunds.map(ref) },
    balance, eventBalance, liveBalance, untrackedDeposits,
    close: close ? { effectiveAtLedger: effectiveAt, txHash: close.txHash, ledger: close.ledger, closedAt: close.closedAt } : null,
    ledgersLeft,
    secondsLeft: ledgersLeft === null ? null : Math.round(ledgersLeft * secondsPerLedger),
    // The recipient can lose unsettled money: close has started (or is effective) and money is still inside.
    atRisk: (state === 'closing' || state === 'refundable') && (balance === null || balance > 0n),
    lastLedger: evs.at(-1)?.ledger ?? null,
    events: evs.map(e => ({ type: e.type, ledger: e.ledger, closedAt: e.closedAt, txHash: e.txHash, value: e.value })),
  };
}

// Seller view: channels paying `to`, the ones that can be refunded away soonest first.
export function channelsForRecipient(channels, to) {
  const mine = channels.filter(c => c.to === to);
  const rank = c => c.atRisk ? c.ledgersLeft : Infinity;
  return mine.sort((a, b) => rank(a) - rank(b) || (b.lastLedger ?? 0) - (a.lastLedger ?? 0));
}
