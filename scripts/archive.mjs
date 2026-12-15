// Save the raw events of every verified channel to data/channels-<network>.json (merged with what
// is already there), so channels stay on the map after they leave the ~7-day RPC window.
// usage: node scripts/archive.mjs [testnet|mainnet]
import { readArchive, writeArchive } from '../src/archive.js';
import { createRpcClient, parseNetwork } from '../src/stellar.js';
import { createChannelIndex } from '../src/mpp/index.js';

const network = parseNetwork(process.argv[2] ?? 'testnet');
const before = readArchive(network);
const index = createChannelIndex({ network, client: createRpcClient(network), archive: before });
const snap = await index.refresh();
const events = index.rawEvents();
writeArchive(network, events);
console.log(`${network}: archive ${before.length} → ${events.length} events, ${snap.channels.length} channels (RPC ledger ${snap.latestLedger})`);
