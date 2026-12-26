import { useState } from 'react';
import { explain } from './format';

/** Runs one action at a time and reports which step it is on. */
export function useTask() {
  const [step, setStep] = useState<string>();
  const [active, setActive] = useState<string>();
  const [error, setError] = useState<string>();
  async function run(name: string, job: (step: (s: string) => void) => Promise<void>) {
    if (active) return;
    setActive(name);
    setError(undefined);
    try {
      await job(setStep);
    } catch (e) {
      console.error(e);
      setError(explain(e));
    } finally {
      setActive(undefined);
      setStep(undefined);
    }
  }
  return { run, step, active, error };
}
