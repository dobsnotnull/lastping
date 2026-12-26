import { useEffect, useState } from 'react';
import { period } from '../lib/format';
import { readRules } from '../lib/vault';
import { Note } from './kit';

const DAY = 86400;
const MAX = 3650 * DAY; // MAX_PERIOD in the contract
const UNITS = [['minutes', 60], ['hours', 3600], ['days', DAY]] as const;

/** In seconds. NaN while a field is empty or not a whole number. */
export type Periods = { interval: number; grace: number };
export const DEFAULT_PERIODS: Periods = { interval: 30 * DAY, grace: 7 * DAY };

export function useMinPeriod() {
  const [min, setMin] = useState(60);
  useEffect(() => void readRules().then((r) => setMin(r.minPeriod), console.error), []);
  return min;
}

export function periodProblem({ interval, grace }: Periods, min: number): string | undefined {
  if (![interval, grace].every(Number.isSafeInteger)) return 'Periods must be whole numbers.';
  if (interval < min || grace < min) return `The shortest period allowed is ${period(min)}.`;
  if (interval > MAX || grace > MAX) return 'The longest period allowed is 3,650 days.';
}

function Field({ label, seconds, onChange }: { label: string; seconds: number; onChange: (n: number) => void }) {
  const [unit, setUnit] = useState<number>(() => [...UNITS].reverse().find(([, n]) => seconds % n === 0)?.[1] ?? 60);
  const [text, setText] = useState(() => String(seconds / unit));
  const update = (t: string, u: number) => {
    setText(t);
    setUnit(u);
    onChange(/^\d{1,7}$/.test(t.trim()) ? +t * u : NaN);
  };
  return (
    <fieldset>
      <legend className="mb-2 text-sm text-muted-foreground">{label}</legend>
      <div className="flex gap-2">
        <input aria-label={`${label}: number`} inputMode="numeric" value={text} onChange={(e) => update(e.target.value, unit)} />
        <select aria-label={`${label}: unit`} value={unit} onChange={(e) => update(text, +e.target.value)}>
          {UNITS.map(([name, n]) => <option key={n} value={n}>{name}</option>)}
        </select>
      </div>
    </fieldset>
  );
}

export function PeriodFields({ periods, onChange, min }: { periods: Periods; onChange: (p: Periods) => void; min: number }) {
  const issue = periodProblem(periods, min);
  const flatline = new Date(Date.now() + (periods.interval + periods.grace) * 1000);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="I will ping at least every" seconds={periods.interval} onChange={(interval) => onChange({ ...periods, interval })} />
        <Field label="If I miss it, wait another" seconds={periods.grace} onChange={(grace) => onChange({ ...periods, grace })} />
      </div>
      {issue ? <Note bad>{issue}</Note> : <Note>If you went silent now, your release could be started on {flatline.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}.</Note>}
      {!issue && periods.interval < DAY && <Note bad>That is a very short period. Use it for a demo, not for money you care about.</Note>}
    </div>
  );
}
