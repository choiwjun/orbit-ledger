// Testnet only: pay one x402 "exact" payment through the OpenZeppelin facilitator (verify + settle).
import { Keypair, Asset, Networks } from '@stellar/stellar-sdk';
import { x402Client } from '@x402/core/client';
import { createEd25519Signer } from '@x402/stellar';
import { ExactStellarScheme } from '@x402/stellar/exact/client';
import { readFileSync, writeFileSync } from 'node:fs';
const keys = JSON.parse(readFileSync(process.env.KEYS_FILE, 'utf8'));
const apiKey = readFileSync(process.env.OZ_KEY_FILE, 'utf8').trim();
const BASE = 'https://channels.openzeppelin.com/x402/testnet';
const payer = Keypair.fromSecret(keys.from), payTo = Keypair.fromSecret(keys.to).publicKey();
const requirements = { scheme: 'exact', network: 'stellar:testnet', asset: process.env.ASSET || Asset.native().contractId(Networks.TESTNET), amount: process.env.AMT || '1000000', payTo, maxTimeoutSeconds: 120, extra: { areFeesSponsored: true } };
const client = new x402Client().setSpendControls({ allowedAssets: true }).register('stellar:*', new ExactStellarScheme(createEd25519Signer(payer.secret(), 'stellar:testnet')));
const paymentRequired = { x402Version: 2, resource: { url: 'https://example.invalid/orbit-ledger-demo', description: 'orbit-ledger testnet demo', mimeType: 'application/json' }, accepts: [requirements] };
const paymentPayload = await client.createPaymentPayload(paymentRequired);
const post = async (p) => { const r = await fetch(`${BASE}/${p}`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` }, body: JSON.stringify({ x402Version: 2, paymentPayload, paymentRequirements: requirements }) }); return [r.status, await r.json().catch(() => null)]; };
const v = await post('verify'); console.log('verify', JSON.stringify(v));
if (v[1]?.isValid) { const s = await post('settle'); console.log('settle', JSON.stringify(s)); if (process.env.LOG_FILE && s[1]?.transaction) writeFileSync(process.env.LOG_FILE, `${new Date().toISOString()}\tx402_settle\tpayer ${payer.publicKey()} payTo ${payTo} amount ${requirements.amount} asset ${requirements.asset} tx ${s[1].transaction}\n`, { flag: 'a' }); }
