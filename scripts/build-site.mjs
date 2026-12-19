// npm run build:site → site/: the page plus a JSON snapshot of every API answer, for static hosting.
// The page sees <html data-snapshot="…"> and reads site/api/*.json instead of the live /api.
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { createHandler } from '../src/api.js';
import { createLoaders } from '../src/loaders.js';
import { NETWORKS } from '../src/stellar.js';

const out = new URL('../site/', import.meta.url);
const pub = name => new URL(`../public/${name}`, import.meta.url);
const handler = createHandler(createLoaders());

// Call the real handler in-process so the snapshot is byte-for-byte what /api returns.
function get(path) {
  return new Promise((resolve, reject) => {
    let status = 0;
    handler({ method: 'GET', url: path }, {
      writeHead(s) { status = s; },
      end(body) { status === 200 ? resolve(String(body)) : reject(new Error(`${path} → ${status}: ${body}`)); },
    });
  });
}

const snapshotAt = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
await rm(out, { recursive: true, force: true });
await mkdir(new URL('api/', out), { recursive: true });
for (const network of Object.keys(NETWORKS)) {
  for (const kind of ['channels', 'x402']) {
    const body = JSON.parse(await get(`/api/${kind}?network=${network}`));
    if (body.staleBecause) throw new Error(`${kind} ${network}: ${body.staleBecause}`);
    await writeFile(new URL(`api/${kind}-${network}.json`, out), JSON.stringify({ snapshotAt, ...body }));
  }
}
const html = (await readFile(pub('index.html'), 'utf8'))
  .replace('<html lang="en">', `<html lang="en" data-snapshot="${snapshotAt}">`)
  .replaceAll('href="/style.css"', 'href="style.css"').replaceAll('src="/app.js"', 'src="app.js"');
if (!html.includes('data-snapshot')) throw new Error('index.html: <html lang="en"> not found');
await writeFile(new URL('index.html', out), html);
for (const f of ['app.js', 'style.css', 'og.png']) await writeFile(new URL(f, out), await readFile(pub(f)));
console.log(`site/ built, snapshot ${snapshotAt}`);
process.exit(0);
