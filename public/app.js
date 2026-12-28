// orbit-ledger page. Reads /api/channels and /api/x402; every amount links to its transaction.
// On the static site (<html data-snapshot>) it reads the saved api/*.json snapshot instead.
const SNAPSHOT = document.documentElement.dataset.snapshot ?? null;
// Our testnet channels: the first ran its whole life (refunded); the second is closing and is never refunded,
// so the warning has a live example. OURS order = pin order.
const DEMO_CHANNEL = 'CCZ6GSKQ4X2NG6AFTMFIEV6H5VPXPX4BAVJC2IMIGJ3LO6S3P7T4NHTF';
const WARN_CHANNEL = 'CCHVG3DNGB5UJZWCHPTTWLVUFUSRLTZSUMF3TMBHJIQIFTEORZQABV43';
const WARN_SELLER = 'GAPDGDECK5JVRZSXRSXS7LMKIB64IGKSZ6UKXAGHPQSGOLCVZ3CM222U';
const OURS = [WARN_CHANNEL, DEMO_CHANNEL];
const ROWS_FIRST = 12;
const TX_PAGE = 20;
const params = new URLSearchParams(location.search);
const network = params.get('network') === 'mainnet' ? 'mainnet' : 'testnet';
const $ = sel => document.querySelector(sel);

// h('a', {href}, 'text', child…): build DOM without innerHTML (chain data is untrusted text).
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter(c => c !== null && c !== undefined && c !== false));
  return el;
}

function units(amount, decimals = 7) {
  if (amount === null || amount === undefined) return '?';
  let v = BigInt(amount); const neg = v < 0n; if (neg) v = -v;
  const base = 10n ** BigInt(decimals);
  const frac = (v % base).toString().padStart(decimals, '0').replace(/0+$/, '');
  return `${neg ? '−' : ''}${(v / base).toLocaleString('en-US')}${frac ? '.' + frac : ''}`;
}
const short = a => a ? `${a.slice(0, 4)}…${a.slice(-4)}` : '?';
const duration = s => s < 90 ? `${s} s` : s < 5400 ? `${Math.round(s / 60)} min` : s < 129600 ? `${Math.round(s / 3600)} h` : `${Math.round(s / 86400)} d`;
const num = n => n.toLocaleString('en-US');

let explorer = '';
const txA = (hash, text) => h('a', { href: `${explorer}/tx/${hash}`, target: '_blank', rel: 'noopener', title: `transaction ${hash}` }, text);
const acctA = a => a ? h('a', { href: `${explorer}/${a.startsWith('C') ? 'contract' : 'account'}/${a}`, target: '_blank', rel: 'noopener', title: a, class: 'addr' }, short(a)) : '?';

const apiUrl = (kind, net = network) => SNAPSHOT ? `api/${kind}-${net}.json` : `/api/${kind}?network=${net}`;

async function getJson(path) {
  const r = await fetch(path);
  const body = await r.json();
  if (!r.ok) throw new Error(body.error ?? `HTTP ${r.status}`);
  return body;
}

function card(value, label, href, extra) {
  return h('div', { class: 'card' }, h(href ? 'a' : 'span', { class: 'big', href }, value), h('span', { class: 'label' }, label), extra);
}

// ---------- MPP channels ----------
function moneyCell(ref, total, token) {
  // ref: one transaction (deposit) or a list of them (settled/refunded); the amount links to it.
  const txs = Array.isArray(ref) ? ref : ref ? [ref] : [];
  const text = `${units(total, token.decimals)}${token.symbol ? ' ' + token.symbol : ''}`;
  if (!txs.length) return h('td', { class: 'num' + (BigInt(total ?? 0) ? '' : ' dim') }, total === null ? '?' : text);
  if (txs.length === 1) return h('td', { class: 'num' }, txA(txs[0].txHash, text));
  return h('td', { class: 'num' }, text, h('span', { class: 'txlist' }, txs.map((t, i) => txA(t.txHash, `#${i + 1}`))));
}

// Money that came in by top_up or a plain transfer has no event; show it next to the opening deposit
// so that deposit + untracked = settled + refunded + balance can be read off the row.
function depositCell(c, token) {
  const cell = moneyCell(c.deposit, c.deposit?.amount ?? null, token);
  const extra = c.untrackedDeposits ? BigInt(c.untrackedDeposits) : 0n;
  if (extra > 0n) cell.append(h('span', { class: 'dim' }, ` + ${units(c.untrackedDeposits, token.decimals)} (no event)`));
  return cell;
}

const ledgers = n => `${num(n)} ledger${n === 1 ? '' : 's'}`;

function refundCell(c) {
  if (c.state === 'open') return h('td', {}, h('span', { class: 'dim' }, `${ledgers(c.refundWaitingPeriod ?? 0)} after a close_start`));
  const closeLink = txA(c.close.txHash, `close @ ${num(c.close.effectiveAtLedger)}`);
  if (c.state === 'closing') return h('td', { class: 'warn' }, `in ${ledgers(c.ledgersLeft)} ≈ ${duration(c.secondsLeft)} `, closeLink);
  if (c.state === 'refundable') return h('td', { class: 'warn' }, 'now ', closeLink);
  return h('td', {}, closeLink);
}

function timeline(c, token) {
  const describe = e => {
    const amt = e.value.amount !== undefined ? `${units(e.value.amount, token.decimals)} ${token.symbol ?? ''}` : '';
    return { open: `opened with ${amt}, refund wait ${ledgers(Number(e.value.refund_waiting_period))}`, withdraw: `recipient received ${amt}`,
      close: `close effective at ledger ${num(Number(e.value.effective_at_ledger))}`, refund: `funder took back ${amt}` }[e.type];
  };
  return h('ol', { class: 'timeline' }, c.events.map(e =>
    h('li', {}, h('b', {}, e.type), ` ledger ${num(e.ledger)} · ${e.closedAt.replace('T', ' ').replace('Z', '')} UTC · ${describe(e)} · `, txA(e.txHash, e.txHash.slice(0, 12) + '…'))));
}

function channelRows(c, tokens) {
  const token = tokens[c.token] ?? { decimals: 7, symbol: null };
  const open = OURS.includes(c.contract) || c.contract === params.get('contract');
  const details = h('tr', { class: 'details', hidden: !open }, h('td', { colspan: 8 },
    timeline(c, token),
    c.untrackedDeposits && BigInt(c.untrackedDeposits) > 0n ? h('p', { class: 'note' }, `${units(c.untrackedDeposits, token.decimals)} ${token.symbol ?? ''} came in without an event (top_up or a direct transfer), so it has no transaction link here.`) : null,
    c.deposit ? null : h('p', { class: 'note' }, 'The open event is older than the data we have; from/to/token were read from the contract.'),
    h('p', { class: 'note' }, SNAPSHOT ? `Balance was read from the contract (balance()) at the snapshot time, ${SNAPSHOT.replace('T', ' ').replace('Z', ' UTC')}.` : 'Balance is read live from the contract (balance()).')));
  const row = h('tr', { class: `ch ${c.atRisk ? 'risk' : ''}`, onclick: e => { if (e.target.tagName !== 'A') details.hidden = !details.hidden; } },
    h('td', {}, acctA(c.contract), OURS.includes(c.contract) ? h('span', { class: 'pill demo' }, 'our demo') : null),
    h('td', {}, h('span', { class: `pill ${c.state}` }, c.state)),
    depositCell(c, token),
    moneyCell(c.settled.txs, c.settled.amount, token),
    moneyCell(c.refunded.txs, c.refunded.amount, token),
    h('td', { class: 'num' }, c.balance === null ? '?' : `${units(c.balance, token.decimals)} ${token.symbol ?? ''}`),
    refundCell(c),
    h('td', { class: 'fromto' }, acctA(c.from), h('br'), '→ ', acctA(c.to)));
  return [row, details];
}

async function loadChannels() {
  const to = params.get('to');
  $('#to').value = to ?? '';
  let snap;
  try {
    if (!SNAPSHOT) snap = await getJson(`${apiUrl('channels')}${to ? `&to=${encodeURIComponent(to)}` : ''}`);
    else {
      // Same filter and order as /api/channels?to= (channelsForRecipient), done in the page.
      snap = await getJson(apiUrl('channels'));
      if (to) {
        const rank = c => c.atRisk ? c.ledgersLeft : Infinity;
        const mine = snap.channels.filter(c => c.to === to).sort((a, b) => rank(a) - rank(b) || (b.lastLedger ?? 0) - (a.lastLedger ?? 0));
        snap = { ...snap, to, atRisk: mine.filter(c => c.atRisk).length, channels: mine };
      }
    }
  }
  catch (e) { $('#mpp-headline').replaceChildren(h('p', { class: 'error' }, `Could not load channels: ${e.message}`)); return; }
  explorer = snap.explorer;
  const states = {};
  for (const c of snap.channels) states[c.state] = (states[c.state] ?? 0) + 1;
  const total = to ? null : snap.channels.length;
  $('#mpp-headline').replaceChildren(...[
    card(num(snap.channelContractsInWindow), 'real channel contracts in the RPC window', '#channels',
      total !== null && total !== snap.channelContractsInWindow ? h('span', { class: 'label' }, `${num(total)} shown, incl. saved ones older than the window`) : null),
    card(num(snap.topicOnlyContracts), 'contracts that only share the event names'),
    card(num(snap.topicEvents), `matching events, ledgers ${num(snap.window.fromLedger)}–${num(snap.window.toLedger)}`),
    snap.channels.length ? card(Object.entries(states).map(([s, n]) => `${n} ${s}`).join(' · '), 'channel states', '#channels') : null,
  ].filter(Boolean));
  if (snap.uncheckedContracts) $('#mpp-headline').append(h('p', { class: 'error' }, `The RPC was too busy to check ${num(snap.uncheckedContracts)} more contract(s), so channels may be missing.`));
  if (snap.staleBecause) $('#mpp-headline').append(h('p', { class: 'error' }, `Showing earlier data: ${snap.staleBecause}`));
  if (to) {
    $('#seller-result').replaceChildren(snap.channels.length
      ? `${snap.channels.length} channel(s) pay ${short(to)}. ${snap.atRisk} can be refunded away now or soon (close started, money still inside).`
      : `No channel pays ${short(to)} in the data we have.`);
  } else {
    const atRisk = snap.channels.find(c => c.atRisk && c.to);
    $('#seller-result').replaceChildren(network === 'testnet' ? h('a', { href: `?network=testnet&to=${WARN_SELLER}` }, 'Try it with the seller of our closing demo channel')
      : atRisk ? h('a', { href: `?network=mainnet&to=${atRisk.to}` }, 'Try it with a mainnet seller who has money at risk in this data') : '');
  }
  // Ours first, then channels at risk (soonest first), then the rest in API order (newest activity first).
  const pin = c => { const i = OURS.indexOf(c.contract); return i < 0 ? OURS.length : i; };
  const risk = c => c.atRisk ? c.ledgersLeft : Infinity;
  const list = [...snap.channels].sort((a, b) => pin(a) - pin(b) || risk(a) - risk(b));
  const body = $('#channels tbody');
  if (!list.length) {
    body.replaceChildren(h('tr', {}, h('td', { colspan: 8, class: 'empty' }, `No payment channel on ${network} in ledgers ${num(snap.window.fromLedger)}–${num(snap.window.toLedger)}.`,
      network === 'mainnet' && !to ? [h('br'), h('a', { href: `?network=testnet&to=${WARN_SELLER}` }, 'See the seller warning on testnet, with our closing demo channel →')] : null)));
    return;
  }
  const cut = list.length > ROWS_FIRST + 3 ? ROWS_FIRST : list.length;
  body.replaceChildren(...list.slice(0, cut).flatMap(c => channelRows(c, snap.tokens)));
  if (cut < list.length) {
    const more = h('tr', { class: 'more' }, h('td', { colspan: 8 }, h('button', { type: 'button', onclick: () => {
      more.replaceWith(...list.slice(cut).flatMap(c => channelRows(c, snap.tokens)));
    } }, `Show all ${num(list.length)} channels`)));
    body.append(more);
  }
}

// ---------- summary at the top: three totals, all read from the same JSON as the sections below ----------
async function loadSummary() {
  const [main, testnet, x] = await Promise.allSettled([getJson(apiUrl('channels', 'mainnet')), getJson(apiUrl('channels', 'testnet')), getJson(apiUrl('x402', 'mainnet'))]);
  const cards = [];
  for (const [network, ch] of [['mainnet', main], ['testnet', testnet]]) {
    if (ch.status !== 'fulfilled') continue;
    const atRisk = ch.value.channels.filter(c => c.atRisk).length;
    cards.push(card(num(ch.value.channels.length), `real payment channels on ${network}; ${num(atRisk)} can be refunded away now or soon`, `?network=${network}#channels`));
  }
  if (x.status === 'fulfilled') {
    const usdc = x.value.totals.find(t => t.symbol === 'USDC');
    cards.push(card(num(x.value.counts['x402-confirmed'].payments),
      `confirmed x402 payments on mainnet${usdc ? ` (${units(usdc.amount, usdc.decimals)} USDC)` : ''}, newest ${num(x.value.perAccountLimit)} txs per facilitator account`, '?network=mainnet#x402'));
  }
  $('#summary-cards').replaceChildren(...cards);
}

// ---------- x402 ----------
const LABEL_TEXT = { 'x402-confirmed': 'x402 confirmed', 'x402-likely': 'x402 likely', 'not-x402': 'not x402', noise: 'test/noise' };
// Open on confirmed payments: on testnet most of the newest rows are not x402.
let x402Filter = 'x402-confirmed';
let x402Shown = TX_PAGE;

function renderX402Txs(snap) {
  const keyOf = t => t.noise ? 'noise' : t.label;
  const all = snap.txs.filter(t => x402Filter === 'all' || keyOf(t) === x402Filter);
  const rows = all.slice(0, x402Shown);
  $('#x402-txs tbody').replaceChildren(...rows.map(t => h('tr', {},
    h('td', {}, t.createdAt.replace('T', ' ').replace('Z', '')),
    h('td', {}, h('span', { class: `pill ${keyOf(t)}` }, LABEL_TEXT[keyOf(t)]), t.noise ? h('span', { class: 'dim' }, ` ${t.noise}`) : null),
    h('td', {}, t.facilitator ?? '—'),
    h('td', { class: 'num' }, t.amount !== undefined ? txA(t.hash, `${units(t.amount, t.decimals)} ${t.symbol ?? short(t.asset)}`) : '—'),
    h('td', {}, t.from ? [acctA(t.from), ' → ', acctA(t.to)] : '—'),
    h('td', {}, txA(t.hash, t.hash.slice(0, 10) + '…')))));
  if (!all.length) $('#x402-txs tbody').append(h('tr', {}, h('td', { colspan: 6, class: 'empty' }, `No ${x402Filter === 'all' ? '' : LABEL_TEXT[x402Filter] + ' '}transactions in the data read.`)));
  if (rows.length < all.length) $('#x402-txs tbody').append(h('tr', { class: 'more' }, h('td', { colspan: 6 }, h('button', { type: 'button', onclick: () => {
    x402Shown += TX_PAGE; renderX402Txs(snap);
  } }, `Show more (${num(rows.length)} of ${num(all.length)} shown)`))));
  for (const b of document.querySelectorAll('#x402-filter button')) b.classList.toggle('on', b.dataset.k === x402Filter);
}

async function loadX402() {
  let snap;
  try { snap = await getJson(apiUrl('x402')); }
  catch (e) { $('#x402-headline').replaceChildren(h('p', { class: 'error' }, `Could not load x402 data: ${e.message}`)); return; }
  explorer = snap.explorer;
  const c = snap.counts;
  const noise = c['x402-confirmed'].noise + c['x402-likely'].noise;
  // USDC and XLM get their own card; the many one-off test tokens share one.
  const MAIN = ['USDC', 'XLM'];
  const mainTotals = snap.totals.filter(t => MAIN.includes(t.symbol));
  const otherTotals = snap.totals.filter(t => !MAIN.includes(t.symbol));
  const pick = k => () => { x402Filter = k; x402Shown = TX_PAGE; renderX402Txs(snap); $('#x402-txs').scrollIntoView({ behavior: 'smooth' }); };
  const filterCard = (k, value, label) => h('div', { class: 'card' }, h('button', { class: 'big linkish', onclick: pick(k) }, num(value)), h('span', { class: 'label' }, label));
  $('#x402-headline').replaceChildren(...[
    filterCard('x402-confirmed', c['x402-confirmed'].payments, `x402 confirmed payments in the newest ${num(snap.perAccountLimit)} txs per account`),
    filterCard('x402-likely', c['x402-likely'].payments, 'x402 likely'),
    filterCard('noise', noise, 'test/noise (self-transfer, dust)'),
    filterCard('not-x402', c['not-x402'].total, 'not x402'),
    ...mainTotals.map(t => h('div', { class: 'card' }, h('button', { class: 'big linkish', onclick: pick('x402-confirmed') }, `${units(t.amount, t.decimals)} ${t.symbol ?? short(t.asset)}`),
      h('span', { class: 'label' }, `confirmed volume in ${num(t.count)} payments`))),
    otherTotals.length ? h('div', { class: 'card', title: otherTotals.map(t => `${t.symbol ?? short(t.asset)} ${short(t.asset)}: ${units(t.amount, t.decimals)} in ${t.count}`).join('\n') },
      h('button', { class: 'big linkish', onclick: pick('x402-confirmed') }, `${num(otherTotals.length)} other ${network === 'testnet' ? 'test ' : ''}tokens`),
      h('span', { class: 'label' }, `confirmed volume in ${num(otherTotals.reduce((s, t) => s + t.count, 0))} payments (hover for each)`)) : null,
  ].filter(Boolean));
  $('#facilitators tbody').replaceChildren(...snap.facilitators.map(f => h('tr', {},
    h('td', {}, f.id), h('td', {}, acctA(f.account)), h('td', {}, f.role),
    h('td', { class: 'num' }, f.error ? h('span', { class: 'error' }, f.error) : `${num(f.fetched)}${f.oldest ? ` since ${f.oldest.slice(0, 10)}` : ''}`),
    h('td', {}, h('a', { href: f.source, target: '_blank', rel: 'noopener' }, new URL(f.source).hostname), h('div', { class: 'dim small' }, f.evidence)))));
  if (!snap.facilitators.length) $('#facilitators tbody').append(h('tr', {}, h('td', { colspan: 5, class: 'empty' }, `No verified facilitator account for ${network}.`)));
  $('#x402-filter').replaceChildren(...['all', 'x402-confirmed', 'x402-likely', 'noise', 'not-x402'].map(k =>
    h('button', { 'data-k': k, onclick: () => { x402Filter = k; x402Shown = TX_PAGE; renderX402Txs(snap); } }, k === 'all' ? 'all' : LABEL_TEXT[k])));
  renderX402Txs(snap);
}

// ---------- wiring ----------
for (const b of document.querySelectorAll('#networks button')) {
  b.classList.toggle('on', b.dataset.network === network);
  b.addEventListener('click', () => { location.search = `?network=${b.dataset.network}`; });
}
$('#api-channels').href = apiUrl('channels');
$('#api-x402').href = apiUrl('x402');
if (SNAPSHOT) $('header').append(h('p', { class: 'note' },
  `Snapshot of ${SNAPSHOT.replace('T', ' ').replace('Z', ' UTC')}, rebuilt on every push and by a build scheduled every 6 hours (GitHub can delay or skip scheduled runs, so check this time). For data from this minute, clone the repo and run `, h('code', {}, 'npm run dev'), '.'));
$('#seller').addEventListener('submit', e => {
  e.preventDefault();
  const to = $('#to').value.trim();
  location.search = `?network=${network}${to ? `&to=${encodeURIComponent(to)}` : ''}`;
});
$('#seller-clear').addEventListener('click', () => { location.search = `?network=${network}`; });
loadSummary();
loadChannels();
loadX402();
