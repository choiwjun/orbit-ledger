// Known x402 facilitator accounts, each with the evidence that ties it to the facilitator.
// role 'source': the facilitator signs the inner transaction itself.
// role 'fee': the facilitator pays the fee-bump; the inner source is a rotating channel account.
export const FACILITATORS = [
  {
    id: 'coinbase', network: 'testnet', role: 'source',
    account: 'GC6CSXBV4C6RL3HEDTW57KXYXSSXKAWKGYDEOSATXM3XNKXSR2VRYN3K',
    evidence: 'Coinbase CDP x402 /supported signer for stellar:testnet; inner source of tx 1807f4a5…',
  },
  {
    id: 'openzeppelin', network: 'testnet', role: 'fee',
    account: 'GA6THKUY2XJZOBRFMEQMMEADSCQLCZ2QMQWAWMMDXBTE7SARKAXVH7TL',
    evidence: 'fee-bump payer of our own settle via channels.openzeppelin.com/x402/testnet (tx ef45000d…)',
  },
];
