// Network settings and the few RPC/Horizon calls orbit-ledger makes.
import { rpc, Networks, Account, Contract, TransactionBuilder, scValToNative } from '@stellar/stellar-sdk';

export const NETWORKS = {
  testnet: {
    rpc: 'https://soroban-testnet.stellar.org',
    horizon: 'https://horizon-testnet.stellar.org',
    passphrase: Networks.TESTNET,
    explorer: 'https://stellar.expert/explorer/testnet',
  },
  mainnet: {
    rpc: process.env.RPC_MAINNET ?? 'https://mainnet.sorobanrpc.com',
    horizon: 'https://horizon.stellar.org',
    passphrase: Networks.PUBLIC,
    explorer: 'https://stellar.expert/explorer/public',
  },
};

export function parseNetwork(name) {
  if (!Object.hasOwn(NETWORKS, name)) throw new RangeError(`unknown network "${name}" (use testnet or mainnet)`);
  return name;
}

export const txLink = (network, hash) => `${NETWORKS[network].explorer}/tx/${hash}`;

// Ledger sequence encoded in a getEvents cursor ("<toid>-<event index>", toid = ledger << 32 | ...).
export const cursorLedger = cursor => Number(BigInt(cursor.split('-')[0]) >> 32n);

// Any funded-or-not account works as the source of a read-only simulation.
const PROBE_SOURCE = 'GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7';

// The RPC surface the indexers use. Tests replace it with a fake built from fixtures.
export function createRpcClient(network) {
  const { rpc: url, passphrase } = NETWORKS[network];
  const server = new rpc.Server(url);
  return {
    getHealth: () => server.getHealth(),
    // Raw JSON (topic/value stay base64 XDR) so pages can be stored as fixtures and archives as-is.
    getEvents: request => server._getEvents(request),
    // Read-only contract call. Resolves to the native return value; rejects if the call fails.
    async read(contractId, fn, ...args) {
      const tx = new TransactionBuilder(new Account(PROBE_SOURCE, '0'), { fee: '100', networkPassphrase: passphrase })
        .addOperation(new Contract(contractId).call(fn, ...args)).setTimeout(30).build();
      const sim = await server.simulateTransaction(tx);
      if (!rpc.Api.isSimulationSuccess(sim)) throw new Error(`${fn}() failed on ${contractId}: ${sim.error ?? 'no result'}`);
      return scValToNative(sim.result.retval);
    },
  };
}

// Walk every page of getEvents from startLedger to the latest ledger.
// Each page scans a bounded ledger range, so an empty page does not mean the end:
// stop only when the cursor has reached the latest ledger.
export async function* eventPages(client, { filters, startLedger, cursor, limit = 1000 }) {
  let page = await client.getEvents(cursor ? { filters, cursor, limit } : { filters, startLedger, limit });
  for (;;) {
    yield page;
    if (!page.cursor || cursorLedger(page.cursor) >= page.latestLedger) return;
    page = await client.getEvents({ filters, cursor: page.cursor, limit });
  }
}

// Run fn over items with at most `limit` calls in flight.
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const worker = async () => { while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); } };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// SEP-41 symbol/decimals, read once per token. cache: Map(token → Promise<{symbol, decimals}>).
export function readTokenInfo(client, cache, token) {
  if (!cache.has(token)) {
    cache.set(token, Promise.all([client.read(token, 'symbol').catch(() => null), client.read(token, 'decimals').catch(() => null)])
      .then(([symbol, decimals]) => ({ symbol: symbol === 'native' ? 'XLM' : symbol, decimals: decimals === null ? 7 : Number(decimals) })));
  }
  return cache.get(token);
}

export async function readTokens(client, cache, tokens) {
  const list = [...new Set(tokens)].filter(Boolean);
  const infos = await mapLimit(list, 4, t => readTokenInfo(client, cache, t));
  return Object.fromEntries(list.map((t, i) => [t, infos[i]]));
}
