import { TransactionBuilder, Networks, Address, scValToNative } from '@stellar/stellar-sdk';
import { FACILITATORS } from './facilitators.js';

const PASSPHRASE = { testnet: Networks.TESTNET, mainnet: Networks.PUBLIC };

// x402 "exact" on Stellar: one SEP-41 transfer(from, to, amount), authorised by the payer's
// address-credential auth entry, submitted by someone other than the payer (the facilitator).
export function classifyX402(envelopeXdr, network, facilitators = FACILITATORS) {
  const tx = TransactionBuilder.fromXDR(envelopeXdr, PASSPHRASE[network]);
  const inner = tx.innerTransaction ?? tx;
  const feeSource = tx.feeSource ?? inner.source;
  const op = inner.operations.length === 1 ? inner.operations[0] : null;
  const call = op?.type === 'invokeHostFunction' ? op.func?.invokeContract : null;
  if (!call || String(call.functionName) !== 'transfer' || call.args.length !== 3) return { kind: 'other' };

  const [from, to, amount] = call.args.map(scValToNative);
  const payerSignedAuth = op.auth.some(a => a.credentials?.type?.startsWith('sorobanCredentialsAddress'));
  if (!payerSignedAuth || from === inner.source) return { kind: 'other' };

  const signer = { source: inner.source, fee: feeSource };
  const facilitator = facilitators.find(f => f.network === network && signer[f.role] === f.account);
  return {
    kind: facilitator ? 'x402' : 'x402-likely',
    facilitator: facilitator?.id ?? null,
    asset: Address.fromScAddress(call.contractAddress).toString(),
    from, to, amount: BigInt(amount),
    selfPayment: from === to,
  };
}
