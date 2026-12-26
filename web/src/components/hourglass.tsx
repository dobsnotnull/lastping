import { useEffect, useRef } from 'react';

const COLS = 40, ROWS = 25;
const GLASS = " .'`:-", SAND = '=+*#%@';
const RUN = 5, FLIP = 1.1; // seconds

/**
 * An hourglass in characters. The sand runs through, then the whole thing turns over in 3D.
 * `time` picks the moment; one cycle is RUN + FLIP seconds.
 */
function draw(time: number) {
  const cycle = Math.floor(time / (RUN + FLIP)), t = time - cycle * (RUN + FLIP);
  const run = Math.min(1, t / RUN), k = Math.max(0, (t - RUN) / FLIP);
  const angle = Math.PI * (cycle + k * k * (3 - 2 * k)), up = cycle % 2 ? -1 : 1;
  const chars = Array<string>(COLS * ROWS).fill(' '), depth = Array<number>(COLS * ROWS).fill(-Infinity);
  const [sa, ca, st, ct] = [Math.sin(angle), Math.cos(angle), Math.sin(0.28), Math.cos(0.28)];

  const put = (x: number, y: number, z: number, nx: number, ny: number, nz: number, shades: string) => {
    const x1 = x * ca - y * sa, y1 = x * sa + y * ca, n1 = nx * ca - ny * sa, m1 = nx * sa + ny * ca;
    const y2 = y1 * ct - z * st, z2 = y1 * st + z * ct, m2 = m1 * ct - nz * st, o2 = m1 * st + nz * ct;
    const near = 4 / (4 - z2);
    const cx = Math.round(COLS / 2 + x1 * near * 19), cy = Math.round((ROWS - 1) / 2 - y2 * near * 9.6), i = cy * COLS + cx;
    if (cx < 0 || cx >= COLS || cy < 0 || cy >= ROWS || z2 <= depth[i]) return;
    depth[i] = z2;
    const light = Math.max(0, Math.min(0.99, 0.12 + 0.5 * n1 + 0.35 * m2 + 0.6 * o2));
    chars[i] = shades[Math.floor(light * shades.length)];
  };

  for (let y = -0.88; y <= 0.88; y += 0.025) {
    const u = y * up, r = 0.05 + 0.5 * Math.min(1, Math.abs(y) * 1.25) ** 1.3;
    const filled = u > 0 ? u < 0.72 * (1 - run) : u < -0.88 + 0.6 * run;
    for (let q = 0; q < 6.283; q += 0.05) put(r * Math.cos(q), y, r * Math.sin(q), Math.cos(q), 0, Math.sin(q), filled ? SAND : GLASS);
    if (u < 0 && run < 1 && k === 0) put(0, y, 0.6, 0, 0, 1, '|');
  }
  for (const s of [-1, 1]) {
    for (let q = 0; q < 6.283; q += 0.04) {
      for (let r = 0; r <= 0.66; r += 0.03) put(r * Math.cos(q), s, r * Math.sin(q), 0, s, 0, SAND);
      for (let h = 0.88; h <= 1; h += 0.03) put(0.66 * Math.cos(q), s * h, 0.66 * Math.sin(q), Math.cos(q), 0, Math.sin(q), SAND);
    }
  }
  return Array.from({ length: ROWS }, (_, i) => chars.slice(i * COLS, (i + 1) * COLS).join('')).join('\n');
}

export function Hourglass({ className = '' }: { className?: string }) {
  const ref = useRef<HTMLPreElement>(null);
  useEffect(() => {
    const el = ref.current!;
    let time = 2, timer = 0;
    el.textContent = draw(time);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const view = new IntersectionObserver(([entry]) => {
      clearInterval(timer);
      if (entry.isIntersecting) timer = window.setInterval(() => (el.textContent = draw((time += 0.05))), 50);
    });
    view.observe(el);
    return () => {
      clearInterval(timer);
      view.disconnect();
    };
  }, []);
  return <pre ref={ref} aria-hidden className={`art ${className}`} />;
}
