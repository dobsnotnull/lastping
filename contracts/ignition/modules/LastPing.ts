import { buildModule } from '@nomicfoundation/hardhat-ignition/modules';

/** cUSDCMock, Zama's confidential test USDC on BSC testnet. */
const CUSDC_MOCK = '0xbD875FBC6048461f703691793049Da082CeF9e78';

export default buildModule('LastPing', (m) => {
  const token = m.getParameter('token', CUSDC_MOCK);
  const treasury = m.getParameter('treasury', m.getAccount(0));
  // Short enough to demonstrate a whole life and death on testnet. README.md has production values.
  const minPeriod = m.getParameter('minPeriod', 60n);
  const contestWindow = m.getParameter('contestWindow', 120n);
  const claimPeriod = m.getParameter('claimPeriod', 3600n);
  const collectPeriod = m.getParameter('collectPeriod', 86400n);
  return {
    lastPing: m.contract('LastPing', [token, treasury, minPeriod, contestWindow, claimPeriod, collectPeriod]),
  };
});
