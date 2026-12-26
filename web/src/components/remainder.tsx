import { useEffect, useState } from 'react';
import { confirm, decrypt, publicClient, type Wallet } from '../lib/chain';
import { LASTPING } from '../lib/config';
import { duration, usd } from '../lib/format';
import { lastPingAbi } from '../lib/lastping-abi';
import { useTask } from '../lib/use-task';
import { useNow } from '../lib/vault';
import { Button, Cipher, Note, Panel, Row } from './kit';

const app = { address: LASTPING!, abi: lastPingAbi } as const;

/** Money nobody claimed. Only shown to wallets the contract would accept: past claimants and the owner. */
export function Remainder({ wallet, id, opensAt, isOwner }: { wallet: Wallet; id: bigint; opensAt: number; isOwner?: boolean }) {
  const me = wallet.account.address;
  const now = useNow();
  const task = useTask();
  const [claimed, setClaimed] = useState(false);
  const [amount, setAmount] = useState<bigint>();
  useEffect(() => {
    publicClient.readContract({ ...app, functionName: 'claimOf', args: [id, me] }).then(([made]) => setClaimed(made), console.error);
  }, [id, me]);
  if (!isOwner && !claimed) return null;

  const collect = () => task.run('collect', async (step) => {
    const read = () => publicClient.readContract({ ...app, functionName: 'remainderOf', args: [id, me] });
    let [made, handle] = await read();
    if (!made) {
      step('Waiting for your wallet...');
      await confirm(await wallet.writeContract({ ...app, functionName: 'claimRemainder', args: [id] }));
      [made, handle] = await read();
    }
    step('Decrypting your result. Only you can see it...');
    setAmount((await decrypt(wallet, LASTPING!, [handle]))[0] as bigint);
  });

  return (
    <Panel title="Unclaimed money">
      <div className="space-y-4">
        <Note>Whatever nobody claims goes to the first heir on the owner's list who did claim. If no heir ever claimed, it goes back to the owner.</Note>
        {now < opensAt ? (
          <Row label="Opens in">{duration(opensAt - now)}</Row>
        ) : (
          <>
            <Row label="Yours"><Cipher value={amount === undefined ? undefined : usd(amount)} /></Row>
            {amount === undefined && <Button primary busy={!!task.active} onClick={collect}>Check and collect</Button>}
          </>
        )}
        {task.step && <Note>{task.step}</Note>}
        {task.error && <Note bad>{task.error}</Note>}
      </div>
    </Panel>
  );
}
