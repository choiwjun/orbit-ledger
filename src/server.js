// npm run dev: serve the page and the JSON API on http://localhost:$PORT (default 8402).
import { createServer } from 'node:http';
import { createHandler, cached } from './api.js';
import { readArchive } from './archive.js';
import { NETWORKS, createRpcClient } from './stellar.js';
import { createChannelIndex } from './mpp/index.js';
import { loadX402 } from './x402/feed.js';

const PORT = Number(process.env.PORT ?? 8402);
const CHANNELS_TTL_MS = 30_000, X402_TTL_MS = 60_000;

async function fetchJson(url) {
  const r = await fetch(url, { headers: { accept: 'application/json' } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${url} → HTTP ${r.status}`);
  return r.json();
}

const channels = {}, x402 = {};
for (const network of Object.keys(NETWORKS)) {
  const client = createRpcClient(network);
  const index = createChannelIndex({ network, client, archive: readArchive(network) });
  const tokenCache = new Map();
  channels[network] = cached(CHANNELS_TTL_MS, () => index.refresh());
  x402[network] = cached(X402_TTL_MS, () => loadX402(network, { fetchJson, client, tokenCache }));
}

createServer(createHandler({ channels, x402 })).listen(PORT, () => {
  console.log(`orbit-ledger on http://localhost:${PORT}`);
  // Warm the caches so the first page view does not wait for the scan.
  for (const load of [...Object.values(channels), ...Object.values(x402)]) {
    load().catch(e => console.error('warm-up failed:', e.message));
  }
});
