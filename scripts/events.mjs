import { rpc, nativeToScVal, scValToNative } from '@stellar/stellar-sdk';
const [net, contract, start] = process.argv.slice(2);
const server = new rpc.Server(net === 'mainnet' ? 'https://mainnet.sorobanrpc.com' : 'https://soroban-testnet.stellar.org');
const r = await server.getEvents({ startLedger: +start, filters: [{ type: 'contract', contractIds: [contract] }], limit: 100 });
const j = (v) => JSON.stringify(v, (k, x) => typeof x === 'bigint' ? x.toString() : (x instanceof Uint8Array ? Buffer.from(x).toString('hex') : x));
for (const e of r.events) console.log(e.ledger, e.txHash, j(e.topic.map(scValToNative)), j(scValToNative(e.value)));
