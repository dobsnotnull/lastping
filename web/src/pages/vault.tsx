import { useCallback, useEffect, useState } from 'react';
import { parseEventLogs, type Hex } from 'viem';
import { Heartbeat } from '../components/heartbeat';
import { Gate } from '../components/layout';
import { Button, Cipher, Note, Panel, Row } from '../components/kit';
import { Remainder } from '../components/remainder';
import { DEFAULT_PERIODS, PeriodFields, periodProblem, useMinPeriod, type Periods } from '../components/period-fields';
import { EMPTY_WILL, problem, sealWill, WillFields, type Will } from '../components/will-form';
import { confirm, decrypt, encrypt, publicClient, type Wallet } from '../lib/chain';
import { CUSDC, cusdcAbi, LASTPING, USDC, usdcAbi } from '../lib/config';
import { duration, parseUsd, period, usd } from '../lib/format';
import { openLetter } from '../lib/letter';
import { lastPingAbi } from '../lib/lastping-abi';
import { useTask } from '../lib/use-task';
import { status, useNow, useVault } from '../lib/vault';
import { useWallet } from '../lib/wallet';

const app = { address: LASTPING!, abi: lastPingAbi } as const;
const cusdc = { address: CUSDC, abi: cusdcAbi } as const;

export const VaultPage = () => <Gate><Vaults /></Gate>;

function Vaults() {
  const wallet = useWallet().wallet!;
  const [ids, setIds] = useState<readonly bigint[]>();
  const [selected, select] = useState<bigint | 'new'>();
  const [failed, setFailed] = useState(false);

  const load = useCallback(async (pick?: bigint) => {
    try {
      const mine = await publicClient.readContract({ ...app, functionName: 'vaultsOf', args: [wallet.account.address] });
      setIds(mine);
      select(pick ?? mine.at(-1) ?? 'new');
    } catch (e) {
      console.error(e);
      setFailed(true);
    }
  }, [wallet]);
  useEffect(() => void load(), [load]);

  if (failed) return <div className="mt-16"><Note bad>Could not reach BNB testnet. Reload to try again.</Note></div>;
  if (!ids || !selected) return <p className="mt-16 text-muted-foreground">Reading the chain...</p>;
  return (
    <div className="mt-8 space-y-8">
      {ids.length > 0 && (
        <nav aria-label="Your vaults" className="flex flex-wrap items-center gap-2">
          {ids.map((id) => <Button key={String(id)} aria-pressed={selected === id} className={selected === id ? 'border-gold text-gold' : ''} onClick={() => select(id)}>Vault #{String(id).padStart(4, '0')}</Button>)}
          <Button aria-pressed={selected === 'new'} className={selected === 'new' ? 'border-gold text-gold' : ''} onClick={() => select('new')}>New vault</Button>
        </nav>
      )}
      {selected === 'new' ? <Create wallet={wallet} onDone={load} /> : <Console key={String(selected)} wallet={wallet} id={selected} />}
    </div>
  );
}

function Create({ wallet, onDone }: { wallet: Wallet; onDone: (id: bigint) => Promise<void> }) {
  const [will, setWill] = useState<Will>(EMPTY_WILL);
  const [periods, setPeriods] = useState<Periods>(DEFAULT_PERIODS);
  const min = useMinPeriod();
  const task = useTask();
  const create = () => task.run('create', async (step) => {
    step('Encrypting your will in this browser...');
    const sealed = await sealWill(wallet, will);
    step('Waiting for your wallet...');
    const hash = await wallet.writeContract({ ...app, functionName: 'createVault', args: [BigInt(periods.interval), BigInt(periods.grace), sealed] });
    step('Writing it to the chain...');
    const { logs } = await confirm(hash);
    const [event] = parseEventLogs({ abi: lastPingAbi, logs, eventName: 'VaultCreated' });
    await onDone(event.args.vaultId);
  });
  return (
    <Panel title="New will">
      <form className="space-y-6" onSubmit={(e) => { e.preventDefault(); create(); }}>
        <WillFields will={will} onChange={setWill} />
        <PeriodFields periods={periods} onChange={setPeriods} min={min} />
        <Note>Heirs, shares and letter are encrypted before they leave this page. You add the money next.</Note>
        <Button primary type="submit" busy={!!task.active} disabled={!!problem(will) || !!periodProblem(periods, min)}>Seal the will</Button>
        {task.step && <Note>{task.step}</Note>}
        {task.error && <Note bad>{task.error}</Note>}
      </form>
    </Panel>
  );
}

function Console({ wallet, id }: { wallet: Wallet; id: bigint }) {
  const { info, refresh } = useVault(id);
  const now = useNow();
  const task = useTask();
  const [balance, setBalance] = useState<bigint>();
  const [purse, setPurse] = useState<bigint>();
  const [will, setWill] = useState<Will>();
  const [draft, setDraft] = useState<Will>();
  const [amount, setAmount] = useState('');
  const [timer, setTimer] = useState<Periods>();
  const [confirmation, setConfirmation] = useState<string>();
  if (!info) return <p className="text-muted-foreground">Reading vault #{String(id)}...</p>;

  const me = wallet.account.address;
  const s = status(info, now);
  const locked = info.releasedAt > 0;
  const value = parseUsd(amount);
  const busy = (name: string) => task.active === name;

  const ping = () => task.run('ping', async (step) => {
    step('Waiting for your wallet...');
    await confirm(await wallet.writeContract({ ...app, functionName: 'ping', args: [id] }));
    await refresh();
  });

  const savePeriods = () => task.run('timer', async (step) => {
    step('Waiting for your wallet...');
    await confirm(await wallet.writeContract({ ...app, functionName: 'setPeriods', args: [id, BigInt(timer!.interval), BigInt(timer!.grace)] }));
    setTimer(undefined);
    await refresh();
  });

  const disperse = () => task.run('disperse', async (step) => {
    step('Waiting for your wallet...');
    await confirm(await wallet.writeContract({ ...app, functionName: 'disperse', args: [id] }));
    setConfirmation(undefined);
    await refresh();
  });

  const readBalances = async () => {
    const [vault, mine] = await Promise.all([
      publicClient.readContract({ ...app, functionName: 'balanceOf', args: [id] }),
      publicClient.readContract({ ...cusdc, functionName: 'confidentialBalanceOf', args: [me] }),
    ]);
    const [v] = await decrypt(wallet, LASTPING!, [vault]);
    const [m] = await decrypt(wallet, CUSDC, [mine]);
    setBalance(v as bigint);
    setPurse(m as bigint);
  };
  const reveal = () => task.run('reveal', async (step) => { step('Decrypting. Sign the request in your wallet...'); await readBalances(); });

  const faucet = () => task.run('faucet', async (step) => {
    const units = 1000n * 1_000_000n;
    step('1/3 Minting test USDC...');
    await confirm(await wallet.writeContract({ address: USDC, abi: usdcAbi, functionName: 'mint', args: [me, units] }));
    step('2/3 Approving the wrapper...');
    await confirm(await wallet.writeContract({ address: USDC, abi: usdcAbi, functionName: 'approve', args: [CUSDC, units] }));
    step('3/3 Making it confidential...');
    await confirm(await wallet.writeContract({ ...cusdc, functionName: 'wrap', args: [me, units] }));
    setPurse(undefined);
  });

  const move = (kind: 'deposit' | 'withdraw') => task.run(kind, async (step) => {
    if (kind === 'deposit' && !(await publicClient.readContract({ ...cusdc, functionName: 'isOperator', args: [me, LASTPING!] }))) {
      step('Allowing LastPing to move your cUSDC for one hour...');
      await confirm(await wallet.writeContract({ ...cusdc, functionName: 'setOperator', args: [LASTPING!, Math.floor(Date.now() / 1000) + 3600] }));
    }
    step('Encrypting the amount...');
    const { encryptedValues, inputProof } = await encrypt(wallet, LASTPING!, [{ type: 'euint64', value: value! }]);
    step('Waiting for your wallet...');
    await confirm(await wallet.writeContract({ ...app, functionName: kind, args: [id, encryptedValues[0] as Hex, inputProof as Hex] }));
    setAmount('');
    step('Decrypting your new balance...');
    await Promise.all([refresh(), readBalances()]);
  });

  const readWill = () => task.run('will', async (step) => {
    step('Decrypting your will...');
    const [[heirs, shares, key], letter] = await Promise.all([
      publicClient.readContract({ ...app, functionName: 'willOf', args: [id] }),
      publicClient.readContract({ ...app, functionName: 'letterOf', args: [id] }),
    ]);
    const clear = await decrypt(wallet, LASTPING!, [...heirs, ...shares, key]);
    const slots = heirs.map((_, i) => ({ address: String(clear[i]), share: String(clear[heirs.length + i]) }));
    setWill({ heirs: slots.filter((h) => BigInt(h.address) !== 0n), letter: await openLetter(letter, clear.at(-1) as bigint) });
  });

  const rewrite = () => task.run('rewrite', async (step) => {
    step('Encrypting your will in this browser...');
    const sealed = await sealWill(wallet, draft!);
    step('Waiting for your wallet...');
    await confirm(await wallet.writeContract({ ...app, functionName: 'updateWill', args: [id, sealed] }));
    setWill(draft);
    setDraft(undefined);
    await refresh();
  });

  return (
    <div className="space-y-8">
      <Panel title={`Vault #${String(id).padStart(4, '0')}`}>
        <Heartbeat pulse={s.pulse} inCard className="-mx-5 h-56 sm:-mx-7 sm:h-72" />
        <div className="mt-6 flex flex-wrap items-end justify-between gap-6">
          <div className="min-w-0">
            <Row label="Status"><span className={s.pulse === 'dead' ? 'text-foreground' : 'text-gold'}>{s.label}</span></Row>
            <Row label="Clock">{s.clock} {s.until && duration(s.until - now)}</Row>
          </div>
          <Button primary disabled={locked || !!task.active} busy={busy('ping')} onClick={ping}>I'm still here</Button>
        </div>
        {s.phase === 'silent' && <div className="mt-4"><Note bad>You are late, and anyone can start the release now. Ping to stay in control.</Note></div>}
        {s.phase === 'contest' && <div className="mt-4"><Note bad>Someone has started the release. Ping before the clock runs out to cancel it.</Note></div>}
        {s.phase === 'open' && <div className="mt-4"><Note bad>Claims are open, but nobody has claimed yet. A ping, or any other change to the vault, takes it back.</Note></div>}
        {locked && <div className="mt-4"><Note bad>Someone has claimed, so this vault can no longer be changed.</Note></div>}
      </Panel>

      {locked && <Remainder wallet={wallet} id={id} opensAt={info.releasedAt + info.claimPeriod} isOwner />}

      {(task.step || task.error) && <div aria-live="polite">{task.step ? <Note>{task.step}</Note> : <Note bad>{task.error}</Note>}</div>}

      {!locked && (
        <Panel title="Timer">
          {timer ? (
            <div className="space-y-4">
              <PeriodFields periods={timer} onChange={setTimer} min={info.minPeriod} />
              <Note>Saving also counts as a ping, so the new clock starts from that moment.</Note>
              <div className="flex flex-wrap items-center gap-2">
                <Button primary disabled={!!periodProblem(timer, info.minPeriod) || (timer.interval === info.interval && timer.grace === info.grace) || !!task.active} busy={busy('timer')} onClick={savePeriods}>Save timer</Button>
                <Button disabled={!!task.active} onClick={() => setTimer(undefined)}>Cancel</Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <Row label="Ping every">{period(info.interval)}</Row>
                <Row label="Then wait">{period(info.grace)}</Row>
              </div>
              <Button disabled={!!task.active} onClick={() => setTimer({ interval: info.interval, grace: info.grace })}>Change</Button>
            </div>
          )}
        </Panel>
      )}

      <div className="grid items-start gap-8 lg:grid-cols-2">
        <Panel title="Money">
          <Row label="In the vault"><Cipher value={balance === undefined ? undefined : usd(balance)} /></Row>
          <Row label="Your wallet"><Cipher value={purse === undefined ? undefined : usd(purse)} /></Row>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button disabled={!!task.active} busy={busy('reveal')} onClick={reveal}>Decrypt</Button>
            <Button disabled={!!task.active} busy={busy('faucet')} onClick={faucet}>Get $1,000 test cUSDC</Button>
          </div>
          {!locked && (
            <div className="mt-6 space-y-3">
              <label className="block"><span className="mb-2 block text-sm text-muted-foreground">Amount in cUSDC</span>
                <input inputMode="decimal" placeholder="250" value={amount} onChange={(e) => setAmount(e.target.value)} /></label>
              {value && (
                <div>
                  <Row label="1% fee">{usd(value / 100n)}</Row>
                  <Row label="After fee">{usd(value - value / 100n)}</Row>
                </div>
              )}
              <Note>LastPing takes 1% of each deposit and withdrawal, and 1% of what is left when the vault is released to your heirs.</Note>
              <div className="flex flex-wrap items-center gap-2">
                <Button primary disabled={!value || !!task.active} busy={busy('deposit')} onClick={() => move('deposit')}>Deposit</Button>
                <Button disabled={!value || !!task.active} busy={busy('withdraw')} onClick={() => move('withdraw')}>Withdraw</Button>
              </div>
            </div>
          )}
        </Panel>

        <Panel title="Will">
          {draft ? (
            <div className="space-y-4">
              <WillFields will={draft} onChange={setDraft} />
              <div className="flex flex-wrap items-center gap-2">
                <Button primary disabled={!!problem(draft) || !!task.active} busy={busy('rewrite')} onClick={rewrite}>Seal changes</Button>
                <Button disabled={!!task.active} onClick={() => setDraft(undefined)}>Cancel</Button>
              </div>
            </div>
          ) : will ? (
            <div className="space-y-4">
              <ul>{will.heirs.map((h, i) => <li key={i} className="flex justify-between gap-4"><span className="min-w-0 break-all">{h.address}</span><span className="text-gold">{h.share}%</span></li>)}</ul>
              <blockquote className="border-l  pl-4 break-words whitespace-pre-wrap">{will.letter || <span className="text-muted-foreground">No letter.</span>}</blockquote>
              {!locked && <Button disabled={!!task.active} onClick={() => setDraft(will)}>Rewrite</Button>}
            </div>
          ) : (
            <div className="space-y-4">
              <Row label="Heirs"><Cipher width={18} /></Row>
              <Row label="Letter"><Cipher width={18} /></Row>
              <Button disabled={!!task.active} busy={busy('will')} onClick={readWill}>Decrypt</Button>
            </div>
          )}
          <div className="mt-6"><Note>Tell your heirs that vault #{String(id)} exists. The chain keeps it secret, even from them.</Note></div>
        </Panel>
      </div>

      {!locked && s.phase !== 'open' && (
        <Panel title="Disperse now">
          <div className="space-y-4">
            <p>Don't want to wait? Open the vault to your heirs today. They can claim their shares and read your letter right away.</p>
            {confirmation === undefined ? (
              <Button disabled={!!task.active} onClick={() => setConfirmation('')}>Disperse now</Button>
            ) : (
              <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); disperse(); }}>
                <Note bad>You can only undo this until the first claim. Anyone can make that claim, even a stranger, though a stranger gets nothing.</Note>
                <Note>LastPing takes 1% of what is in the vault before it is shared out.</Note>
                <label className="block"><span className="mb-2 block text-sm text-muted-foreground">Type disperse to confirm</span>
                  <input autoFocus autoComplete="off" spellCheck={false} value={confirmation} onChange={(e) => setConfirmation(e.target.value)} /></label>
                <div className="flex flex-wrap items-center gap-2">
                  <Button primary type="submit" disabled={confirmation.trim().toLowerCase() !== 'disperse' || !!task.active} busy={busy('disperse')}>Open to my heirs</Button>
                  <Button type="button" disabled={!!task.active} onClick={() => setConfirmation(undefined)}>Cancel</Button>
                </div>
              </form>
            )}
          </div>
        </Panel>
      )}
    </div>
  );
}
