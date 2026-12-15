// npm run dev: serve the page and the JSON API on http://localhost:$PORT (default 8402).
import { createServer } from 'node:http';
import { createHandler } from './api.js';
import { createLoaders } from './loaders.js';

const PORT = Number(process.env.PORT ?? 8402);
const { channels, x402 } = createLoaders();

createServer(createHandler({ channels, x402 })).listen(PORT, () => {
  console.log(`orbit-ledger on http://localhost:${PORT}`);
  // Warm the caches so the first page view does not wait for the scan.
  for (const load of [...Object.values(channels), ...Object.values(x402)]) {
    load().catch(e => console.error('warm-up failed:', e.message));
  }
});
