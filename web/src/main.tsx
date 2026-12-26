import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router';
import './index.css';
import { Layout } from './components/layout';
import { WalletProvider } from './lib/wallet';
import { ClaimPage } from './pages/claim';
import { Landing } from './pages/landing';
import { VaultPage } from './pages/vault';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <WalletProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Landing />} />
            <Route path="vault" element={<VaultPage />} />
            <Route path="claim" element={<ClaimPage />} />
            <Route path="*" element={<p className="py-24 text-center">404: no pulse here.</p>} />
          </Route>
        </Routes>
      </BrowserRouter>
    </WalletProvider>
  </StrictMode>,
);
