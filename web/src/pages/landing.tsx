import { Fragment, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { motion, useScroll, useTransform } from 'motion/react';
import { ArrowRight, Check, Lock, Minus, UserRound, Vault } from 'lucide-react';
import { Link } from 'react-router';
import { ease } from '@/lib/motion';
import { cn } from '@/lib/utils';
import { Heartbeat, type Pulse } from '../components/heartbeat';
import { Hourglass } from '../components/hourglass';
import { Button, Cipher, primaryButton, quietButton } from '../components/kit';
import { AnimatedBeam } from '../components/ui/animated-beam';
import { BorderBeam } from '../components/ui/border-beam';
import { MagicCard } from '../components/ui/magic-card';

const FamilyGlobe = lazy(() => import('../components/family-globe'));

export function Landing() {
  return (
    <>
      <Hero />
      <HowItWorks />
      <WhoSees />
      <Anywhere />
      <section className="mx-auto max-w-5xl px-4 pt-32 text-center sm:pt-44">
        <Reveal>
          <h2 className="font-mono text-[clamp(2.2rem,6vw,4.5rem)] leading-none font-semibold tracking-[-0.06em]">Still here?</h2>
          <p className="mx-auto mt-5 max-w-md text-muted-foreground">Good. Write it down while you are.</p>
          <Link to="/vault" className={cn(primaryButton, 'group mt-8 h-12 px-7')}>Write your will<Arrow /></Link>
        </Reveal>
      </section>
    </>
  );
}

const Arrow = () => <ArrowRight aria-hidden className="size-4 transition-transform duration-500 ease-apple group-hover:translate-x-0.5" />;

const Reveal = ({ children, className }: { children: ReactNode; className?: string }) => (
  <motion.div initial={{ opacity: 0, y: 24, filter: 'blur(8px)' }} whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }} viewport={{ once: true, margin: '-80px' }} transition={{ duration: 1, ease }} className={className}>
    {children}
  </motion.div>
);

const HEADLINE = ['A', 'secret', 'will', 'for', 'your', 'crypto.'];

function Hero() {
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ['start start', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], [0, -90]);
  const opacity = useTransform(scrollYProgress, [0, 0.6], [1, 0]);
  const [stage, setStage] = useState(0);
  const pulse: Pulse = (['alive', 'weak', 'dead', 'dead'] as const)[stage];

  return (
    <section ref={ref} className="relative flex min-h-svh flex-col pt-28">
      <motion.div style={{ y, opacity }} className="relative z-10 mx-auto w-full max-w-5xl px-4 text-center">
        <h1 className="font-mono text-[clamp(2.4rem,6.4vw,5rem)] leading-[0.98] font-semibold tracking-[-0.065em]">
          {HEADLINE.map((word, i) => (
            <Fragment key={word}>
            {i === 3 && <br />}
            <span className="inline-block overflow-hidden px-[0.11em] pb-[0.12em] align-bottom">
              <motion.span className="inline-block" initial={{ y: '105%', opacity: 0, filter: 'blur(10px)' }} animate={{ y: '0%', opacity: 1, filter: 'blur(0px)' }} transition={{ duration: 1.1, ease, delay: 0.15 + i * 0.08 }}>
                {word}
              </motion.span>
            </span>
            </Fragment>
          ))}
        </h1>
        <motion.p initial={{ opacity: 0, y: 16, filter: 'blur(6px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} transition={{ duration: 1, ease, delay: 0.7 }} className="mx-auto mt-6 max-w-xl text-[clamp(1rem,1.6vw,1.15rem)] leading-relaxed text-balance text-muted-foreground">
          Check in now and then. If you stop, your people can claim what you left them, and nobody else can see who they are or how much.
        </motion.p>
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, ease, delay: 0.9 }} className="mt-8 flex flex-wrap justify-center gap-3">
          <Link to="/vault" className={cn(primaryButton, 'group h-12 px-7')}>Write your will<Arrow /></Link>
          <Link to="/claim" className={cn(quietButton, 'h-12 px-7 text-[15px]')}>Claim from a vault</Link>
        </motion.div>
      </motion.div>

      <Heartbeat pulse={pulse} className="-mt-4 min-h-[300px] flex-1 sm:-mt-6" />
      <div className="relative z-10 mx-auto -mt-10 w-full max-w-4xl px-4 pb-8"><Simulation stage={stage} setStage={setStage} /></div>
    </section>
  );
}

/** A scripted preview that drives the hero's heartbeat. Nothing here touches the chain, and it says so. */
function Simulation({ stage, setStage }: { stage: number; setStage: (n: number) => void }) {
  useEffect(() => {
    if (stage === 0 || stage === 3) return;
    const t = setTimeout(() => setStage(stage + 1), stage === 1 ? 4200 : 2600);
    return () => clearTimeout(t);
  }, [stage, setStage]);
  const open = stage === 3;
  const cell = (label: string, value: ReactNode, wide?: boolean) => (
    <div className={cn('min-w-0', wide && 'col-span-2 sm:col-span-1')}>
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate font-mono text-[15px]">{value}</dd>
    </div>
  );
  return (
    <motion.div initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1, ease, delay: 1.1 }} className="glass relative flex flex-col gap-5 rounded-2xl border p-5 sm:flex-row sm:items-center">
      <dl className="grid min-w-0 flex-1 grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-[1fr_1fr_2fr]">
        {cell('Demo vault', <span className={stage < 2 ? 'text-gold' : ''}>{['Alive', 'Missed ping', 'Flatline', 'Claimed'][stage]}</span>)}
        {cell("Mum's share", <Cipher value={open ? '$2,450.00' : undefined} width={9} />)}
        {cell('Last words', <Cipher value={open ? 'Buy the house. I love you.' : undefined} width={26} />, true)}
      </dl>
      <Button primary disabled={stage === 1 || stage === 2} onClick={() => setStage(open ? 0 : 1)} className="sm:w-40">{open ? 'Bring me back' : 'Stop pinging'}</Button>
      <BorderBeam size={120} duration={9} colorFrom="#f0b90b" colorTo="#fff3c4" />
    </motion.div>
  );
}

function Card({ title, text, children, className }: { title: string; text: string; children: ReactNode; className?: string }) {
  return (
    <MagicCard className={cn('flex h-full flex-col', className)} spotlight="rgb(240 185 11 / 9%)" border="rgb(240 185 11 / 60%)">
      <div className="p-6 sm:p-7">
        <h3 className="text-lg font-medium tracking-tight">{title}</h3>
        <p className="mt-1.5 max-w-md text-[15px] leading-relaxed text-muted-foreground">{text}</p>
      </div>
      <div className="relative mt-auto min-h-52 flex-1">{children}</div>
    </MagicCard>
  );
}

function HowItWorks() {
  return (
    <section className="mx-auto max-w-5xl px-4 pt-32 sm:pt-40">
      <Reveal><h2 className="max-w-xl font-mono text-[clamp(1.9rem,4.4vw,3.2rem)] leading-[1.05] font-semibold tracking-[-0.05em]">Four steps, and only one of them repeats.</h2></Reveal>
      <div className="mt-12 grid gap-4 md:grid-cols-5">
        <Reveal className="md:col-span-3">
          <Card title="Lock" text="Put money in a vault and choose who gets what. Names and shares are encrypted before they leave your browser."><SealedSlots /></Card>
        </Reveal>
        <Reveal className="md:col-span-2">
          <Card title="Ping" text="Tap one button to say you are still here. Every 30 days, or as often as you like."><PingRings /></Card>
        </Reveal>
        <Reveal className="md:col-span-2">
          <Card title="Flatline" text="Miss a ping and a grace period runs. Even then, one ping cancels the release before anyone can claim.">
            <div className="flex h-full items-end justify-center overflow-hidden pb-5"><Hourglass className="text-[9px] text-gold sm:text-[10px]" /></div>
          </Card>
        </Reveal>
        <Reveal className="md:col-span-3">
          <Card title="Pass on" text="Anyone may try to claim. Your people are paid their share. A stranger is paid an encrypted zero, and from outside the two look the same."><Payout /></Card>
        </Reveal>
      </div>
    </section>
  );
}

const SealedSlots = () => (
  <ul aria-hidden className="absolute inset-x-6 top-0 bottom-0 overflow-hidden [mask-image:linear-gradient(black_45%,transparent)] sm:inset-x-7">
    {Array.from({ length: 7 }, (_, i) => (
      <li key={i} className="flex items-center gap-3 border-t py-2.5 text-sm">
        <Lock className="size-3.5 text-gold" />
        <span className="w-14 shrink-0 text-muted-foreground">Heir {i + 1}</span>
        <span className="min-w-0 flex-1 truncate"><Cipher width={24} /></span>
        <Cipher width={3} />
      </li>
    ))}
  </ul>
);

const PingRings = () => (
  <div aria-hidden className="absolute inset-0 grid place-items-center overflow-hidden">
    {[0, 1, 2].map((i) => (
      <motion.span key={i} className="absolute size-24 rounded-full border border-gold" initial={{ scale: 1, opacity: 0 }} animate={{ scale: 3.2, opacity: [0, 0.55, 0] }} transition={{ duration: 3.6, delay: i * 1.2, repeat: Infinity, ease: 'easeOut' }} />
    ))}
    <span className="grid size-24 place-items-center rounded-full bg-gold text-[15px] font-medium text-ink">I'm here</span>
  </div>
);

function Payout() {
  const box = useRef<HTMLDivElement>(null), from = useRef<HTMLDivElement>(null);
  const a = useRef<HTMLDivElement>(null), b = useRef<HTMLDivElement>(null), c = useRef<HTMLDivElement>(null);
  const people = [[a, 'Mum', '$1,225.00'], [b, 'Brother', '$735.00'], [c, 'Stranger', '$0.00']] as const;
  return (
    <div ref={box} className="absolute inset-0 flex items-center justify-between px-7 pb-6 sm:px-14">
      <div ref={from} className="z-10 grid size-16 place-items-center rounded-2xl border bg-card"><Vault aria-hidden className="size-7 text-gold" /></div>
      <ul className="z-10 space-y-3">
        {people.map(([ref, name, amount]) => (
          <li key={name} className="flex items-center gap-3">
            <div ref={ref} className="grid size-10 place-items-center rounded-full border bg-card"><UserRound aria-hidden className="size-4" /></div>
            <span className="w-24 text-sm"><span className="block">{name}</span><span className="block font-mono text-[13px] text-muted-foreground">{amount}</span></span>
          </li>
        ))}
      </ul>
      {people.map(([ref, name], i) => (
        <AnimatedBeam key={name} containerRef={box} fromRef={from} toRef={ref} curvature={(1 - i) * 46} duration={4} delay={i * 0.25} pathColor="#fff" pathOpacity={0.12} gradientStartColor="#f0b90b" gradientStopColor="#ffe48a" />
      ))}
    </div>
  );
}

const DATA: [string, string, string, string][] = [
  ['Amount in the vault', '', 'Yes', 'Own share'],
  ['Who the heirs are', '', 'Yes', 'Only themselves'],
  ['Your last words', '', 'Yes', 'After claiming'],
  ['When you last pinged', 'Yes', 'Yes', 'Yes'],
  ['Who tried to claim', 'Yes', 'Yes', 'Yes'],
];

function WhoSees() {
  return (
    <section className="mx-auto max-w-5xl px-4 pt-32 sm:pt-40">
      <Reveal>
        <h2 className="max-w-2xl font-mono text-[clamp(1.9rem,4.4vw,3.2rem)] leading-[1.05] font-semibold tracking-[-0.05em]">The chain is public. Your family isn't.</h2>
        <div className="mt-10 overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left text-[15px]">
            <thead className="text-sm text-muted-foreground"><tr>{['Data', 'Public', 'You', 'An heir'].map((h) => <th key={h} scope="col" className="pb-3 font-normal">{h}</th>)}</tr></thead>
            <tbody>
              {DATA.map(([what, ...who]) => (
                <tr key={what} className="border-t">
                  <th scope="row" className="py-4 font-normal">{what}</th>
                  {who.map((w, i) => (
                    <td key={i} className={w ? 'text-muted-foreground' : 'text-gold'}>
                      <span className="inline-flex items-center gap-2">{w === 'Yes' ? <Check aria-hidden className="size-4" /> : w ? <Minus aria-hidden className="size-4" /> : <Lock aria-hidden className="size-4" />}{w || 'Encrypted'}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Reveal>
    </section>
  );
}

function Anywhere() {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const view = new IntersectionObserver(([e]) => e.isIntersecting && setNear(true), { rootMargin: '300px' });
    view.observe(ref.current!);
    return () => view.disconnect();
  }, []);
  return (
    <section className="mx-auto grid max-w-5xl items-center gap-8 px-4 pt-32 sm:pt-40 md:grid-cols-2">
      <Reveal>
        <h2 className="font-mono text-[clamp(1.9rem,4.4vw,3.2rem)] leading-[1.05] font-semibold tracking-[-0.05em]">Your people can be anywhere.</h2>
        <p className="mt-5 max-w-md leading-relaxed text-muted-foreground">No bank, no lawyer, no paperwork across borders. An heir needs their own wallet and your vault number, so tell them it exists.</p>
      </Reveal>
      <div ref={ref} className="aspect-square w-full">{near && <Suspense><FamilyGlobe /></Suspense>}</div>
    </section>
  );
}
