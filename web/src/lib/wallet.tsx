import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { connectWallet, type Wallet } from './chain';
import { explain } from './format';

type State = { wallet?: Wallet; error?: string; busy: boolean; connect: () => Promise<void> };
const Context = createContext<State>(null!);
export const useWallet = () => useContext(Context);

export function WalletProvider({ children }: { children: ReactNode }) {
  const [wallet, setWallet] = useState<Wallet>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function connect() {
    setBusy(true);
    setError(undefined);
    try {
      setWallet(await connectWallet());
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const eth = window.ethereum;
    if (!eth) return;
    // A different account or network invalidates everything on screen, so start again.
    const reset = () => setWallet(undefined);
    eth.on('accountsChanged', reset);
    eth.on('chainChanged', reset);
    eth.request({ method: 'eth_accounts' }).then(async (accounts) => {
      if (accounts.length && Number(await eth.request({ method: 'eth_chainId' })) === 97) connect();
    }, () => {});
    return () => {
      eth.removeListener('accountsChanged', reset);
      eth.removeListener('chainChanged', reset);
    };
  }, []);

  return <Context.Provider value={{ wallet, error, busy, connect }}>{children}</Context.Provider>;
}
