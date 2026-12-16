# orbit-ledger

A map of agent payments on Stellar: **x402** settlements and **MPP one-way payment channels**. Every number on the page links to the transaction that moved the money.

Built for Stellar Hacks: Full Orbit. Work started 2026-12-15.

## Live demo

**https://choiwjun.github.io/orbit-ledger/** ([mainnet](https://choiwjun.github.io/orbit-ledger/?network=mainnet), [our demo channel's recipient](https://choiwjun.github.io/orbit-ledger/?network=testnet&to=GA33XL34YQ7GA5TTP4B54DJYWC523W4BQNMN3RPZKS5SD25QR3AD37KY))

This is a static copy of the page, hosted on GitHub Pages. `.github/workflows/pages.yml` runs `npm run build:site` on every push and on a schedule set to every 6 hours (GitHub can delay or skip scheduled runs). The build calls the same API code as `npm run dev` and saves each answer to `api/*.json`. The page shows the snapshot time at the top. If a scheduled build fails, the last snapshot stays up. For data from this minute, run it locally.

## How to run

Needs Node 20 or newer. You do not need keys or accounts.

```sh
git clone https://github.com/choiwjun/orbit-ledger && cd orbit-ledger
npm ci
npm test        # offline, real testnet/mainnet fixtures
npm run dev     # http://localhost:8402  (PORT=… to change)
```

Open http://localhost:8402. The first mainnet load takes about 15 seconds, because the server scans the full 7-day RPC window. After that, data is cached for 30 seconds (channels) and 60 seconds (x402).

Optional environment variables:

- `PORT` sets the port (default 8402).
- `RPC_MAINNET` sets the mainnet Soroban RPC (default `https://mainnet.sorobanrpc.com`).

Testnet uses `https://soroban-testnet.stellar.org`.

## What you see

**MPP payment channels** (testnet / mainnet toggle):

- Headline cards:
  - real channel contracts in the RPC window
  - contracts that only share the event names
  - matching events, with the ledger range scanned
- One row per channel:
  - state: `open`, `closing`, `refundable` or `refunded`
  - deposit, settled to the recipient, refunded to the funder, and live balance
  - when the funder can take the unsettled balance back
- Each amount links to its transaction on stellar.expert. Click a row to see the channel's event timeline.
- Our demo channel `CCZ6GSKQ…NHTF` is pinned first. Its full life is shown, with all four hashes:

  | Event | Ledger | Result | Tx |
  |-|-|-|-|
  | open | 6,248,468 | 5 XLM deposit, 24-ledger refund wait | `59ca57d0…` |
  | withdraw | 6,248,472 | 1.2 XLM to the recipient | `2aa3ee52…` |
  | close | 6,248,473 | effective at 6,248,497 | `55eb6a31…` |
  | refund | 6,248,499 | 3.8 XLM back to the funder | `43b48489…` |

- **Seller view:** enter a recipient (`to`) address to see only the channels that pay it. Channels that are `closing` or `refundable` with money still inside come first, soonest first. That is money the seller should claim before the funder takes it back. Try the demo recipient: `?network=testnet&to=GA33XL34YQ7GA5TTP4B54DJYWC523W4BQNMN3RPZKS5SD25QR3AD37KY`.

**x402 settlements:**

- The latest 200 transactions of each known facilitator account, classified as:
  - **x402 confirmed:** x402 shape, and a known facilitator signed the inner transaction or paid the fee-bump.
  - **x402 likely:** x402 shape, but no known facilitator signature.
  - **not x402**
- Test/noise is counted apart from real payments:
  - a payment from an address to itself
  - dust: at most 0.0001 of the token
- A facilitator table shows each account, its role, and the public source that ties it to the facilitator.

## Numbers (our runs, 2026-12-15 about 02:30 UTC)

### Why counting by event topic alone is wrong

`getEvents` can filter by topic without a contract ID. But `open`, `close`, `withdraw` and `refund` are common event names. orbit-ledger keeps a contract only when a simulated `refund_waiting_period()` call succeeds.

| Network | Ledgers scanned | Topic matches | Contracts | Real channels |
|-|-|-|-|-|
| testnet | 6,134,651 – 6,255,609 | 1,555 | 210 | **47** (29 refunded, 18 open) |
| mainnet | 65,881,177 – 66,002,137 | 32,747 | 22 | **0** |

On mainnet, none of the 22 contracts is a payment channel.

The first version of this README said 21 testnet channels. That number was wrong. The old scanner stopped after 3 empty pages, but one `getEvents` page only covers about 10,000 ledgers. A quiet stretch therefore looked like the end of the data. The scanner now pages until the cursor reaches the latest ledger. A test with eleven empty pages in a row guards this (`test/index.test.js`).

### x402 (latest 200 txs per facilitator account)

| Network | Confirmed payments | Likely | Test/noise | Not x402 | Confirmed volume |
|-|-|-|-|-|-|
| testnet | 263 (Coinbase 200, OpenZeppelin 63) | 45 | 137 (OpenZeppelin self-transfers) | 155 | 12.5615 USDC in 240 payments, 22.1033557 XLM in 23 |
| mainnet | 336 (rail402 305, OpenZeppelin 20, Vellar 11) | 0 | 207 (176 OpenZeppelin self-transfers, 31 rail402 dust) | 85 | 3.5971147 USDC in 336 payments |

These counts cover only the newest 200 transactions of each account. The date range differs by account:

- mainnet OpenZeppelin: since 2026-12-10
- rail402: since 2026-11-04
- Vellar: since 2026-09-13

They are a recent sample, not all-time totals.

### Facilitator accounts

| Facilitator | Network | Role | Account | Source |
|-|-|-|-|-|
| Coinbase | testnet | inner signer | `GC6CSXBV…YN3K` | https://x402.org/facilitator/supported |
| Coinbase | testnet | fee-bump payer | `GC5OLUZ4…NRET` | https://x402.org/facilitator/supported |
| OpenZeppelin | testnet | fee-bump payer | `GA6THKUY…H7TL` | our settle [`ef45000d…`](https://stellar.expert/explorer/testnet/tx/ef45000ddebd4f31015a80c718285dc88483aee9e2336d00060a11596d189e91) |
| OpenZeppelin | testnet | watch only | `GCNJB6V5…35CN` | https://channels.openzeppelin.com/x402/testnet/supported (needs a free key) |
| OpenZeppelin | mainnet | fee-bump payer | `GA5SXMFJ…IF3M` | https://github.com/stellar/x402-stellar/issues/17 |
| rail402 | mainnet | fee-bump payer | `GDNEMVVI…CFJY` | https://mainnet.rail402.dev/supported |
| rail402 | mainnet | inner signer | `GDFMK6TN…CDPX` | https://mainnet.rail402.dev/supported |
| rail402 | mainnet | inner signer | `GD44GZFN…5PWY` | https://mainnet.rail402.dev/supported |
| Vellar | mainnet | fee-bump payer | `GBB7PVDR…VL3H` | https://github.com/Vellar-Wallet/vellar-facilitator/blob/main/docs/accounts.md |

Full addresses and the exact evidence for each one are in `src/x402/facilitators.js`.

**Coinbase mainnet is not listed.** The public x402.org facilitator supports only `stellar:testnet`. The CDP facilitator docs (https://docs.cdp.coinbase.com/x402/seller/facilitator) list no Stellar network, and the CDP `/supported` endpoint needs an API key. We found no public source for a Coinbase mainnet Stellar account, so we did not guess one.

`GCNJB6V5…` is the signer that OpenZeppelin's testnet `/supported` reports. It also fee-bumps many calls that are not x402, such as swaps and wallet admin calls. It is therefore read as "watch only": its transactions are listed, but it never makes a payment "confirmed". Our own OpenZeppelin settle was paid by `GA6THKUY…`, not by `GCNJB6V5…`.

## x402: two facilitator shapes

| Facilitator | How it shows on chain | Example (testnet) |
|-|-|-|
| Coinbase | the facilitator signs the inner transaction | `1807f4a5…` |
| OpenZeppelin | a rotating channel account signs; a fixed account pays the fee-bump | `ef45000d…` |

A transaction has the x402 shape when all of these are true:

- It makes one SEP-41 `transfer`.
- The payer authorizes the transfer with an address credential.
- The payer is not the transaction source.

The classifier is in `src/x402/classify.js`.

## API

All endpoints are `GET`, return JSON, and accept `network=testnet|mainnet` (default `testnet`).

- Amounts are strings in the token's smallest unit. Read the decimals from `tokens` (channels) or `decimals` (x402).
- Every response has `explorer`, the stellar.expert base URL. Append `/tx/<hash>` for a transaction link.
- Bad input returns `400`. An upstream RPC or Horizon failure returns `502`. If a refresh fails while a cached value exists, the old value is returned with `staleBecause`.

| Endpoint | Returns |
|-|-|
| `/api/channels?network=` | `latestLedger`, `window`, `topicEvents`, `topicContracts`, `topicOnlyContracts`, `channelContractsInWindow`, `tokens`, `channels[]` |
| `/api/channels?network=&to=G…` | only channels whose recipient is `to`, at-risk first; adds `to` and `atRisk` (count) |
| `/api/channels?network=&contract=C…` | one channel |
| `/api/x402?network=` | `counts` per label (`total`, `noise`, `payments`), `totals` per asset (confirmed, non-noise), `facilitators[]`, `txs[]` |

Fields of each `channels[]` item:

- `contract`, `from`, `to`, `token`, `refundWaitingPeriod`
- `state`: `open`, `closing`, `refundable`, `refunded` or `closed`
- `deposit {amount, txHash, ledger}`
- `settled {amount, txs[]}` and `refunded {amount, txs[]}`
- `balance`: read from the contract's `balance()` when the answer is built (live with `npm run dev`; at the snapshot time on the live demo)
- `untrackedDeposits`: money that came in without an event (`top_up` emits none)
- `close {effectiveAtLedger, txHash}`
- `ledgersLeft`, `secondsLeft`, `atRisk`
- `events[]`
- `inRpcWindow`

```sh
curl 'http://localhost:8402/api/channels?network=testnet&contract=CCZ6GSKQ4X2NG6AFTMFIEV6H5VPXPX4BAVJC2IMIGJ3LO6S3P7T4NHTF'
curl 'http://localhost:8402/api/channels?network=mainnet'
curl 'http://localhost:8402/api/x402?network=mainnet'
```

## How it works

- **Channels** (`src/mpp/`):
  1. Read Soroban RPC `getEvents` with the four topics and no contract filter, page by page until the cursor reaches the latest ledger.
  2. Check each new contract once with a simulated `refund_waiting_period()`.
  3. Build each channel from its events: the deposit comes from the `open` event value, and a later close replaces an earlier one.
  4. Read `balance()` live.
  5. Later refreshes start at the last cursor.
- **Archive** (`data/channels-testnet.json`): RPC keeps only about 7 days (120,960 ledgers), so the raw events of verified channels are saved here. The demo channel stays on the map after its events leave the window. `npm run archive` merges in new channels. The 2026-12-15 run saved 134 events from 47 channels.
- **x402** (`src/x402/feed.js`): Horizon `/accounts/{id}/transactions` for each facilitator account (fee-bump transactions are included), then the classifier.
- **Server:** plain `node:http`, static vanilla HTML/JS/CSS in `public/`. No new dependencies: the server and page use only `@stellar/stellar-sdk` and Node built-ins.

Scripts:

```sh
npm run scan -- testnet       # print every verified channel and the counts
npm run scan -- mainnet
npm run archive -- testnet    # update data/channels-testnet.json
```

`scripts/demo-channel.mjs` and `scripts/demo-x402.mjs` open a testnet channel and pay one x402 payment. They need two files, which must stay outside the repository:

- `KEYS_FILE`: a JSON file with two testnet secret keys, created with friendbot on the first run.
- `OZ_KEY_FILE`: an OpenZeppelin Channels testnet API key.

## Limits we know about

- The x402 numbers come from the newest 200 transactions per account, not full history.
- An OpenZeppelin fee-bump account could also pay for a non-x402 call that has the x402 shape. That call would be counted as confirmed.
- After about 7 days, channels outside `data/` drop off the map. A testnet reset would also remove them.
- A server that runs for more than 7 days without a restart may hold a cursor that is older than RPC retention.

## Prior work

[Vellar explorer](https://github.com/Vellar-Wallet/vellar-explorer) ([live](https://vellar-explorer.vercel.app)) already indexes x402 payments on Stellar. orbit-ledger does not try to replace it. These parts are new:

- **MPP channels:** the life of each channel, and what a seller is about to lose.
- **Who settled an x402 payment:** each known facilitator account, with its source.

## License

Apache-2.0
