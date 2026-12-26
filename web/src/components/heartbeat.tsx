import { useEffect, useRef } from 'react';

export type Pulse = 'alive' | 'weak' | 'dead';

type RGB = [number, number, number];
const GOLD: RGB = [240, 185, 11];
const ASH: RGB = [150, 150, 150];
/** Dimmed towards black instead of made transparent, so overlapping strokes do not show as beads. */
const dim = ([r, g, b]: RGB, k: number) => `rgb(${r * k},${g * k},${b * k})`;
const PERIOD = 1.15; // seconds between beats
const R_WAVE = 0.41; // where in a beat the spike sits
const SPEED = 0.62; // canvas heights the head travels per second
const STRENGTH: Record<Pulse, number> = { alive: 1, weak: 0.42, dead: 0 };

const mod = (a: number, b: number) => ((a % b) + b) % b;
const bump = (t: number, at: number, width: number, height: number) => height * Math.exp(-(((t - at) / width) ** 2));

/** One heartbeat, shaped like a real ECG: the P wave, the QRS spike, then the T wave. 1 is the top of the spike. */
function beat(t: number) {
  return (
    bump(t, 0.2, 0.04, 0.11) + bump(t, 0.375, 0.012, -0.13) + bump(t, R_WAVE, 0.017, 1.04) +
    bump(t, 0.448, 0.017, -0.31) + bump(t, 0.68, 0.055, 0.2)
  );
}

type Ring = { x: number; at: number; power: number };
type Spark = { x: number; y: number; vx: number; vy: number; at: number; life: number };

/**
 * A heart monitor on black glass. A hot point sweeps across and leaves a fading trail, each beat
 * throws sparks and sends a ripple over the floor, and the floor reflects all of it. When `pulse`
 * changes, the trace changes from that moment on: what was already drawn stays, as on a real one.
 */
export function Heartbeat({ pulse, inCard, className = '' }: { pulse: Pulse; inCard?: boolean; className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const setPulse = useRef<(p: Pulse) => void>(undefined);
  const initial = useRef(pulse);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext('2d')!;
    const layer = () => document.createElement('canvas').getContext('2d')!;
    // The trace is drawn once, then shrunk and stretched back up. That blur is the glow.
    const trace = layer(), soft = layer(), wide = layer();
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

    let W = 0, H = 0, clock = 0, last = 0, frame = 0, beatsSeen = -1;
    const history: { from: number; strength: number }[] = [{ from: -Infinity, strength: STRENGTH[initial.current] }];
    let rings: Ring[] = [];
    let sparks: Spark[] = [];

    const strengthAt = (t: number) => {
      for (let i = history.length - 1; i > 0; i--) if (t >= history[i].from) return history[i].strength;
      return history[0].strength;
    };
    /** Height of the trace at a moment in time. A weak heart also drops every other beat. */
    const level = (t: number) => {
      const n = Math.floor(t / PERIOD), s = strengthAt(t);
      if (!s) return 0;
      const skipped = s < 1 && n % 2 !== 0;
      const natural = 0.93 + 0.07 * Math.sin(n * 12.9898);
      return (skipped ? 0 : s * natural * beat(t / PERIOD - n)) + 0.006 * Math.sin(t * 9.1);
    };

    const resize = () => {
      // Glow hides the difference on large, dense screens, and the pixels add up quickly there.
      const scale = Math.min(devicePixelRatio || 1, canvas.clientWidth > 900 ? 1.5 : 2);
      W = Math.max(1, Math.round(canvas.clientWidth * scale));
      H = Math.max(1, Math.round(canvas.clientHeight * scale));
      for (const [c, k] of [[ctx, 1], [trace, 1], [soft, 5], [wide, 18]] as const) {
        c.canvas.width = Math.ceil(W / k);
        c.canvas.height = Math.ceil(H / k);
      }
      rings = [];
      sparks = [];
      if (still) clock = (0.96 * W) / (SPEED * H);
      render();
    };

    function render() {
      const base = H * 0.56, tall = H * 0.44, floor = H * 0.77;
      const loop = W + H * 0.5, speed = SPEED * H;
      const travelled = clock * speed, head = mod(travelled, loop);
      const fade = (loop / speed) * (still ? 3 : 0.42);
      const unit = H / 270;

      // 1. The trace, brightest at the head.
      trace.clearRect(0, 0, W, H);
      trace.lineCap = trace.lineJoin = 'round';
      const step = Math.max(1.5, unit * 1.6);
      let px = NaN, py = 0, pAge = 0;
      for (let x = -step; x <= W + step; x += step) {
        const age = mod(travelled - x, loop) / speed, t = clock - age;
        if (t < 0) { px = NaN; continue; }
        const y = base - tall * level(t);
        if (px === px && Math.abs(age - pAge) < 0.5) {
          const light = Math.exp(-age / fade) * Math.min(1, (loop / speed - age) / 0.5);
          const alive = strengthAt(t) > 0;
          const heat = Math.exp(-age / 0.14), rgb = alive ? GOLD : ASH;
          trace.strokeStyle = dim([rgb[0] + (255 - rgb[0]) * heat, rgb[1] + (250 - rgb[1]) * heat, rgb[2] + (228 - rgb[2]) * heat], light);
          // A real beam is thinner and fainter where it moves fast.
          trace.lineWidth = unit * (alive ? 3 - Math.min(1.2, Math.abs(y - py) / step / 9) : 1.7);
          trace.beginPath();
          trace.moveTo(px, py);
          trace.lineTo(x, y);
          trace.stroke();
        }
        px = x; py = y; pAge = age;
      }

      const headLevel = level(clock), headY = base - tall * headLevel, onScreen = head <= W;
      const power = strengthAt(clock);
      const tint = power > 0 ? GOLD : ASH;

      for (const c of [soft, wide]) {
        c.clearRect(0, 0, c.canvas.width, c.canvas.height);
        c.imageSmoothingQuality = 'high';
        c.drawImage(c === soft ? trace.canvas : soft.canvas, 0, 0, c.canvas.width, c.canvas.height);
      }

      ctx.clearRect(0, 0, W, H);
      ctx.imageSmoothingQuality = 'high';

      // 2. The floor: reflection first, then ripples, both dissolving towards the viewer.
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, floor, W, H - floor);
      ctx.clip();
      ctx.save();
      ctx.translate(0, floor * 2);
      ctx.scale(1, -1);
      ctx.globalAlpha = 0.5;
      ctx.drawImage(soft.canvas, 0, 0, W, H);
      ctx.globalAlpha = 0.16;
      ctx.drawImage(trace.canvas, 0, 0);
      ctx.restore();
      for (const r of rings) {
        const age = clock - r.at, radius = H * (0.05 + 0.62 * age), light = r.power * (1 - age / 2.4) ** 2;
        ctx.strokeStyle = `rgba(${GOLD},${0.55 * light})`;
        ctx.lineWidth = unit * 1.6;
        ctx.beginPath();
        ctx.ellipse(r.x, floor, radius, radius * 0.2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      const dissolve = ctx.createLinearGradient(0, floor, 0, H);
      dissolve.addColorStop(0, 'rgba(0,0,0,0.15)');
      dissolve.addColorStop(1, 'rgba(0,0,0,1)');
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = dissolve;
      ctx.fillRect(0, floor, W, H - floor);
      ctx.restore();

      // 3. Light on light. Screen keeps the gold from burning out to lemon.
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.7;
      ctx.drawImage(wide.canvas, 0, 0, W, H);
      ctx.globalAlpha = 0.45;
      ctx.drawImage(soft.canvas, 0, 0, W, H);
      ctx.globalAlpha = 1;
      ctx.drawImage(trace.canvas, 0, 0);

      for (const s of sparks) {
        const age = clock - s.at, light = 1 - age / s.life;
        ctx.fillStyle = `rgba(255,${200 + 40 * light},${60 + 120 * light},${light})`;
        ctx.beginPath();
        ctx.arc(s.x + s.vx * age, s.y + s.vy * age + H * 0.55 * age * age, unit * (0.5 + 1.1 * light), 0, Math.PI * 2);
        ctx.fill();
      }

      if (onScreen) {
        const glow = (x: number, y: number, r: number, a: number, rgb: RGB) => {
          const g = ctx.createRadialGradient(x, y, 0, x, y, r);
          g.addColorStop(0, `rgba(${rgb},${a})`);
          g.addColorStop(0.25, `rgba(${rgb},${a * 0.32})`);
          g.addColorStop(1, `rgba(${rgb},0)`);
          ctx.fillStyle = g;
          ctx.fillRect(x - r, y - r, r * 2, r * 2);
        };
        const swell = 1 + Math.max(0, headLevel);
        glow(head, headY, unit * 120 * swell, 0.34, tint);
        glow(head, headY, unit * 15 * swell, 1, [255, 250, 232]);
        // A thin lens streak that flares with the spike, and the light it drops on the floor.
        ctx.save();
        ctx.translate(head, headY);
        ctx.scale(1, 0.014);
        ctx.translate(-head, -headY);
        glow(head, headY, unit * (90 + 330 * Math.max(0, headLevel)), 0.75, tint);
        ctx.restore();
        ctx.save();
        ctx.translate(head, floor);
        ctx.scale(1, 0.13);
        ctx.translate(-head, -floor);
        glow(head, floor, unit * 150 * swell, 0.3, tint);
        ctx.restore();
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    function tick(now: number) {
      frame = requestAnimationFrame(tick);
      // Capped, so a background tab does not come back with a jump.
      clock += Math.min(0.05, (now - last) / 1000);
      last = now;
      const seen = Math.floor(clock / PERIOD - R_WAVE);
      if (seen !== beatsSeen) {
        beatsSeen = seen;
        const head = mod(clock * SPEED * H, W + H * 0.5), y = H * 0.56 - H * 0.44 * level((seen + R_WAVE) * PERIOD), power = strengthAt(clock);
        if (head <= W && level(clock) > 0.2) {
          rings.push({ x: head, at: clock, power });
          for (let i = 0; i < 16 * power; i++) {
            const angle = -Math.PI * Math.random(), v = H * (0.08 + 0.38 * Math.random());
            sparks.push({ x: head, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v * 0.7, at: clock, life: 0.4 + 0.8 * Math.random() });
          }
        }
      }
      rings = rings.filter((r) => clock - r.at < 2.4);
      sparks = sparks.filter((s) => clock - s.at < s.life);
      render();
    }

    setPulse.current = (p) => {
      const strength = STRENGTH[p];
      if (strength === history.at(-1)!.strength) return;
      if (still) history.length = 0;
      history.push({ from: still ? -Infinity : clock, strength });
      if (history.length > 12) history.splice(0, 1);
      if (still) render();
    };

    const sizes = new ResizeObserver(resize);
    sizes.observe(canvas);
    // Nothing is drawn while it is scrolled out of view.
    const view = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (!entry.isIntersecting || still) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    });
    view.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      sizes.disconnect();
      view.disconnect();
    };
  }, []);

  useEffect(() => setPulse.current?.(pulse), [pulse]);

  const label = { alive: 'Heartbeat: steady', weak: 'Heartbeat: weak', dead: 'Heartbeat: flatline' }[pulse];
  // Absolutely placed, so the canvas can never push its own container taller.
  return (
    <div className={`relative ${className}`}>
      <canvas ref={canvasRef} role="img" aria-label={label} className={`absolute inset-0 size-full mix-blend-screen ${inCard ? '[mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]' : ''}`} />
    </div>
  );
}
