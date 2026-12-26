import { useEffect, useRef } from 'react';

export type Pulse = 'alive' | 'weak' | 'dead';
const ROWS = 11;
const MID = 6;

/** Height of the trace at one point of a beat, in rows above the baseline. */
function beat(t: number) {
  const bump = (at: number, width: number, height: number) => height * Math.exp(-(((t - at) / width) ** 2));
  return bump(0.2, 0.045, 1.2) + bump(0.36, 0.018, -1.6) + bump(0.41, 0.022, 6.4) + bump(0.47, 0.022, -4) + bump(0.68, 0.06, 1.8);
}

function draw(cols: number, time: number, pulse: Pulse) {
  const grid = Array.from({ length: ROWS }, () => Array<string>(cols).fill(' '));
  const beatCols = pulse === 'weak' ? 62 : 38;
  const strength = pulse === 'dead' ? 0 : pulse === 'weak' ? 0.45 : 1;
  const row = (x: number) =>
    Math.max(0, Math.min(ROWS - 1, Math.round(MID - strength * beat((((x + time) % beatCols) + beatCols) % beatCols / beatCols))));
  for (let x = 0; x < cols; x++) {
    const a = row(x - 1), b = row(x);
    if (a === b) grid[b][x] = b === MID ? '_' : '-';
    else for (let y = Math.min(a, b); y <= Math.max(a, b); y++) grid[y][x] = Math.abs(a - b) > 2 ? '|' : b < a ? '/' : '\\';
  }
  return grid.map((r) => r.join('')).join('\n');
}

/** The ASCII heart monitor. Fills its container and flatlines when `pulse` is "dead". */
export function Heartbeat({ pulse, className = '' }: { pulse: Pulse; className?: string }) {
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const probe = document.createElement('span');
    probe.textContent = '_'.repeat(50);
    probe.style.position = 'absolute';
    probe.style.visibility = 'hidden';
    let cols = 80, frame = 0, last = 0, time = 0;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const measure = () => {
      el.append(probe);
      const width = probe.getBoundingClientRect().width / 50;
      probe.remove();
      cols = Math.max(20, Math.floor(el.clientWidth / (width || 8)));
      el.textContent = draw(cols, time, pulse);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    document.fonts.ready.then(measure);
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick);
      if (now - last < 45) return;
      last = now;
      time += pulse === 'weak' ? 0.6 : 1;
      el.textContent = draw(cols, time, pulse);
    };
    if (!still && pulse !== 'dead') frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [pulse]);
  const label = { alive: 'Heartbeat: steady', weak: 'Heartbeat: weak', dead: 'Heartbeat: flatline' }[pulse];
  return (
    <pre ref={ref} role="img" aria-label={label} className={`art w-full overflow-hidden ${pulse === 'dead' ? 'text-dead' : 'text-gold'} ${className}`} />
  );
}
