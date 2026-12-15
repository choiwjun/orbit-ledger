// Known x402 facilitator accounts, each with the public source that ties it to the facilitator.
// role 'source': the facilitator signs the inner transaction itself.
// role 'fee':    the facilitator pays the fee-bump; the inner source is a rotating channel account.
// role 'watch':  listed by a facilitator but also relays non-x402 calls. Its transactions are
//                fetched and classified, but its signature alone never makes a payment "confirmed".
// Add an account only with a source anyone can check. Never guess.
export const FACILITATORS = [
  {
    id: 'coinbase', network: 'testnet', role: 'source',
    account: 'GC6CSXBV4C6RL3HEDTW57KXYXSSXKAWKGYDEOSATXM3XNKXSR2VRYN3K',
    source: 'https://x402.org/facilitator/supported',
    evidence: 'listed under signers["stellar:*"] (facilitator supports stellar:testnet only); inner source of tx 1807f4a5…',
  },
  {
    id: 'coinbase', network: 'testnet', role: 'fee',
    account: 'GC5OLUZ4WANPN6VT7YGTK2SRMZG762KOVKJXHWIO4K57UBASO2FMNRET',
    source: 'https://x402.org/facilitator/supported',
    evidence: 'listed under signers["stellar:*"]; fee-bump payer of tx 1807f4a5…',
  },
  {
    id: 'openzeppelin', network: 'testnet', role: 'fee',
    account: 'GA6THKUY2XJZOBRFMEQMMEADSCQLCZ2QMQWAWMMDXBTE7SARKAXVH7TL',
    source: 'https://stellar.expert/explorer/testnet/tx/ef45000ddebd4f31015a80c718285dc88483aee9e2336d00060a11596d189e91',
    evidence: 'fee-bump payer of our own settle through channels.openzeppelin.com/x402/testnet (scripts/demo-x402.mjs)',
  },
  {
    id: 'openzeppelin', network: 'testnet', role: 'watch',
    account: 'GCNJB6V5YIODDSSCWXZ2VOKMRPRVZ2V723RRQS6STXE6NWTGVOJY35CN',
    source: 'https://channels.openzeppelin.com/x402/testnet/supported',
    evidence: 'signers["stellar:testnet"] (needs a free key from channels.openzeppelin.com/testnet/gen); also fee-bumps swaps, wallet admin calls, etc.',
  },
  // Mainnet. Coinbase is absent on purpose: CDP's network table (docs.cdp.coinbase.com/x402/seller/facilitator)
  // lists no Stellar network, and x402.org/facilitator supports stellar:testnet only (checked 2026-12-15).
  {
    id: 'openzeppelin', network: 'mainnet', role: 'fee',
    account: 'GA5SXMFJTUPTZRIEKM6XZLCYOZRMUEE6KGAHL3GXDBG64DYOUIWYIF3M',
    source: 'https://github.com/stellar/x402-stellar/issues/17',
    evidence: '"Our facilitator\'s fee-bump account is: GA5SXMFJ…" (OpenZeppelin Channels / Built on Stellar); mainnet /supported quoted in github.com/OpenZeppelin/relayer-plugin-x402-facilitator/issues/47',
  },
  {
    id: 'rail402', network: 'mainnet', role: 'fee',
    account: 'GDNEMVVIZENA2WNMGIBPFUNMIKTLDLUFUXKEIG6DYZWHJVFDSWICCFJY',
    source: 'https://mainnet.rail402.dev/supported',
    evidence: 'signers["stellar:*"] (public, no key); role "sponsor" per github.com/tolgayayci/rail402 packages/x402-index/registry/pubnet.json',
  },
  {
    id: 'rail402', network: 'mainnet', role: 'source',
    account: 'GDFMK6TN73MBZQDMTFCIQNSKZQI67UK25KSHWB5PHQBPQQFWOYKHCDPX',
    source: 'https://mainnet.rail402.dev/supported',
    evidence: 'signers["stellar:*"]; channel account (inner source) per the same registry',
  },
  {
    id: 'rail402', network: 'mainnet', role: 'source',
    account: 'GD44GZFNUPCFXL3HRNKVXPFR3ASCT7CWNPY3OJILP25BCWUYYYUQ5PWY',
    source: 'https://mainnet.rail402.dev/supported',
    evidence: 'signers["stellar:*"]; channel account (inner source) per the same registry',
  },
  {
    id: 'vellar', network: 'mainnet', role: 'fee',
    account: 'GBB7PVDR642MJSALMD3PN4SAPZHUJP555XQMFJJNUH3AN33UQY7FVL3H',
    source: 'https://github.com/Vellar-Wallet/vellar-facilitator/blob/main/docs/accounts.md',
    evidence: '"Mainnet sponsor (fee payer). Funds network fees for all stellar:pubnet settlements"',
  },
];
