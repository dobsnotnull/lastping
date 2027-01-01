<img src="web/public/icon.svg" width="72" alt="">

# LastPing

A secret will for your crypto, on BNB Smart Chain with the Zama Protocol.

Live at [lastping-ecru.vercel.app](https://lastping-ecru.vercel.app). It runs on BSC testnet; the contract source is [verified on Sourcify](https://sourcify.dev/server/repo-ui/97/0xE9dCFa3BF6aEc8DC415019f6Bf9bA11c82CC83be).

You lock confidential USDC in a vault, name up to ten heirs, and tap "I'm still here" now and then. If the taps stop, your people can claim. Until then nobody can see who they are, what they get, or how much is there. Each heir also receives your last words, a letter only they can open.

## Life of a vault

1. **Alive.** The owner pings at least once per `interval`. They can deposit, withdraw and rewrite the will at any time.
2. **Missed ping.** After `interval`, a `grace` period runs. Both are chosen by the owner, 30 and 7 days by default, and can be changed at any time before the first claim. A change counts as a ping, so shortening a period can never flatline a vault on the spot.
3. **Flatline.** Anyone may now request a release. This opens a contest window, and a single ping from the owner cancels it.
4. **Claims.** Once the window has passed, anyone may claim, once per address. The first claim is final: the owner can no longer change the vault.
5. **Remainder.** After `claimPeriod`, whatever was not claimed goes to the first heir in the will's order who did claim. If no heir claimed, it goes back to the owner.

The owner can also skip the wait and **disperse now**, which opens claims at once. Heirs still claim for themselves, because their addresses are encrypted and the contract cannot send to them. Until the first claim, a ping or any other change takes it back.

## What is encrypted

| Data | Public | Owner | Heir | LastPing treasury |
|---|---|---|---|---|
| Vault balance, deposits, withdrawals | no | yes | no | no |
| Heirs, shares, and how many there are | no | yes | no | no |
| A claimant's payout, and whether they are an heir at all | no | no | their own | no |
| Last words | no | yes | after claiming | no |
| Owner, ping times and periods, who claimed | yes | yes | yes | yes |

How it holds together:

- **Claims never branch on a secret.** An heir and a stranger run the same steps and emit the same events. The stranger is paid an encrypted zero.
- **Every will fills all ten slots**, so the number of heirs does not show.
- **Shares cannot be checked with `require`, so they are made valid.** Each share is capped at what is left of 100%, and the first heir takes the rest. A vault can never owe more than it holds.
- **Deposits credit what arrived.** Confidential transfers move zero instead of reverting when a balance is too low.
- **Last words** are encrypted in the browser with AES-GCM and padded to a fixed size. Only the 128-bit key is encrypted on-chain, and a claim returns it to heirs and zero to anyone else.

## Fees

1% of each deposit and withdrawal, and 1% of the balance once, when the vault is released. The app shows this where money is added or withdrawn and where it is claimed.

A single fee would reveal the amount it was charged on, so fees go into a pool that nobody can decrypt, the treasury included. The treasury names an amount and receives exactly that, or an encrypted zero if the pool holds less, at most once per `collectPeriod`.

## Known limits

- **Silence is not death.** The contract only knows that pings stopped. Losing the owner's wallet releases the vault too.
- **Claiming is public.** Nobody can see whether a claim paid out, but an observer may guess that people who claim are heirs.
- **Wrapping is public.** Turning USDC into cUSDC shows the amount. Wrapping just before a deposit hints at its size, and unwrapping just after a claim hints at a payout.
- **Fee collection still leaks a little.** Each attempt tells the treasury whether the pool held at least the amount it named: one yes or no per `collectPeriod`. A treasury that knows most of the pool could narrow down a deposit slowly, over many periods.
- **A late heir can lose their share** once `claimPeriod` has passed and the remainder has been collected.
- **If every heir and the owner lose their wallets**, the money stays locked.
- **Heirs must be told** that the vault exists. The chain will not tell them.
- **Not audited.** Test money only.

## Run it

```sh
cd contracts && npm install && npm test

cd ../web && npm install
cp .env.example .env   # set VITE_LASTPING_ADDRESS
npm run dev
```

After changing the contract, run `npm run build` in `contracts` and `npm run abi` in `web`.

## Deploy to BSC testnet

```sh
cd contracts
npx hardhat keystore set BSC_TESTNET_PRIVATE_KEY
npx hardhat ignition deploy ignition/modules/LastPing.ts --network bscTestnet --parameters ignition/parameters.bscTestnet.json
```

`treasury` (who receives the fees) is set in that parameters file; without it, the deployer is used.

| Parameter | Testnet | Suggested for production |
|---|---|---|
| `minPeriod` | 1 minute | 7 days |
| `contestWindow` | 2 minutes | 7 days |
| `claimPeriod` | 1 hour | 1 year |
| `collectPeriod` | 1 day | 30 days |

Contract: [LastPing](https://testnet.bscscan.com/address/0xE9dCFa3BF6aEc8DC415019f6Bf9bA11c82CC83be) on BSC testnet.

Token: [cUSDCMock](https://testnet.bscscan.com/address/0xbD875FBC6048461f703691793049Da082CeF9e78), Zama's confidential test USDC.
