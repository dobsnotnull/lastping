import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';

/** A box drawn with real characters. The edges are clipped, so it fits any width. */
export function Panel({ title, right, children, className = '' }: { title: string; right?: ReactNode; children: ReactNode; className?: string }) {
  const side = <span aria-hidden className="art pointer-events-none absolute inset-y-0 w-[1ch] overflow-hidden break-all text-line select-none">{'|\n'.repeat(200)}</span>;
  return (
    <section className={`relative bg-panel ${className}`}>
      <header className="flex items-center overflow-hidden whitespace-nowrap text-line">
        <span aria-hidden>+--[&nbsp;</span>
        <h2 className="truncate text-gold uppercase">{title}</h2>
        <span aria-hidden>&nbsp;]</span>
        <Rule />
        {right && <span className="pl-1 text-dim">{right}</span>}
        <span aria-hidden>{right && <>&nbsp;--</>}+</span>
      </header>
      <div className="relative px-4 py-4 sm:px-6">
        <span className="absolute inset-y-0 left-0 w-[1ch]">{side}</span>
        <span className="absolute inset-y-0 right-0 w-[1ch]">{side}</span>
        {children}
      </div>
      <div aria-hidden className="flex overflow-hidden whitespace-nowrap text-line">+<Rule />+</div>
    </section>
  );
}

export const Rule = () => <span aria-hidden className="h-[1.6em] min-w-0 flex-1 overflow-hidden break-all whitespace-normal text-line select-none">{'-'.repeat(400)}</span>;

export function Button({ children, primary, busy, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { primary?: boolean; busy?: boolean }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || busy}
      className={`px-1 whitespace-nowrap uppercase transition-colors disabled:opacity-50 ${primary ? 'bg-fill py-2 text-[#0b0e11] enabled:hover:bg-fg enabled:hover:text-bg' : 'text-gold enabled:hover:bg-fill enabled:hover:text-[#0b0e11]'} ${className}`}
    >
      [ {busy ? <Spinner /> : null}{children} ]
    </button>
  );
}

function Spinner() {
  const [i, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((n) => n + 1), 110);
    return () => clearInterval(t);
  }, []);
  return <span aria-hidden>{'|/-\\'[i % 4]} </span>;
}

const GLYPHS = '#@%&$*+=?x8f2a7c<>/';
/** Flickers while `value` is unknown, then settles into it one character at a time. */
export function Cipher({ value, width = 10 }: { value?: string; width?: number }) {
  const [text, setText] = useState(value ?? '#'.repeat(width));
  const [wasHidden] = useState(value === undefined);
  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (value !== undefined && (still || !wasHidden)) return setText(value);
    if (still) return;
    let settled = 0;
    const length = value?.length ?? width;
    const t = setInterval(() => {
      if (value !== undefined) settled += 0.5;
      setText(Array.from({ length }, (_, i) => (value !== undefined && i < settled ? value[i] : GLYPHS[Math.floor(Math.random() * GLYPHS.length)])).join(''));
      if (value !== undefined && settled >= length) clearInterval(t);
    }, value === undefined ? 140 : 45);
    return () => clearInterval(t);
  }, [value, width, wasHidden]);
  return (
    <span className={value === undefined ? 'text-dim' : 'text-fg'}>
      <span aria-hidden>{text}</span>
      <span className="sr-only">{value ?? 'encrypted'}</span>
    </span>
  );
}

export const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-wrap items-baseline gap-x-4 py-0.5">
    <span className="w-28 shrink-0 text-dim uppercase">{label}</span>
    <span className="min-w-0 flex-1 break-words">{children}</span>
  </div>
);

export const Note = ({ children, bad }: { children: ReactNode; bad?: boolean }) => (
  <p role={bad ? 'alert' : undefined} className={`flex gap-2 ${bad ? 'text-dead' : 'text-dim'}`}><span aria-hidden>{bad ? '!!' : '>'}</span><span className="min-w-0 break-words">{children}</span></p>
);
