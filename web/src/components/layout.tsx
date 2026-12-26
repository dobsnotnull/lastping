import { useEffect, useState, type ReactNode } from 'react';
import { motion, useMotionValueEvent, useScroll } from 'motion/react';
import { Link, NavLink, Outlet, useLocation } from 'react-router';
import { cn } from '@/lib/utils';
import { ease } from '@/lib/motion';
import { LASTPING } from '../lib/config';
import { short } from '../lib/format';
import { WORDMARK } from '../lib/wordmark';
import { useWallet } from '../lib/wallet';
import { GithubIcon } from './github-icon';
import { Button, Note, Panel, primaryButton } from './kit';
import { LogoMark } from './logo';
import { SmoothScroll } from './smooth-scroll';

const REPO = 'https://github.com/dobsnotnull/lastping';

function Nav({ home }: { home: boolean }) {
  const { wallet, connect, busy } = useWallet();
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  useMotionValueEvent(scrollY, 'change', (y) => setScrolled(y > 24));
  const link = ({ isActive }: { isActive: boolean }) =>
    cn('rounded-full px-3 py-1.5 text-sm transition-colors hover:text-foreground', isActive ? 'text-foreground' : 'text-muted-foreground');
  return (
    <motion.header initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease }} className="fixed inset-x-0 top-0 z-50 flex justify-center px-4 pt-4">
      <nav className={cn('flex w-full max-w-5xl items-center gap-1 rounded-full border py-2 pr-2 pl-3 transition-colors duration-500 sm:gap-2', scrolled || !home ? 'glass' : 'border-transparent')}>
        <Link to="/" aria-label="LastPing home" className="mr-auto flex items-center gap-2.5 font-semibold tracking-tight">
          <LogoMark /><span className="hidden sm:inline">LastPing</span>
        </Link>
        <NavLink to="/vault" className={link}>Vault</NavLink>
        <NavLink to="/claim" className={link}>Claim</NavLink>
        <a href={REPO} target="_blank" rel="noreferrer" aria-label="Source on GitHub" className="grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground"><GithubIcon className="size-4" /></a>
        {home ? (
          <Link to="/vault" className={cn(primaryButton, 'h-9 px-4 text-sm')}>Write your will</Link>
        ) : wallet ? (
          <span className="rounded-full border px-3 py-1.5 font-mono text-[13px]">{short(wallet.account.address)}</span>
        ) : (
          <Button primary onClick={connect} busy={busy} className="h-9 px-4 text-sm">Connect</Button>
        )}
      </nav>
    </motion.header>
  );
}

export function Layout() {
  const { pathname } = useLocation();
  const home = pathname === '/';
  useEffect(() => {
    window.__lenis?.scrollTo(0, { immediate: true });
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <div className="flex min-h-svh flex-col overflow-x-clip">
      <SmoothScroll />
      <Nav home={home} />
      <main className={cn('flex-1', !home && 'mx-auto w-full max-w-5xl px-4 pt-24')}><Outlet /></main>
      <footer className="mx-auto mt-24 w-full max-w-5xl px-4">
        <p className="text-sm text-muted-foreground">LastPing runs on BNB Smart Chain testnet with test money. Encryption by the Zama Protocol.</p>
        <pre aria-hidden className="art mt-10 overflow-hidden text-[min(2.5vw,26px)] text-[#262626] [mask-image:linear-gradient(black_20%,transparent)] select-none">{WORDMARK}</pre>
      </footer>
    </div>
  );
}

/** Shows its children only once there is a contract and a connected wallet. */
export function Gate({ children }: { children: ReactNode }) {
  const { wallet, connect, busy, error } = useWallet();
  if (LASTPING && wallet) return children;
  return (
    <Panel title={LASTPING ? 'Connect your wallet' : 'Not live yet'} className="mx-auto mt-16 max-w-md">
      {LASTPING ? (
        <div className="space-y-5">
          <p className="text-muted-foreground">LastPing runs on BNB Smart Chain testnet. Your wallet will offer to switch if it needs to.</p>
          <Button primary onClick={connect} busy={busy}>Connect wallet</Button>
          {error && <Note bad>{error}</Note>}
        </div>
      ) : (
        <p className="text-muted-foreground">Vaults open once the LastPing contract is deployed to BNB Smart Chain testnet.</p>
      )}
    </Panel>
  );
}
