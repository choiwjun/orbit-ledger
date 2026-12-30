# orbit-ledger

When an AI agent pays a seller through an MPP payment channel, the buyer can take back every coin the seller has not withdrawn once a close starts. orbit-ledger warns the seller in time. It also counts real **x402** agent payments. Every number on the page links to the transaction that moved the money.

Built for Stellar Hacks: Full Orbit. Work started 2026-12-15.

## Who it is for

Sellers who receive money over MPP payment channels, such as people who run a paid API or an agent service. Use it when a buyer starts closing a channel: from then on, every coin you have not withdrawn can go back to the buyer once the refund wait ends. MPP channels are now showing up on mainnet. Our run on 2026-12-19 found none; the earliest one we see opened on 2026-12-23. We counted 61 mainnet channels on 2026-12-28 05:32 UTC and 159 on 2026-12-30 00:09 UTC. The 159 channels pay 6 seller addresses and come from 33 buyer addresses, up from 2 and 10, so this is still a small group. 2 of the 159 were at risk: a close had started and money was still inside. The amounts are small so far (about 0.50 and 0.05 USDC in those two).

## Live demo

**https://choiwjun.github.io/orbit-ledger/** ([mainnet](https://choiwjun.github.io/orbit-ledger/?network=mainnet), [a mainnet seller's channels](https://choiwjun.github.io/orbit-ledger/?network=mainnet&to=GCCOAGJL3W6CECCTJ5VL3WPWQSPM7WTGRNU2YYREXEVZIRNDM3DFKDKK), [testnet seller view with a warning that stays](https://choiwjun.github.io/orbit-ledger/?network=testnet&to=GAPDGDECK5JVRZSXRSXS7LMKIB64IGKSZ6UKXAGHPQSGOLCVZ3CM222U))

Demo video: **https://youtu.be/AZI9cnqBFNE** (captions, no narration)

This is a static copy of the page, hosted on GitHub Pages. `.github/workflows/pages.yml` runs `npm run build:site` on every push and on a schedule set to every 6 hours (GitHub can delay or skip scheduled runs). The build calls the same API code as `npm run dev` and saves each answer to `api/*.json`. The page shows the snapshot time at the top. If a scheduled build fails, the last snapshot stays up. For data from this minute, run it locally.

## How to run

Needs Node 20 or newer. You do not need keys or accounts.

```sh
git clone https://github.com/choiwjun/orbit-ledger && cd orbit-ledger
npm ci
npm test        # offline, real testnet/mainnet fixtures
npm run dev     # http://localhost:8402  (PORT=… to change)
```

Open http://localhost:8402. The first load takes about 40 seconds on both networks, because the server scans the full 7-day RPC window and asks each contract whether it is a channel. If the public RPC is busy, the server waits and tries again, so it can take up to a minute. After that, data is cached for 30 seconds (channels) and 60 seconds (x402).

Optional environment variables:

- `PORT` sets the port (default 8402).
- `RPC_MAINNET` sets the mainnet Soroban RPC (default `https://mainnet.sorobanrpc.com`).

Testnet uses `https://soroban-testnet.stellar.org`.

## What you see

**At the top:** one sentence on the problem, and three totals from the same JSON as the sections below: real payment channels on mainnet and on testnet (each with how many are at risk now), and confirmed x402 payments on mainnet.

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
- The table shows our two channels first, then channels at risk, then the newest. It shows 12 rows; **Show all** opens the rest.
- Our **closing** demo channel `CCHVG3DN…BV43` is pinned first. It is the live example of the warning: close has started, 3.8 XLM is still inside, and it is never refunded.

  | Event | Ledger | Result | Tx |
  |-|-|-|-|
  | open | 6,313,189 | 5 XLM deposit, 518,400-ledger (about 30-day) refund wait | `16e5d20c…` |
  | withdraw | 6,313,191 | 1.2 XLM to the seller | `39fa2c4f…` |
  | close | 6,313,192 | effective at 6,831,592 (about 2027-01-17); then the buyer could take back the 3.8 XLM | `66a83f2a…` |

  We extended the contract's storage TTL to about 2027-01-18. If the balance cannot be read after that, the page uses the balance from the events (deposit minus settled minus refunded), so the warning stays (`liveBalance ?? eventBalance` in `src/mpp/channels.js`; covered by `test/channels.test.js`).
- Our first demo channel `CCZ6GSKQ…NHTF` comes second. Its full life is shown, with all four hashes:

  | Event | Ledger | Result | Tx |
  |-|-|-|-|
  | open | 6,248,468 | 5 XLM deposit, 24-ledger refund wait | `59ca57d0…` |
  | withdraw | 6,248,472 | 1.2 XLM to the recipient | `2aa3ee52…` |
  | close | 6,248,473 | effective at 6,248,497 | `55eb6a31…` |
  | refund | 6,248,499 | 3.8 XLM back to the funder | `43b48489…` |

- If the public RPC stays too busy to check a contract, the page says how many contracts are unchecked. It does not count them as "not a channel".
- **Seller view:** enter a recipient (`to`) address to see only the channels that pay it. Channels that are `closing` or `refundable` with money still inside come first, soonest first. That is money the seller should claim before the funder takes it back. Try the seller of our closing demo channel: `?network=testnet&to=GAPDGDECK5JVRZSXRSXS7LMKIB64IGKSZ6UKXAGHPQSGOLCVZ3CM222U`.

**x402 settlements:**

- The latest 200 transactions of each known facilitator account, classified as:
  - **x402 confirmed:** x402 shape, and a known facilitator signed the inner transaction or paid the fee-bump.
  - **x402 likely:** x402 shape, but no known facilitator signature.
  - **not x402**
- USDC and XLM volume get one card each. The many one-off testnet tokens share one card (hover it for each token).
- Test/noise is counted apart from real payments:
  - a payment from an address to itself
  - dust: at most 0.0001 of the token
- A facilitator table shows each account, its role, and the public source that ties it to the facilitator.
- The transaction list opens on **x402 confirmed**, because most of the newest testnet rows are not x402. It shows 20 rows; **Show more** adds 20.

## Numbers (our run, 2026-12-30 about 00:09 UTC)

The live demo shows newer numbers at its snapshot time. The tables below are one run of `npm run dev`.

### Why counting by event topic alone is wrong

`getEvents` can filter by topic without a contract ID. But `open`, `close`, `withdraw` and `refund` are common event names. orbit-ledger keeps a contract only when a simulated `refund_waiting_period()` call succeeds.

| Network | Ledgers scanned | Topic matches | Contracts | Real channels |
|-|-|-|-|-|
| testnet | 6,392,181 – 6,513,140 | 33,613 | 5,475 | **4,118** in the window; 4,308 shown with saved ones (3,193 refunded, 853 open, 213 closed, 46 refundable, 3 closing) |
| mainnet | 66,120,003 – 66,259,571 | 19,045 | 195 | **159** (147 refunded, 10 open, 1 closing, 1 refundable) |

On mainnet, 36 of the 195 contracts only share the event names. Our run on 2026-12-19 found 20 contracts and no channel.

An RPC that is too busy to answer is not an answer. The public mainnet RPC refuses reads after a burst (HTTP 429, or "preflight queue full"). An earlier version counted a refused check as "not a channel" and left token names empty. The client now waits and tries again, and only the contract's own refusal counts as "not a channel" (`test/stellar.test.js`, `test/index.test.js`).

The first version of this README said 21 testnet channels. That number was wrong. The old scanner stopped after 3 empty pages, but one `getEvents` page only covers about 10,000 ledgers. A quiet stretch therefore looked like the end of the data. The scanner now pages until the cursor reaches the latest ledger. A test with eleven empty pages in a row guards this (`test/index.test.js`).

### x402 (latest 200 txs per facilitator account)

| Network | Confirmed payments | Likely | Test/noise | Not x402 | Confirmed volume |
|-|-|-|-|-|-|
| testnet | 398 (Coinbase 200, OpenZeppelin 198) | 45 | 2 (OpenZeppelin dust) | 155 | 11.6597698 USDC in 311 payments, 15.25 of a second testnet USDC token in 61, 14.7398684 XLM in 26 |
| mainnet | 468 (rail402 315, OpenZeppelin 142, Vellar 11) | 0 | 81 (50 OpenZeppelin self-transfers, 31 rail402 dust) | 94 | 8.702351 USDC in 465 payments, 1.5 XLM in 3 |

These counts cover only the newest 200 transactions of each account. The date range differs by account:

- mainnet OpenZeppelin: since 2026-12-11
- rail402: since 2026-11-04
- Vellar: since 2026-09-13 (59 transactions in total)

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
| `/api/channels?network=` | `latestLedger`, `window`, `topicEvents`, `topicContracts`, `topicOnlyContracts`, `uncheckedContracts`, `channelContractsInWindow`, `tokens`, `channels[]` |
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
curl 'http://localhost:8402/api/channels?network=testnet&contract=CCHVG3DNGB5UJZWCHPTTWLVUFUSRLTZSUMF3TMBHJIQIFTEORZQABV43'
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
- **Archive** (`data/channels-testnet.json`, `data/channels-mainnet.json`): RPC keeps only about 7 days (120,960 ledgers), so the raw events of verified channels are saved here. The demo channels stay on the map after their events leave the window. `npm run archive` merges in new channels. The testnet file has 623 events from 190 channels (saved 2026-12-19). The mainnet file has 587 events from 159 channels (saved 2026-12-30).
- **x402** (`src/x402/feed.js`): Horizon `/accounts/{id}/transactions` for each facilitator account (fee-bump transactions are included), then the classifier.
- **Server:** plain `node:http`, static vanilla HTML/JS/CSS in `public/`. No new dependencies: the server and page use only `@stellar/stellar-sdk` and Node built-ins.

Scripts:

```sh
npm run scan -- testnet       # print every verified channel and the counts
npm run scan -- mainnet
npm run archive -- mainnet    # update data/channels-mainnet.json (or testnet)
```

Check from a terminal or cron (no server needed):

```sh
npm run -s check -- <seller G… or C… address> [testnet|mainnet]
# prints one line per channel at risk: contract, unwithdrawn amount, time left
# exit 1 = at least one channel at risk, 0 = none, 2 = lookup failed or incomplete
```

Cron example (every 15 minutes, mail on risk if your cron sends output): `*/15 * * * * cd ~/orbit-ledger && npm run -s check -- G… testnet`

`scripts/demo-channel.mjs` and `scripts/demo-x402.mjs` open a testnet channel and pay one x402 payment. They need two files, which must stay outside the repository:

- `KEYS_FILE`: a JSON file with two testnet secret keys, created with friendbot on the first run.
- `OZ_KEY_FILE`: an OpenZeppelin Channels testnet API key.

## Limits we know about

- The x402 numbers come from the newest 200 transactions per account, not full history.
- An OpenZeppelin fee-bump account could also pay for a non-x402 call that has the x402 shape. That call would be counted as confirmed.
- After about 7 days, channels outside `data/` drop off the map. A testnet reset would also remove them.
- A server that runs for more than 7 days without a restart may hold a cursor that is older than RPC retention.

## Prior work

Other projects already show agent payments on Stellar, and orbit-ledger does not try to replace them:

- [Vellar explorer](https://github.com/Vellar-Wallet/vellar-explorer) ([live](https://vellar-explorer.vercel.app)) indexes x402 payments.
- [Agent Payments Tracker](https://github.com/Ivylegend/agents-payment-tracker) indexes x402 and MPP payments on testnet and mainnet into a database, and detects when an MPP channel closes.
- [Orbit Lens](https://github.com/stellarlumens29/orbit-lens-stellar) scans recent mainnet operations for likely agent payments and adds a spending-policy check for the paying agent.
- [Tallybook](https://github.com/Tallybook-Org/tallybook) is the closest one. A seller runs it as a service: it follows the channels that pay that seller, stores the signed commitments, and withdraws the earned money before the refund deadline. We first learned about this refund risk from its README.

The first three answer "what was paid?". Tallybook and orbit-ledger both start from the seller's question: **"what can I still lose?"** They work in different places. Tallybook needs its own server, database and signing key, and it protects the seller who runs it. orbit-ledger needs no install, account or key: paste any seller address and see the warning. It only warns. It does not withdraw for you. We read the code of Agent Payments Tracker and Orbit Lens on 2026-12-19 and found no refund warning in either, and the code of Tallybook on 2026-12-20. What orbit-ledger adds:

- **A public warning before the refund:** for one seller address, every channel where the buyer has started to close and money is still inside, with the amount at risk and the time left to withdraw.
- **The whole life of a channel:** open, withdraw, close and refund, kept only for contracts that answer `refund_waiting_period()`.
- **Who settled an x402 payment:** facilitator accounts for both on-chain shapes (inner signer and fee-bump payer), each with its public source, plus a separate test/noise label.

## License

Apache-2.0
