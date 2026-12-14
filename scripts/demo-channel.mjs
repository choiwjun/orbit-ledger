// Testnet only: open a one-way-channel, settle a signed commitment, close_start, refund.
import { rpc, Keypair, Networks, TransactionBuilder, Operation, Address, nativeToScVal, scValToNative, Contract, Asset, hash, StrKey } from '@stellar/stellar-sdk';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const RPC = 'https://soroban-testnet.stellar.org', PASS = Networks.TESTNET;
const WASM = 'fa20901bbf72ffb32f8ffbf366b0b713191708ba93fac2e3127c18e6f7277bc4'; // one-way-channel wasm already on testnet
const KEYS = process.env.KEYS_FILE; const LOG = process.env.LOG_FILE;
const server = new rpc.Server(RPC);
const log = (k, v) => { console.log(k, v); if (LOG) writeFileSync(LOG, `${new Date().toISOString()}\t${k}\t${v}\n`, { flag: 'a' }); };
let keys = existsSync(KEYS) ? JSON.parse(readFileSync(KEYS, 'utf8')) : null;
if (!keys) {
  const f = Keypair.random(), t = Keypair.random();
  keys = { from: f.secret(), to: t.secret() }; writeFileSync(KEYS, JSON.stringify(keys), { mode: 0o600 });
  for (const kp of [f, t]) { const r = await fetch(`https://friendbot.stellar.org/?addr=${kp.publicKey()}`); log('friendbot', `${kp.publicKey()} ${r.status}`); }
}
const F = Keypair.fromSecret(keys.from), T = Keypair.fromSecret(keys.to);
const xlm = Asset.native().contractId(PASS);
async function send(kp, op) {
  const acc = await server.getAccount(kp.publicKey());
  let tx = new TransactionBuilder(acc, { fee: '1000000', networkPassphrase: PASS }).addOperation(op).setTimeout(60).build();
  tx = await server.prepareTransaction(tx); tx.sign(kp);
  const s = await server.sendTransaction(tx); if (s.status === 'ERROR') throw new Error(JSON.stringify(s.errorResult));
  const r = await server.pollTransaction(s.hash, { attempts: 30 }); if (r.status !== 'SUCCESS') throw new Error(`${s.hash} ${r.status}`);
  return { hash: s.hash, r };
}
async function read(contract, fn, ...args) {
  const acc = await server.getAccount(F.publicKey());
  const tx = new TransactionBuilder(acc, { fee: '100', networkPassphrase: PASS }).addOperation(new Contract(contract).call(fn, ...args)).setTimeout(30).build();
  const s = await server.simulateTransaction(tx); if (!rpc.Api.isSimulationSuccess(s)) throw new Error(s.error); return scValToNative(s.result.retval);
}
const step = process.argv[2];
const state = existsSync(KEYS + '.state') ? JSON.parse(readFileSync(KEYS + '.state', 'utf8')) : {};
const save = () => writeFileSync(KEYS + '.state', JSON.stringify(state));
const i128 = n => nativeToScVal(BigInt(n), { type: 'i128' });
if (step === 'open') {
  const DEPOSIT = 50_000_000n, RWP = +(process.env.RWP || 24);
  const op = Operation.createCustomContract({ address: Address.fromString(F.publicKey()), wasmHash: Buffer.from(WASM, 'hex'), salt: hash(Buffer.from(String(Date.now()))),
    constructorArgs: [Address.fromString(xlm).toScVal(), Address.fromString(F.publicKey()).toScVal(), nativeToScVal(F.rawPublicKey(), { type: 'bytes' }), Address.fromString(T.publicKey()).toScVal(), i128(DEPOSIT), nativeToScVal(RWP, { type: 'u32' })] });
  const { hash: h, r } = await send(F, op);
  state.channel = scValToNative(r.returnValue); save();
  log('open', `${state.channel} tx ${h} deposit ${DEPOSIT} rwp ${RWP} from ${F.publicKey()} to ${T.publicKey()}`);
}
if (step === 'settle') {
  const amt = BigInt(process.env.AMT || 12_000_000);
  const bytes = await read(state.channel, 'prepare_commitment', i128(amt));
  const sig = F.sign(Buffer.from(bytes));
  const { hash: h } = await send(T, new Contract(state.channel).call('settle', i128(amt), nativeToScVal(sig, { type: 'bytes' })));
  log('settle', `${state.channel} amount ${amt} tx ${h}`);
}
if (step === 'close_start') { const { hash: h } = await send(F, new Contract(state.channel).call('close_start')); log('close_start', `${state.channel} tx ${h}`); }
if (step === 'refund') { const { hash: h } = await send(F, new Contract(state.channel).call('refund')); log('refund', `${state.channel} tx ${h}`); }
if (step === 'show') { for (const fn of ['balance', 'deposited', 'withdrawn', 'refund_waiting_period']) console.log(fn, String(await read(state.channel, fn))); }
