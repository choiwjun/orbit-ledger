// Finds MPP one-way channels on a network and keeps them current.
// 1. getEvents by topic only (open/close/withdraw/refund, no contract ID), every page.
// 2. Keep a contract only if refund_waiting_period() simulates: lending vaults and other
//    contracts emit "withdraw" etc. too.
// Refreshes are incremental: the next refresh starts at the last cursor.
import { nativeToScVal } from '@stellar/stellar-sdk';
import { ContractCallError, eventPages, mapLimit, readTokens } from '../stellar.js';
import { TOPICS, decodeEvent, buildChannel } from './channels.js';

const FILTERS = [{ type: 'contract', topics: TOPICS.map(t => [nativeToScVal(t, { type: 'symbol' }).toXDR('base64'), '**']) }];
const PARALLEL_READS = 8;

// archive: raw events of channels seen earlier (data/channels-<network>.json), so a channel stays
// on the map after its events leave the RPC retention window (about 7 days).
export function createChannelIndex({ network, client, archive = [] }) {
  const isChannel = new Map();     // contract → Promise<boolean>; no entry while unknown
  const unchecked = new Map();     // contract → [[decoded event, raw event]] kept until the RPC answers the check
  const configs = new Map();       // contract → {from, to, token, refundWaitingPeriod} for channels without an open event
  const topicCount = new Map();    // contract → topic events in the scanned window (all contracts)
  const channelEvents = new Map(); // contract → Map(event id → decoded event)  (channels only)
  const rawById = new Map();       // event id → raw event (channels only), for writing the archive
  const tokenCache = new Map();
  let cursor = null, window = null, health = null;

  const keep = (ev, raw) => {
    const m = channelEvents.get(ev.contract) ?? new Map();
    m.set(ev.id, ev); channelEvents.set(ev.contract, m);
    rawById.set(ev.id, raw);
  };
  for (const raw of archive) {
    const ev = decodeEvent(raw);
    if (!ev) continue;
    isChannel.set(ev.contract, Promise.resolve(true));
    keep(ev, raw);
  }

  // true = channel, false = the contract refused the call, null = the RPC did not answer.
  const probe = contract => {
    if (!isChannel.has(contract)) {
      isChannel.set(contract, client.read(contract, 'refund_waiting_period').then(() => true, e => {
        if (e instanceof ContractCallError) return false;
        isChannel.delete(contract);
        return null;
      }));
    }
    return isChannel.get(contract);
  };

  async function refresh() {
    health = await client.getHealth();
    const startLedger = health.oldestLedger + 1;
    window ??= { fromLedger: startLedger };
    const fresh = [];
    let latestLedger = health.latestLedger, reached = cursor;
    for await (const page of eventPages(client, { filters: FILTERS, startLedger, cursor })) {
      fresh.push(...page.events);
      reached = page.cursor ?? reached;
      latestLedger = page.latestLedger;
    }
    cursor = reached; // only after every page arrived, so a failed refresh is read again in full
    window.toLedger = latestLedger;

    const decoded = fresh.map(raw => [decodeEvent(raw), raw]).filter(([ev]) => ev);
    for (const [ev] of decoded) topicCount.set(ev.contract, (topicCount.get(ev.contract) ?? 0) + 1);
    for (const pair of decoded) unchecked.set(pair[0].contract, [...(unchecked.get(pair[0].contract) ?? []), pair]);
    const contracts = [...unchecked.keys()];
    const verdicts = await mapLimit(contracts, PARALLEL_READS, probe);
    contracts.forEach((c, i) => {
      if (verdicts[i] === null) return; // asked again on the next refresh
      if (verdicts[i]) for (const [ev, raw] of unchecked.get(c)) keep(ev, raw);
      unchecked.delete(c);
    });

    // Channels whose open event we never saw: read their static config from the contract.
    const known = c => configs.has(c) && !Object.values(configs.get(c)).includes(null);
    const missing = [...channelEvents].filter(([c, m]) => !known(c) && ![...m.values()].some(e => e.type === 'open')).map(([c]) => c);
    await mapLimit(missing, PARALLEL_READS, async c => {
      const [from, to, token, rwp] = await Promise.all(['from', 'to', 'token', 'refund_waiting_period'].map(fn => client.read(c, fn).catch(() => null)));
      configs.set(c, { from, to, token, refundWaitingPeriod: rwp === null ? null : Number(rwp) });
    });

    const all = [...channelEvents.keys()];
    const balances = await mapLimit(all, PARALLEL_READS, c => client.read(c, 'balance').then(BigInt, () => null));
    const secondsPerLedger = (Number(health.latestLedgerCloseTime) - Number(health.oldestLedgerCloseTime)) /
      (health.latestLedger - health.oldestLedger) || 5;
    const list = all.map((c, i) => ({
      ...buildChannel(c, channelEvents.get(c).values(), { latestLedger, secondsPerLedger, liveBalance: balances[i], config: configs.get(c) }),
      inRpcWindow: [...channelEvents.get(c).values()].some(e => e.ledger >= health.oldestLedger),
    })).sort((a, b) => (b.lastLedger ?? 0) - (a.lastLedger ?? 0));

    const resolved = await Promise.all([...topicCount.keys()].filter(c => !unchecked.has(c)).map(async c => [c, await isChannel.get(c)]));
    return {
      network,
      scannedAt: new Date().toISOString(),
      latestLedger,
      secondsPerLedger: Math.round(secondsPerLedger * 100) / 100,
      window: { ...window },
      rpcRetention: { oldestLedger: health.oldestLedger, latestLedger: health.latestLedger },
      topicEvents: [...topicCount.values()].reduce((a, b) => a + b, 0),
      topicContracts: topicCount.size,
      uncheckedContracts: unchecked.size,
      topicOnlyContracts: resolved.filter(([, ok]) => !ok).length,
      channelContractsInWindow: resolved.filter(([, ok]) => ok).length,
      tokens: await readTokens(client, tokenCache, list.map(c => c.token)),
      channels: list,
    };
  }

  return { refresh, rawEvents: () => [...rawById.values()].sort((a, b) => a.id.localeCompare(b.id)) };
}
