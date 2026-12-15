// The live data loaders, shared by the dev server and the static site build.
import { cached } from './api.js';
import { readArchive } from './archive.js';
import { NETWORKS, createRpcClient } from './stellar.js';
import { createChannelIndex } from './mpp/index.js';
import { loadX402 } from './x402/feed.js';

const CHANNELS_TTL_MS = 30_000, X402_TTL_MS = 60_000;

async function fetchJson(url) {
  const r = await fetch(url, { headers: { accept: 'application/json' } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${url} → HTTP ${r.status}`);
  return r.json();
}

export function createLoaders() {
  const channels = {}, x402 = {};
  for (const network of Object.keys(NETWORKS)) {
    const client = createRpcClient(network);
    const index = createChannelIndex({ network, client, archive: readArchive(network) });
    const tokenCache = new Map();
    channels[network] = cached(CHANNELS_TTL_MS, () => index.refresh());
    x402[network] = cached(X402_TTL_MS, () => loadX402(network, { fetchJson, client, tokenCache }));
  }
  return { channels, x402 };
}
