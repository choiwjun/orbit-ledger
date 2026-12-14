// Count one-way-channel (MPP) contracts seen in the RPC retention window.
// Step 1: getEvents by topic only (no contract ID). Step 2: keep a contract only if
// refund_waiting_period() simulates successfully, because other contracts emit "withdraw" etc. too.
import { rpc, nativeToScVal, scValToNative, Contract, TransactionBuilder, Account, Networks } from '@stellar/stellar-sdk';

const NET = process.argv[2] ?? 'testnet';
const URL = NET === 'mainnet' ? (process.env.RPC_MAINNET ?? 'https://mainnet.sorobanrpc.com') : 'https://soroban-testnet.stellar.org';
const PASS = NET === 'mainnet' ? Networks.PUBLIC : Networks.TESTNET;
const TOPICS = ['open', 'close', 'withdraw', 'refund'];
const server = new rpc.Server(URL);

const health = await server.getHealth();
console.log(NET, 'ledgers', health.oldestLedger, '→', health.latestLedger);
const filters = [{ type: 'contract', topics: TOPICS.map(t => [nativeToScVal(t, { type: 'symbol' }).toXDR('base64'), '**']) }];

const events = [];
let page = await server.getEvents({ filters, startLedger: health.oldestLedger + 1, limit: 1000 });
let empty = 0;
while (empty < 3) {
  events.push(...page.events);
  empty = page.events.length ? 0 : empty + 1;
  const next = await server.getEvents({ filters, cursor: page.cursor, limit: 1000 });
  if (next.cursor === page.cursor && !next.events.length) break;
  page = next;
}

const byContract = new Map();
for (const e of events) {
  const c = e.contractId.toString();
  const s = byContract.get(c) ?? { open: 0, close: 0, withdraw: 0, refund: 0, txs: [] };
  s[scValToNative(e.topic[0])]++; s.txs.push(e.txHash); byContract.set(c, s);
}

const probe = new Account('GAAZI4TCR3TY5OJHCTJC2A4QSY6CJWJH5IAJTGKIN2ER7LBNVKOCCWN7', '0');
const channels = [];
for (const [c, s] of byContract) {
  const tx = new TransactionBuilder(probe, { fee: '100', networkPassphrase: PASS })
    .addOperation(new Contract(c).call('refund_waiting_period')).setTimeout(30).build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationSuccess(sim)) channels.push({ contract: c, ...s, txs: s.txs.slice(0, 3) });
}
for (const ch of channels) console.log('CHANNEL', JSON.stringify(ch));
console.log(`topic events ${events.length}, contracts ${byContract.size}, verified channels ${channels.length}`);
