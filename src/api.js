// HTTP handler: JSON API + the static page. No framework.
import { readFile } from 'node:fs/promises';
import { StrKey } from '@stellar/stellar-sdk';
import { NETWORKS, parseNetwork } from './stellar.js';
import { channelsForRecipient } from './mpp/channels.js';

// Serve the last value while a refresh runs; one refresh at a time; keep the old value if it fails.
export function cached(ttlMs, load) {
  let value = null, at = 0, inflight = null, lastError = null;
  return async () => {
    if (value && Date.now() - at < ttlMs) return value;
    inflight ??= load()
      .then(v => { value = v; at = Date.now(); lastError = null; return v; })
      .catch(e => { lastError = e; if (!value) throw e; return value; })
      .finally(() => { inflight = null; });
    return value ? { ...value, ...(lastError && { staleBecause: lastError.message }) } : inflight;
  };
}

const json = (value) => JSON.stringify(value, (k, v) => {
  if (typeof v === 'bigint') return v.toString();
  if (v?.type === 'Buffer' && Array.isArray(v.data)) return Buffer.from(v.data).toString('hex');
  return v;
}, 1);

const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/og.png': ['og.png', 'image/png'],
};

class BadRequest extends Error {}

export const isAddress = a => StrKey.isValidEd25519PublicKey(a) || StrKey.isValidContract(a);

// /api/channels?to=&contract= on a snapshot. Also used by `npm run check`.
export function channelsView(snap, { to = null, contract = null } = {}) {
  if (to !== null && !isAddress(to)) throw new BadRequest('to must be a G… or C… address');
  if (contract !== null && !StrKey.isValidContract(contract)) throw new BadRequest('contract must be a C… address');
  let list = snap.channels;
  if (to) list = channelsForRecipient(list, to);
  if (contract) list = list.filter(c => c.contract === contract);
  return { ...snap, ...(to && { to, atRisk: list.filter(c => c.atRisk).length }), channels: list };
}

// channels[network](), x402[network](): cached loaders returning the snapshots.
export function createHandler({ channels, x402 }) {
  const routes = {
    async '/api/channels'(q, network) {
      const snap = await channels[network]();
      return channelsView(snap, { to: q.get('to'), contract: q.get('contract') });
    },
    async '/api/x402'(q, network) { return x402[network](); },
  };

  return async (req, res) => {
    const url = new URL(req.url, 'http://local');
    const send = (status, body, type = 'application/json; charset=utf-8') => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'access-control-allow-origin': '*' });
      res.end(body);
    };
    try {
      if (req.method !== 'GET') return send(405, json({ error: 'GET only' }));
      if (STATIC[url.pathname]) {
        const [file, type] = STATIC[url.pathname];
        return send(200, await readFile(new URL(`../public/${file}`, import.meta.url)), type);
      }
      const route = routes[url.pathname];
      if (!route) return send(404, json({ error: 'not found', endpoints: Object.keys(routes) }));
      let network;
      try { network = parseNetwork(url.searchParams.get('network') ?? 'testnet'); } catch (e) { throw new BadRequest(e.message); }
      const body = await route(url.searchParams, network);
      return send(200, json({ explorer: NETWORKS[network].explorer, ...body }));
    } catch (e) {
      return send(e instanceof BadRequest ? 400 : 502, json({ error: e.message }));
    }
  };
}
