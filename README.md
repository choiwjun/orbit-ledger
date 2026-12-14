# orbit-ledger

A map of agent payments on Stellar: **x402** settlements and **MPP one-way payment channels**, with every number linked to a transaction hash.

Status: early. Built for Stellar Hacks: Full Orbit (work started 2026-12-15).

## Prior work

[Vellar explorer](https://github.com/Vellar-Wallet/vellar-explorer) ([live](https://vellar-explorer.vercel.app)) already indexes x402 payments on Stellar. orbit-ledger does not try to replace it. What is new here:

- **MPP channels.** Each one-way-channel contract's life: open → withdraw → close → refund, with the deposit, the settled amount, the balance, and how many ledgers remain before the funder can take back the unsettled balance.
- **Who settled an x402 payment.** Known facilitator accounts, each with the evidence that ties it to the facilitator (`src/x402/facilitators.js`).

## Why counting by event topic alone is wrong

`getEvents` can filter by topic without a contract ID. But `open`, `close`, `withdraw` and `refund` are common names. On mainnet, a 7-day scan (2026-12-15) found 32,777 matching events from 22 contracts, and **none** of them was a payment channel. orbit-ledger keeps a contract only when its `refund_waiting_period()` call succeeds.

| Network | Topic matches | Contracts | Real channels |
|-|-|-|-|
| testnet | 1,563 | 172 | 21 |
| mainnet | 32,777 | 22 | 0 |

## x402: two facilitator shapes

| Facilitator | How it shows on chain | Example (testnet) |
|-|-|-|
| Coinbase | facilitator signs the inner transaction | `1807f4a5…` |
| OpenZeppelin | rotating channel account signs; a fixed account pays the fee-bump | `ef45000d…` |

OpenZeppelin's `/supported` endpoint lists signer `GCNJB6V5…`, but our own settle was paid by `GA6THKUY…`. Matching on the `/supported` signer alone would miss it.

## Try it

```sh
npm install
npm test                         # x402 classifier on real testnet transactions
node scripts/scan.mjs testnet    # count real MPP channels in the RPC window
node scripts/scan.mjs mainnet
```

`scripts/demo-channel.mjs` and `scripts/demo-x402.mjs` open a testnet channel and pay one x402 payment. They need `KEYS_FILE` (a JSON file with two testnet secret keys, created on first run with friendbot) and `OZ_KEY_FILE` (an OpenZeppelin Channels testnet API key). Keep both files outside the repository.

## License

Apache-2.0
