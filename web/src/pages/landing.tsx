import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Heartbeat, type Pulse } from '../components/heartbeat';
import { Button, Cipher, Panel, Row } from '../components/ui';
import { WORDMARK } from '../lib/wordmark';

const STEPS = [
  ['Lock', 'Put money in a vault and choose who gets what. The names and the shares are encrypted before they leave your browser.'],
  ['Ping', 'Tap one button now and then to say you are still here. You choose how often.'],
  ['Flatline', 'If the pings stop, a grace period runs. Even then, one ping cancels the release before anyone can claim.'],
  ['Pass on', 'Your people claim. Each one sees only their own share, and the letter you left them.'],
];

const cta = 'inline-block px-1 py-2 uppercase transition-colors';

export function Landing() {
  return (
    <div className="space-y-24">
      <section className="pt-10">
        <h1 className="sr-only">LastPing</h1>
        <pre aria-hidden className="art rise overflow-hidden text-[min(2.35vw,15px)] text-gold">{WORDMARK}</pre>
        <p className="rise mt-8 max-w-2xl text-xl leading-snug [animation-delay:120ms] sm:text-2xl">
          <span className="cursor">A secret will for your crypto. </span>
        </p>
        <p className="rise mt-4 max-w-xl text-dim [animation-delay:240ms]">
          If your pings stop, your people get what you left them. Until then nobody can see who they are, what they get, or how much is there.
        </p>
        <div className="rise mt-8 flex flex-wrap gap-4 [animation-delay:360ms]">
          <Link to="/vault" className={`${cta} bg-fill text-[#0b0e11] hover:bg-fg hover:text-bg`}>[ Write your will ]</Link>
          <Link to="/claim" className={`${cta} text-gold hover:bg-fill hover:text-[#0b0e11]`}>[ I was told to claim ]</Link>
        </div>
      </section>

      <Simulation />

      <section>
        <h2 className="mb-6 text-lg text-gold uppercase">How it works</h2>
        <ol className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
          {STEPS.map(([name, text], i) => (
            <li key={name} className="flex gap-4">
              <span aria-hidden className="text-gold">{i + 1}.</span>
              <div><h3 className="font-bold uppercase">{name}</h3><p className="mt-1 text-dim">{text}</p></div>
            </li>
          ))}
        </ol>
      </section>

      <Panel title="Who can see what">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[34rem] text-left">
            <thead className="text-dim uppercase"><tr><th className="py-1 font-normal">Data</th><th className="font-normal">Public</th><th className="font-normal">Owner</th><th className="font-normal">Heir</th></tr></thead>
            <tbody>
              {[
                ['Amount in the vault', 'sealed', 'visible', 'own share'],
                ['Who the heirs are', 'sealed', 'visible', 'only themselves'],
                ['Your last words', 'sealed', 'visible', 'after claiming'],
                ['When you last pinged', 'visible', 'visible', 'visible'],
                ['Who tried to claim', 'visible', 'visible', 'visible'],
              ].map(([what, ...who]) => (
                <tr key={what} className="border-t border-dashed border-line">
                  <th className="py-2 font-normal">{what}</th>
                  {who.map((w, i) => <td key={i} className={w === 'sealed' ? 'text-gold' : ''}>{w === 'sealed' ? '[#### sealed]' : w}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-dim">Anyone may try to claim. A stranger receives an encrypted zero, and from outside it looks the same as an heir being paid.</p>
      </Panel>
    </div>
  );
}

/** A scripted preview. Nothing here touches the chain, and it says so. */
function Simulation() {
  const [stage, setStage] = useState(0);
  useEffect(() => {
    if (stage === 0 || stage === 3) return;
    const t = setTimeout(() => setStage(stage + 1), stage === 1 ? 3200 : 2200);
    return () => clearTimeout(t);
  }, [stage]);
  const pulse: Pulse = (['alive', 'weak', 'dead', 'dead'] as const)[stage];
  const open = stage === 3;
  return (
    <Panel title="Vault #0042" right="SIMULATION">
      <Heartbeat pulse={pulse} className="text-[13px]" />
      <div className="mt-6 grid gap-x-10 sm:grid-cols-2">
        <Row label="Status"><span className={pulse === 'dead' ? 'text-dead' : 'text-gold'}>{['ALIVE', 'MISSED PING', 'FLATLINE', 'CLAIMED'][stage]}</span></Row>
        <Row label="Vault"><Cipher /></Row>
        <Row label="Mum"><Cipher value={open ? '$2,450.00' : undefined} width={9} /></Row>
        <Row label="Letter"><Cipher value={open ? 'Buy the house. I love you.' : undefined} width={26} /></Row>
      </div>
      <div className="mt-6">
        <Button primary disabled={stage === 1 || stage === 2} onClick={() => setStage(open ? 0 : 1)}>{open ? 'Bring me back' : 'Stop pinging'}</Button>
      </div>
    </Panel>
  );
}
