import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Heartbeat } from '../components/heartbeat';
import { Gate } from '../components/layout';
import { Remainder } from '../components/remainder';
import { Button, Cipher, Note, Panel, Row } from '../components/kit';
import { confirm, decrypt, publicClient } from '../lib/chain';
import { LASTPING } from '../lib/config';
import { duration, usd } from '../lib/format';
import { openLetter } from '../lib/letter';
import { lastPingAbi } from '../lib/lastping-abi';
import { useTask } from '../lib/use-task';
import { status, useNow, useVault } from '../lib/vault';
import { useWallet } from '../lib/wallet';

const app = { address: LASTPING!, abi: lastPingAbi } as const;

export const ClaimPage = () => <Gate><Find /></Gate>;

function Find() {
  const [params, setParams] = useSearchParams();
  const raw = params.get('v') ?? '';
  const id = /^[1-9]\d{0,17}$/.test(raw) ? BigInt(raw) : undefined;
  const account = useWallet().wallet!.account.address;
  return (
    <div className="mt-8 space-y-8">
      <Panel title="Find a vault">
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); setParams({ v: String(new FormData(e.currentTarget).get('v')).replace(/\D/g, '').replace(/^0+/, '') }); }}>
          <label className="min-w-0 flex-1"><span className="mb-2 block text-sm text-muted-foreground">Vault number</span><input name="v" inputMode="numeric" defaultValue={raw} placeholder="42" required /></label>
          <Button primary type="submit">Look</Button>
        </form>
      </Panel>
      {id && <Claim key={`${id}${account}`} id={id} />}
    </div>
  );
}

function Claim({ id }: { id: bigint }) {
  const wallet = useWallet().wallet!;
  const { info, refresh } = useVault(id);
  const now = useNow();
  const task = useTask();
  const [result, setResult] = useState<{ amount: bigint; letter?: string }>();
  if (info === undefined) return <p className="text-muted-foreground">Reading the chain...</p>;
  if (info === null) return <Note bad>There is no vault with that number.</Note>;
  const s = status(info, now);
  const me = wallet.account.address;

  const start = () => task.run('start', async (step) => {
    step('Waiting for your wallet...');
    await confirm(await wallet.writeContract({ ...app, functionName: 'requestRelease', args: [id] }));
    await refresh();
  });

  const claim = () => task.run('claim', async (step) => {
    const read = () => publicClient.readContract({ ...app, functionName: 'claimOf', args: [id, me] });
    let [made, amount, key] = await read();
    if (!made) {
      step('Waiting for your wallet...');
      await confirm(await wallet.writeContract({ ...app, functionName: 'claim', args: [id] }));
      [made, amount, key] = await read();
      await refresh();
    }
    step('Decrypting your result. Only you can see it...');
    const [clearAmount, clearKey] = (await decrypt(wallet, LASTPING!, [amount, key])) as bigint[];
    const letter = clearKey ? await openLetter(await publicClient.readContract({ ...app, functionName: 'letterOf', args: [id] }), clearKey) : undefined;
    setResult({ amount: clearAmount, letter });
  });

  const open = s.phase === 'open' || s.phase === 'released';
  return (
    <>
    <Panel title={`Vault #${String(id).padStart(4, '0')}`} right={s.label}>
      <Heartbeat pulse={s.pulse} inCard className="-mx-5 h-56 sm:-mx-7 sm:h-72" />
      <div className="mt-6 space-y-4">
        {!open ? (
          <>
            <Row label="Clock">{s.clock} {s.until && duration(s.until - now)}</Row>
            {s.phase === 'silent' ? (
              <>
                <Note>The owner has stopped pinging. Starting the release gives them {duration(info.contestWindow)} to cancel. After that, claims open.</Note>
                <Button primary busy={!!task.active} onClick={start}>Start the release</Button>
              </>
            ) : s.phase === 'contest' ? (
              <Note>The release has started. If the owner does not ping before the clock runs out, you can claim here.</Note>
            ) : (
              <Note>The owner is still pinging, or still has time to. Nothing can be claimed yet.</Note>
            )}
          </>
        ) : (
          <>
            <Row label="Your share"><Cipher value={result && usd(result.amount)} /></Row>
            <Row label="Last words">
              {result && result.letter === undefined ? <span className="text-muted-foreground">None for this wallet.</span> : result?.letter === '' ? <span className="text-muted-foreground">They left no letter.</span> : result ? <span className="whitespace-pre-wrap">{result.letter}</span> : <Cipher width={26} />}
            </Row>
            {!result && (
              <>
                <Note>LastPing takes 1% of what was left in the vault, once, before it is shared out. The amount you see is already after the fee.</Note>
                <Note>The chain shows that you tried to claim, but not whether you received anything.</Note>
                <Button primary busy={!!task.active} onClick={claim}>Claim and decrypt</Button>
              </>
            )}
            {result && <Note>{result.letter === undefined ? 'This wallet is not in the will. If you expected to be, try your other wallets.' : 'Your share is in your wallet as confidential USDC.'}</Note>}
          </>
        )}
        {task.step && <Note>{task.step}</Note>}
        {task.error && <Note bad>{task.error}</Note>}
      </div>
    </Panel>
    {info.releasedAt > 0 && <Remainder key={String(!!result)} wallet={wallet} id={id} opensAt={info.releasedAt + info.claimPeriod} isOwner={info.owner.toLowerCase() === me.toLowerCase()} />}
    </>
  );
}
