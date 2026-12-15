// Recent transactions of known facilitator accounts, labelled with the x402 classifier.
import { NETWORKS, mapLimit, readTokens } from '../stellar.js';
import { classifyX402 } from './classify.js';
import { FACILITATORS } from './facilitators.js';

// A payment of at most 0.0001 of a token (1/100 of a cent for USDC) is counted as dust.
export const DUST_MAX_FRACTION = 10_000n;
const HORIZON_PAGE = 200;

export const LABELS = ['x402-confirmed', 'x402-likely', 'not-x402'];

const classifyRecord = (record, network, facilitators) => {
  if (!record.successful) return { kind: 'other' };
  try { return classifyX402(record.envelope_xdr, network, facilitators); } catch { return { kind: 'other' }; }
};

function toRow(record, c, tokens) {
  const row = { hash: record.hash, ledger: record.ledger, createdAt: record.created_at, successful: record.successful };
  if (c.kind === 'other') return { ...row, label: 'not-x402', noise: null };
  const decimals = tokens.get(c.asset)?.decimals ?? 7;
  const dust = c.amount * DUST_MAX_FRACTION <= 10n ** BigInt(decimals);
  return {
    ...row,
    label: c.kind === 'x402' ? 'x402-confirmed' : 'x402-likely',
    noise: c.selfPayment ? 'self-transfer' : dust ? 'dust' : null,
    facilitator: c.facilitator, from: c.from, to: c.to, amount: c.amount,
    asset: c.asset, symbol: tokens.get(c.asset)?.symbol ?? null, decimals,
  };
}

// One Horizon transaction record → the row shown on the page.
// tokens: Map(asset → {symbol, decimals}); unknown assets count as 7 decimals.
export const labelRecord = (record, network, facilitators, tokens = new Map()) =>
  toRow(record, classifyRecord(record, network, facilitators), tokens);

// rows: labelled rows from any number of accounts (deduplicated here by hash).
export function summarize(rows) {
  const byHash = new Map(rows.map(r => [r.hash, r]));
  const txs = [...byHash.values()].sort((a, b) => b.ledger - a.ledger || a.hash.localeCompare(b.hash));
  const counts = Object.fromEntries(LABELS.map(l => [l, { total: 0, noise: 0, payments: 0 }]));
  const totals = new Map(); // asset → confirmed, non-noise sum
  for (const t of txs) {
    const c = counts[t.label];
    c.total++;
    if (t.label === 'not-x402') continue;
    if (t.noise) { c.noise++; continue; }
    c.payments++;
    if (t.label !== 'x402-confirmed') continue;
    const s = totals.get(t.asset) ?? { asset: t.asset, symbol: t.symbol, decimals: t.decimals, amount: 0n, count: 0 };
    s.amount += t.amount; s.count++; totals.set(t.asset, s);
  }
  return { counts, totals: [...totals.values()].sort((a, b) => b.count - a.count), txs };
}

// fetchJson(url) → parsed JSON, or null on 404. client: RPC client for token symbol/decimals reads.
export async function loadX402(network, { fetchJson, client, facilitators = FACILITATORS, tokenCache = new Map() }) {
  const watched = facilitators.filter(f => f.network === network);
  const sources = await mapLimit(watched, 4, async f => {
    const url = `${NETWORKS[network].horizon}/accounts/${f.account}/transactions?order=desc&limit=${HORIZON_PAGE}`;
    try {
      const body = await fetchJson(url);
      return { ...f, records: body?._embedded?.records ?? [], error: body ? null : 'account not found' };
    } catch (e) { return { ...f, records: [], error: e.message }; }
  });

  const classified = sources.flatMap(s => s.records).map(r => [r, classifyRecord(r, network, facilitators)]);
  const tokens = new Map(Object.entries(await readTokens(client, tokenCache, classified.map(([, c]) => c.asset))));
  const rows = classified.map(([r, c]) => toRow(r, c, tokens));
  return {
    network,
    fetchedAt: new Date().toISOString(),
    perAccountLimit: HORIZON_PAGE,
    facilitators: sources.map(({ records: rs, ...f }) => ({
      ...f, fetched: rs.length,
      oldest: rs.at(-1)?.created_at ?? null, newest: rs[0]?.created_at ?? null,
    })),
    ...summarize(rows),
  };
}
