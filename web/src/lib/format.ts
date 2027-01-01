import { formatUnits, parseUnits } from 'viem';

export const usd = (v: bigint) =>
  '$' + Number(formatUnits(v, 6)).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Returns undefined for anything that is not a positive amount. */
export function parseUsd(s: string): bigint | undefined {
  if (!/^\d+(\.\d{1,6})?$/.test(s.trim())) return;
  const v = parseUnits(s.trim(), 6);
  return v > 0n && v < 2n ** 50n ? v : undefined;
}

export const short = (a: string) => `${a.slice(0, 6)}..${a.slice(-4)}`;

export function duration(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60;
  const p = (n: number) => String(n).padStart(2, '0');
  return d ? `${d}d ${p(h)}h ${p(m)}m` : `${p(h)}:${p(m)}:${p(s % 60)}`;
}

/** "45 days", "2 minutes": the largest unit that divides evenly. */
export function period(seconds: number) {
  const [name, size] = ([['day', 86400], ['hour', 3600], ['minute', 60]] as const).find(([, n]) => seconds % n === 0) ?? (['second', 1] as const);
  const n = seconds / size;
  return `${n.toLocaleString('en-US')} ${name}${n === 1 ? '' : 's'}`;
}

const FRIENDLY: [RegExp, string][] = [
  [/User rejected|denied/i, 'You cancelled it in your wallet.'],
  [/StillAlive/, 'Too early. The owner still has time to ping.'],
  [/AlreadyRequested/, 'The release has already been started.'],
  [/ReleaseNotRequested/, 'The owner pinged and cancelled the release.'],
  [/ClaimsNotOpen/, 'Too early. The owner can still cancel.'],
  [/RemainderNotOpen/, 'Too early. The other heirs still have time to claim.'],
  [/AlreadyClaimed/, 'This wallet has already claimed from this vault.'],
  [/AlreadyReleased/, 'Someone has claimed, so this vault can no longer be changed.'],
  [/PeriodOutOfRange/, 'That period is outside the allowed range.'],
  [/NoSuchVault/, 'There is no vault with that number.'],
  [/insufficient funds|gas required exceeds/i, 'Not enough test BNB for gas.'],
  // Public testnet servers refuse transactions for a moment when they are busy; nothing was sent.
  [/txpool is full/i, 'BNB testnet is busy right now. Nothing was sent, so try again in a few seconds.'],
];
export function explain(e: unknown) {
  const text = e instanceof Error ? `${e.message} ${String(e.cause ?? '')}` : String(e);
  return FRIENDLY.find(([re]) => re.test(text))?.[1] ?? (e as { shortMessage?: string })?.shortMessage ?? text.slice(0, 200);
}
