import { useCallback, useEffect, useState } from 'react';
import { publicClient } from './chain';
import { LASTPING } from './config';
import type { Pulse } from '../components/heartbeat';
import { lastPingAbi } from './lastping-abi';

export type VaultInfo = { owner: string; interval: number; grace: number; lastPing: number; requestedAt: number; releasedAt: number };
/** Fixed when the contract is deployed, in seconds. */
export type Rules = { contestWindow: number; claimPeriod: number; minPeriod: number };

let rules: Promise<Rules> | undefined;
export function readRules() {
  const app = { address: LASTPING!, abi: lastPingAbi } as const;
  rules ??= Promise.all([
    publicClient.readContract({ ...app, functionName: 'contestWindow' }),
    publicClient.readContract({ ...app, functionName: 'claimPeriod' }),
    publicClient.readContract({ ...app, functionName: 'minPeriod' }),
  ]).then(([c, p, m]) => ({ contestWindow: Number(c), claimPeriod: Number(p), minPeriod: Number(m) }));
  rules.catch(() => (rules = undefined));
  return rules;
}

export function useNow() {
  const [now, set] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const t = setInterval(() => set(Date.now() / 1000), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function useVault(id?: bigint) {
  const [info, setInfo] = useState<(VaultInfo & Rules) | null>();
  const refresh = useCallback(async () => {
    if (!id || !LASTPING) return;
    const [[owner, interval, grace, lastPing, requestedAt, releasedAt], fixed] = await Promise.all([
      publicClient.readContract({ address: LASTPING, abi: lastPingAbi, functionName: 'vaultInfo', args: [id] }),
      readRules(),
    ]);
    setInfo(BigInt(owner) ? { owner, interval: Number(interval), grace: Number(grace), lastPing: Number(lastPing), requestedAt: Number(requestedAt), releasedAt: Number(releasedAt), ...fixed } : null);
  }, [id]);
  useEffect(() => {
    setInfo(undefined);
    const load = () => refresh().catch(console.error);
    load();
    const t = setInterval(load, 15_000);
    return () => clearInterval(t);
  }, [refresh]);
  return { info, refresh };
}

export type Phase = 'alive' | 'late' | 'silent' | 'contest' | 'open' | 'released';
type Status = { phase: Phase; pulse: Pulse; label: string; clock: string; until?: number };

export function status(v: VaultInfo & Rules, now: number): Status {
  const due = v.lastPing + v.interval, flatline = due + v.grace, opens = v.requestedAt + v.contestWindow;
  if (v.releasedAt) return { phase: 'released', pulse: 'dead', label: 'RELEASED', clock: 'Claims are open' };
  if (v.requestedAt && now >= opens) return { phase: 'open', pulse: 'dead', label: 'FLATLINE', clock: 'Claims are open' };
  if (v.requestedAt) return { phase: 'contest', pulse: 'weak', label: 'RELEASE STARTED', clock: 'Claims open in', until: opens };
  if (now >= flatline) return { phase: 'silent', pulse: 'dead', label: 'FLATLINE', clock: 'Release can be started' };
  if (now >= due) return { phase: 'late', pulse: 'weak', label: 'MISSED PING', clock: 'Flatline in', until: flatline };
  return { phase: 'alive', pulse: 'alive', label: 'ALIVE', clock: 'Next ping due in', until: due };
}
