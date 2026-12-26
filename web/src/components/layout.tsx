import type { ReactNode } from 'react';
import { Link, NavLink, Outlet } from 'react-router';
import { LASTPING } from '../lib/config';
import { short } from '../lib/format';
import { useWallet } from '../lib/wallet';
import { Button, Note, Panel } from './ui';

function toggleTheme() {
  localStorage.theme = document.documentElement.classList.toggle('light') ? 'light' : 'dark';
}

export function Layout() {
  const { wallet, connect, busy } = useWallet();
  const link = ({ isActive }: { isActive: boolean }) => `px-1 uppercase hover:text-gold ${isActive ? 'text-gold' : 'text-dim'}`;
  return (
    <div className="mx-auto flex min-h-screen max-w-5xl flex-col px-4">
      <header className="sticky top-3 z-10 my-3 flex flex-wrap items-center gap-x-4 gap-y-1 border border-dashed border-line bg-bg/80 px-4 py-2 backdrop-blur-md">
        <Link to="/" className="flex items-center gap-2 font-bold text-gold"><img src="/icon.svg" alt="" className="size-7" />LASTPING</Link>
        <nav className="flex gap-2">
          <NavLink to="/vault" className={link}>Vault</NavLink>
          <NavLink to="/claim" className={link}>Claim</NavLink>
        </nav>
        <span className="ml-auto flex items-center gap-2">
          <Button onClick={toggleTheme} aria-label="Switch between light and dark">◐</Button>
          {wallet ? <span className="text-dim">{short(wallet.account.address)}</span> : <Button onClick={connect} busy={busy}>Connect</Button>}
        </span>
      </header>
      <main className="flex-1"><Outlet /></main>
      <footer className="mt-20 mb-6 border-t border-dashed border-line pt-4 text-dim">
        LastPing runs on BNB Smart Chain testnet with test money. Encryption by the Zama Protocol.
      </footer>
    </div>
  );
}

/** Shows its children only once there is a contract and a connected wallet. */
export function Gate({ children }: { children: ReactNode }) {
  const { wallet, connect, busy, error } = useWallet();
  if (LASTPING && wallet) return children;
  return (
    <Panel title={LASTPING ? 'Wallet needed' : 'Not live yet'} className="mx-auto mt-16 max-w-xl">
      {LASTPING ? (
        <div className="space-y-4">
          <p>Connect a wallet on BNB Smart Chain testnet to continue.</p>
          <Button primary onClick={connect} busy={busy}>Connect wallet</Button>
          {error && <Note bad>{error}</Note>}
        </div>
      ) : (
        <p>The LastPing contract has not been deployed yet. Set VITE_LASTPING_ADDRESS once it is.</p>
      )}
    </Panel>
  );
}
