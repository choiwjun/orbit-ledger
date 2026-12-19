// Is any MPP channel that pays this seller at risk? For cron.
// usage: npm run check -- <seller address> [testnet|mainnet]
// Prints one line per channel at risk. Exit 1 if any, 0 if none, 2 if the lookup fails.
import { createRpcClient, parseNetwork } from '../src/stellar.js';
import { createChannelIndex } from '../src/mpp/index.js';
import { readArchive } from '../src/archive.js';
import { check } from '../src/check.js';

const [to, name = 'testnet'] = process.argv.slice(2);
let network;
try { network = parseNetwork(name); } catch (e) { console.error(e.message); process.exit(2); }
process.exitCode = await check({
  to,
  loadSnapshot: () => createChannelIndex({ network, client: createRpcClient(network), archive: readArchive(network) }).refresh(),
});
