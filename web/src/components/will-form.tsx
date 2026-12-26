import { useState } from 'react';
import { X } from 'lucide-react';
import { isAddress, zeroAddress, type Address, type Hex } from 'viem';
import { encrypt, type Wallet } from '../lib/chain';
import { HEIR_SLOTS, LASTPING } from '../lib/config';
import { letterBytes, MAX_LETTER, sealLetter } from '../lib/letter';
import { Button, Note } from './kit';

export type Will = { heirs: { address: string; share: string }[]; letter: string };
export const EMPTY_WILL: Will = { heirs: [{ address: '', share: '100' }], letter: '' };

export function problem({ heirs, letter }: Will): string | undefined {
  if (heirs.some((h) => !isAddress(h.address.trim(), { strict: false }) || BigInt(h.address.trim()) === 0n)) return 'Every heir needs a valid wallet address.';
  if (heirs.some((h) => !/^\d+$/.test(h.share) || +h.share < 1)) return 'Shares must be whole numbers, 1 or more.';
  const total = heirs.reduce((n, h) => n + +h.share, 0);
  if (total !== 100) return `Shares add up to ${total}%. They need to make 100%.`;
  if (letterBytes(letter) > MAX_LETTER) return 'That letter is too long.';
}

/** Encrypts a will into the contract's `WillInput`. Unused slots are filled so they look the same. */
export async function sealWill(wallet: Wallet, { heirs, letter }: Will) {
  const slots = Array.from({ length: HEIR_SLOTS }, (_, i) => heirs[i] ?? { address: zeroAddress, share: '0' });
  const sealed = await sealLetter(letter);
  const { encryptedValues: h, inputProof } = await encrypt(wallet, LASTPING!, [
    ...slots.map((s) => ({ type: 'eaddress' as const, value: s.address.trim() as Address })),
    // Slot 0 is the residuary heir: the contract works out their share as whatever is left.
    ...slots.slice(1).map((s) => ({ type: 'euint8' as const, value: BigInt(s.share) })),
    { type: 'euint128' as const, value: sealed.key },
  ]);
  type T10 = readonly [Hex, Hex, Hex, Hex, Hex, Hex, Hex, Hex, Hex, Hex];
  type T9 = readonly [Hex, Hex, Hex, Hex, Hex, Hex, Hex, Hex, Hex];
  return {
    heirs: h.slice(0, HEIR_SLOTS) as unknown as T10,
    shares: h.slice(HEIR_SLOTS, 2 * HEIR_SLOTS - 1) as unknown as T9,
    letterKey: h[2 * HEIR_SLOTS - 1] as Hex,
    inputProof: inputProof as Hex,
    letter: sealed.letter,
  };
}

export function WillFields({ will, onChange }: { will: Will; onChange: (w: Will) => void }) {
  const [touched, setTouched] = useState(false);
  const set = (i: number, patch: Partial<Will['heirs'][number]>) => {
    setTouched(true);
    onChange({ ...will, heirs: will.heirs.map((h, j) => (j === i ? { ...h, ...patch } : h)) });
  };
  const total = will.heirs.reduce((n, h) => n + (+h.share || 0), 0);
  const filled = Math.min(20, Math.round(total / 5));
  const issue = problem(will);
  return (
    <div className="space-y-6">
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm text-muted-foreground">Heirs ({will.heirs.length} of {HEIR_SLOTS})</legend>
        {will.heirs.map((h, i) => (
          <div key={i} className="flex items-center gap-2">
            <input aria-label={`Heir ${i + 1} wallet address`} placeholder="0x wallet address" className="font-mono" spellCheck={false} autoComplete="off" value={h.address} onChange={(e) => set(i, { address: e.target.value })} />
            <input aria-label={`Heir ${i + 1} share in percent`} inputMode="numeric" className="!w-16 shrink-0 text-right" value={h.share} onChange={(e) => set(i, { share: e.target.value })} />
            <span>%</span>
            <Button type="button" aria-label={`Remove heir ${i + 1}`} disabled={will.heirs.length === 1} onClick={() => onChange({ ...will, heirs: will.heirs.filter((_, j) => j !== i) })}><X aria-hidden className="size-4" /></Button>
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button type="button" disabled={will.heirs.length === HEIR_SLOTS} onClick={() => onChange({ ...will, heirs: [...will.heirs, { address: '', share: String(Math.max(0, 100 - total)) }] })}>Add heir</Button>
          <span className={`font-mono text-sm ${total === 100 ? 'text-gold' : 'text-muted-foreground'}`}><span aria-hidden>{'█'.repeat(filled)}<span className="text-[#333]">{'░'.repeat(20 - filled)}</span> </span>{total}%</span>
        </div>
      </fieldset>
      <Note>If an heir never claims, their share goes to the first person on this list who did. Put the one you trust most first.</Note>
      <label className="block">
        <span className="mb-2 block text-sm text-muted-foreground">Last words (optional)</span>
        <textarea rows={5} placeholder="Only your heirs will ever read this." value={will.letter} onChange={(e) => onChange({ ...will, letter: e.target.value })} />
        <span className="text-sm text-muted-foreground">{letterBytes(will.letter)} / {MAX_LETTER}</span>
      </label>
      {touched && issue && <Note bad>{issue}</Note>}
    </div>
  );
}
