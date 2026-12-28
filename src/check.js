// Seller check for cron: one line per channel at risk (channel, amount still inside, time left).
// Returns the exit code: 1 if any channel is at risk, 0 if none, 2 if the lookup fails or is incomplete.
import { channelsView, isAddress } from './api.js';

export function units(amount, decimals = 7) {
  const v = BigInt(amount), base = 10n ** BigInt(decimals);
  const frac = (v % base).toString().padStart(decimals, '0').replace(/0+$/, '');
  return `${v / base}${frac ? '.' + frac : ''}`;
}

export function timeLeft(c) {
  if (c.state === 'refundable') return 'refundable now';
  if (c.secondsLeft === null) return '? left';
  let s = c.secondsLeft;
  const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60);
  const text = d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m ${s % 60}s`;
  return `${text} left (${c.ledgersLeft} ledgers)`;
}

export async function check({ to, loadSnapshot, print = console.log, fail = console.error }) {
  if (!to || !isAddress(to)) { fail('usage: npm run check -- <seller G… or C… address> [testnet|mainnet]'); return 2; }
  let view;
  try { view = channelsView(await loadSnapshot(), { to }); } catch (e) { fail(`lookup failed: ${e.message}`); return 2; }
  const risky = view.channels.filter(c => c.atRisk);
  for (const c of risky) {
    const t = view.tokens?.[c.token] ?? { decimals: 7, symbol: null };
    const amount = c.balance === null ? '?' : `${units(c.balance, t.decimals)}${t.symbol ? ' ' + t.symbol : ''}`;
    print(`${c.contract}  ${amount}  ${timeLeft(c)}`);
  }
  if (view.uncheckedContracts) fail(`incomplete: the RPC was too busy to check ${view.uncheckedContracts} contract(s), run it again`);
  return risky.length ? 1 : view.uncheckedContracts ? 2 : 0;
}
