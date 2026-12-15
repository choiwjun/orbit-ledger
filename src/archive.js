// data/channels-<network>.json: raw getEvents JSON of verified channel contracts.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const file = network => new URL(`../data/channels-${network}.json`, import.meta.url);

export function readArchive(network) {
  return existsSync(file(network)) ? JSON.parse(readFileSync(file(network), 'utf8')).events : [];
}

export function writeArchive(network, events) {
  const body = {
    about: 'Raw Soroban RPC getEvents results for contracts whose refund_waiting_period() call succeeded. Written by scripts/archive.mjs.',
    network, savedAt: new Date().toISOString(), events,
  };
  writeFileSync(file(network), JSON.stringify(body, null, 1) + '\n');
}
