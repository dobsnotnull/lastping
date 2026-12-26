import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { CircleAlert, LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

export function Panel({ title, right, children, className }: { title: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn('rounded-2xl border bg-card p-5 sm:p-7', className)}>
      <header className="mb-5 flex items-center justify-between gap-4">
        <h2 className="text-lg font-medium tracking-tight">{title}</h2>
        {right && <span className="font-mono text-[13px] text-gold">{right}</span>}
      </header>
      {children}
    </section>
  );
}

const base = 'inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition-all duration-300 ease-apple active:scale-[0.97] disabled:pointer-events-none disabled:opacity-40';
export const primaryButton = cn(base, 'h-11 bg-gold px-6 text-[15px] text-ink hover:brightness-110');
export const quietButton = cn(base, 'h-9 border bg-background px-4 text-sm hover:bg-muted');

export function Button({ children, primary, busy, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean; busy?: boolean }) {
  return (
    <button {...rest} disabled={rest.disabled || busy} className={cn(primary ? primaryButton : quietButton, className)}>
      {busy && <LoaderCircle aria-hidden className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

const GLYPHS = '#@%&$*+=?x8f2a7c<>/';
const noise = (n: number) => Array.from({ length: n }, () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)]).join('');

/** Flickers while `value` is unknown, then settles into it one character at a time. */
export function Cipher({ value, width = 10 }: { value?: string; width?: number }) {
  const [text, setText] = useState(value ?? '#'.repeat(width));
  const [wasHidden] = useState(value === undefined);
  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (value !== undefined && (still || !wasHidden)) return setText(value);
    if (still) return;
    let settled = 0;
    const t = setInterval(() => {
      if (value === undefined) return setText(noise(width));
      settled += 0.5;
      setText(value.slice(0, settled) + noise(Math.max(0, value.length - Math.floor(settled))));
      if (settled >= value.length) clearInterval(t);
    }, value === undefined ? 140 : 45);
    return () => clearInterval(t);
  }, [value, width, wasHidden]);
  return (
    <span className={cn('font-mono', value === undefined ? 'text-muted-foreground' : 'text-foreground')}>
      <span aria-hidden>{text}</span>
      <span className="sr-only">{value ?? 'encrypted'}</span>
    </span>
  );
}

export const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-wrap items-baseline gap-x-4 py-1 text-[15px]">
    <span className="w-28 shrink-0 text-muted-foreground">{label}</span>
    <span className="min-w-0 flex-1 break-words tabular-nums">{children}</span>
  </div>
);

export const Note = ({ children, bad }: { children: ReactNode; bad?: boolean }) => (
  <p role={bad ? 'alert' : undefined} className={cn('flex gap-2.5 text-sm leading-relaxed', bad ? 'text-gold' : 'text-muted-foreground')}>
    {bad && <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />}
    <span className="min-w-0 break-words">{children}</span>
  </p>
);
