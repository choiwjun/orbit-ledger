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

// The contract itself refused the call (no such function, wrong contract type, missing contract).
// This is a real answer. Every other failure only says that the RPC did not answer.
export class ContractCallError extends Error {}

// A busy public RPC says so in three ways: HTTP 429 or 5xx, a JSON-RPC "preflight queue full; retry
// later", or no response at all.
function isBusy(e) {
  if (e instanceof ContractCallError) return false;
  if (e?.response?.status) return e.response.status === 429 || e.response.status >= 500;
  return /queue full|retry later/i.test(e?.message ?? '') || Boolean(e?.request);
}

// mainnet.sorobanrpc.com refused reads for about 7 seconds after a burst (measured 2026-12-28), so the
// waits add up to more than that.
const RETRY_WAITS_MS = [500, 1500, 4000, 8000];

// One per client. A busy answer to any call holds back all of them, so parallel reads do not keep
// hitting a limit that is already reached.
function createRetry(waits) {
  let resumeAt = 0;
  const turn = async () => { for (let ms; (ms = resumeAt - Date.now()) > 0;) await new Promise(done => setTimeout(done, ms)); };
  return async call => {
    for (const wait of waits) {
      await turn();
      try { return await call(); } catch (e) { if (!isBusy(e)) throw e; }
      resumeAt = Math.max(resumeAt, Date.now() + wait);
    }
    await turn();
    return call();
  };
}

// The RPC surface the indexers use. Tests replace it with a fake built from fixtures.
export function createRpcClient(network, { server = new rpc.Server(NETWORKS[network].rpc), waits = RETRY_WAITS_MS } = {}) {
  const { passphrase } = NETWORKS[network];
  const retry = createRetry(waits);
  return {
    getHealth: () => retry(() => server.getHealth()),
    // Raw JSON (topic/value stay base64 XDR) so pages can be stored as fixtures and archives as-is.
    getEvents: request => retry(() => server._getEvents(request)),
    // Read-only contract call. Resolves to the native return value. Rejects with ContractCallError if
    // the contract refuses the call, and with the RPC's own error if the RPC stays busy.
    async read(contractId, fn, ...args) {
      const tx = new TransactionBuilder(new Account(PROBE_SOURCE, '0'), { fee: '100', networkPassphrase: passphrase })
        .addOperation(new Contract(contractId).call(fn, ...args)).setTimeout(30).build();
      const sim = await retry(() => server.simulateTransaction(tx));
      if (!rpc.Api.isSimulationSuccess(sim)) throw new ContractCallError(`${fn}() failed on ${contractId}: ${sim.error ?? 'no result'}`);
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
// If the RPC did not answer, this result has no symbol, and the next call reads the token again.
export function readTokenInfo(client, cache, token) {
  if (!cache.has(token)) {
    const field = fn => client.read(token, fn).catch(e => {
      if (!(e instanceof ContractCallError)) cache.delete(token);
      return null;
    });
    cache.set(token, Promise.all([field('symbol'), field('decimals')])
      .then(([symbol, decimals]) => ({ symbol: symbol === 'native' ? 'XLM' : symbol, decimals: decimals === null ? 7 : Number(decimals) })));
  }
  return cache.get(token);
}

export async function readTokens(client, cache, tokens) {
  const list = [...new Set(tokens)].filter(Boolean);
  const infos = await mapLimit(list, 4, t => readTokenInfo(client, cache, t));
  return Object.fromEntries(list.map((t, i) => [t, infos[i]]));
}
