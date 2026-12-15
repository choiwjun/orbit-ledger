// Count MPP one-way channels in the RPC retention window (about 7 days), from the command line.
// usage: node scripts/scan.mjs [testnet|mainnet]
import { createRpcClient, parseNetwork } from '../src/stellar.js';
import { createChannelIndex } from '../src/mpp/index.js';

const network = parseNetwork(process.argv[2] ?? 'testnet');
const snap = await createChannelIndex({ network, client: createRpcClient(network) }).refresh();
console.log(`${network} ledgers ${snap.window.fromLedger} → ${snap.window.toLedger} (scanned ${snap.scannedAt})`);
for (const c of snap.channels) {
  console.log('CHANNEL', c.contract, c.state, `deposit ${c.deposit?.amount ?? '?'} settled ${c.settled.amount} refunded ${c.refunded.amount} balance ${c.balance ?? '?'}`, `events ${c.events.map(e => e.type).join(',')}`);
}
console.log(`topic events ${snap.topicEvents}, contracts ${snap.topicContracts}, topic-only contracts ${snap.topicOnlyContracts}, verified channels ${snap.channelContractsInWindow}`);
