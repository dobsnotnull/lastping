import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { network } from 'hardhat';
import { zeroAddress, type Address, type Hex } from 'viem';

const { viem, fhevm, networkHelpers } = await network.create();

const INTERVAL = 600n;
const GRACE = 300n;
const CONTEST = 120n;
const CLAIM_PERIOD = 3600n;
const COLLECT_PERIOD = 86400n;
const USD = 1_000_000n;
const KEY = 0xdeadbeefcafef00d1234567890abcdefn;
const LETTER: Hex = '0xc0ffee';

const [owner, mum, brother, babe, stranger, treasury] = await viem.getWalletClients();
const addr = (w: typeof owner) => w.account.address;

let token: Awaited<ReturnType<typeof deployToken>>;
let app: Awaited<ReturnType<typeof deployApp>>;
const deployToken = () => viem.deployContract('MockConfidentialToken');
const deployApp = (t: Address) => viem.deployContract('LastPing', [t, addr(treasury), 60n, CONTEST, CLAIM_PERIOD, COLLECT_PERIOD]);

type Heir = [Address, number];
type WillArg = Parameters<typeof app.write.createVault>[0][2];

/** The first heir is the residuary one; their number is ignored by the contract. */
async function will(heirs: Heir[], from = owner, letter = LETTER) {
  const slots = [...heirs, ...Array<Heir>(10 - heirs.length).fill([zeroAddress, 0])];
  const { encryptedValues: handles, inputProof } = await fhevm.client.encryptValues({
    contractAddress: app.address,
    userAddress: addr(from),
    values: [
      ...slots.map(([value]) => ({ type: 'eaddress' as const, value })),
      ...slots.slice(1).map(([, value]) => ({ type: 'euint8' as const, value })),
      { type: 'euint128' as const, value: KEY },
    ],
  });
  return {
    heirs: handles.slice(0, 10) as unknown as WillArg['heirs'],
    shares: handles.slice(10, 19) as unknown as WillArg['shares'],
    letterKey: handles[19] as Hex,
    inputProof,
    letter,
  };
}

async function amount(value: bigint) {
  const e = await fhevm.helpers.encryptUint64({ value, contractAddress: app.address, userAddress: addr(owner) });
  return [e.externalEuint64, e.inputProof] as const;
}

const FAMILY = (): Heir[] => [[addr(mum), 50], [addr(brother), 30], [addr(babe), 20]];
const create = async (heirs = FAMILY()) => app.write.createVault([INTERVAL, GRACE, await will(heirs)]);
const net = (v: bigint) => v - v / 100n;
/** What the heirs share after the deposit fee and the release fee. */
const estate = (deposited: bigint) => net(net(deposited));
const deposit = async (value: bigint) => app.write.deposit([1n, ...(await amount(value))]);
const goSilent = () => networkHelpers.time.increase(INTERVAL + GRACE + 1n);
/** Owner goes silent, someone requests the release, and the contest window passes. */
async function release(id = 1n) {
  await goSilent();
  await app.write.requestRelease([id], { account: stranger.account });
  await networkHelpers.time.increase(CONTEST);
}
const remainder = (w: typeof owner) => app.write.claimRemainder([1n], { account: w.account });
const claim = (w: typeof owner) => app.write.claim([1n], { account: w.account });
const clear = (euint64: Hex) => fhevm.cleartextDb.readUint64({ euint64 });
const wallet = async (w: typeof owner) => clear(await token.read.confidentialBalanceOf([addr(w)]));
const vaultBalance = async () => clear(await app.read.balanceOf([1n]));

beforeEach(async () => {
  token = await deployToken();
  app = await deployApp(token.address);
  await token.write.mint([addr(owner), 1000n * USD]);
  await token.write.setOperator([app.address, 2 ** 47]);
});

describe('claims', () => {
  it('pays each heir their share, in any order, and empties the vault', async () => {
    await create();
    await deposit(1000n * USD);
    await release();
    for (const w of [babe, mum, brother]) await claim(w);
    const left = estate(1000n * USD);
    assert.equal(await wallet(mum), (left * 50n) / 100n);
    assert.equal(await wallet(brother), (left * 30n) / 100n);
    assert.equal(await wallet(babe), (left * 20n) / 100n);
    // Only the two fees remain in the contract.
    assert.equal(await wallet({ account: { address: app.address } } as typeof owner), 1000n * USD - left);
  });

  it('lets an heir decrypt their own amount and the letter key', async () => {
    await create();
    await deposit(100n * USD);
    await release();
    await claim(mum);
    const [, euint64, euint128] = await app.read.claimOf([1n, addr(mum)]);
    const who = { contractAddress: app.address, userAddress: addr(mum) };
    assert.equal(await fhevm.helpers.decryptUint64({ euint64, ...who }), estate(100n * USD) / 2n);
    assert.equal(await fhevm.helpers.decryptUint128({ euint128, ...who }), KEY);
  });

  it('gives a stranger an encrypted zero and no key', async () => {
    await create();
    await deposit(100n * USD);
    await release();
    await claim(stranger);
    const [made, euint64, euint128] = await app.read.claimOf([1n, addr(stranger)]);
    const who = { contractAddress: app.address, userAddress: addr(stranger) };
    assert.equal(made, true);
    assert.equal(await fhevm.helpers.decryptUint64({ euint64, ...who }), 0n);
    assert.equal(await fhevm.helpers.decryptUint128({ euint128, ...who }), 0n);
    await claim(mum);
    assert.equal(await wallet(mum), estate(100n * USD) / 2n);
  });

  it('makes an heir and a stranger look the same from outside', async () => {
    await create();
    await deposit(100n * USD);
    await release();
    await claim(babe); // releases the vault, so the next two start from the same state
    const client = await viem.getPublicClient();
    const shape = async (w: typeof owner) => {
      const r = await client.waitForTransactionReceipt({ hash: await claim(w) });
      return r.logs.map((l) => [l.address, l.topics[0]].join());
    };
    assert.deepEqual(await shape(mum), await shape(stranger));
  });

  it('refuses early and repeat claims', async () => {
    await create();
    const request = () => app.write.requestRelease([1n], { account: mum.account });
    await networkHelpers.time.increase(INTERVAL + 1n);
    await viem.assertions.revertWithCustomError(request(), app, 'StillAlive');
    await viem.assertions.revertWithCustomError(claim(mum), app, 'ReleaseNotRequested');
    await goSilent();
    await request();
    await viem.assertions.revertWithCustomError(request(), app, 'AlreadyRequested');
    await viem.assertions.revertWithCustomError(claim(mum), app, 'ClaimsNotOpen');
    await networkHelpers.time.increase(CONTEST);
    await claim(mum);
    await viem.assertions.revertWithCustomError(claim(mum), app, 'AlreadyClaimed');
  });

  it('adds up several slots held by one person', async () => {
    await create([[addr(mum), 0], [addr(brother), 30], [addr(mum), 25]]);
    await deposit(100n * USD);
    await release();
    await claim(mum);
    assert.equal(await wallet(mum), (estate(100n * USD) * 70n) / 100n);
  });
});

describe('shares', () => {
  it('caps shares at 100% so the vault cannot owe more than it holds', async () => {
    await create([[addr(mum), 0], [addr(brother), 80], [addr(babe), 200]]);
    await deposit(100n * USD);
    await release();
    for (const w of [mum, brother, babe]) await claim(w);
    assert.equal(await wallet(brother), (estate(100n * USD) * 80n) / 100n);
    assert.equal(await wallet(babe), (estate(100n * USD) * 20n) / 100n);
    assert.equal(await wallet(mum), 0n);
  });
});

describe('owner', () => {
  it('pings to push the deadline back', async () => {
    await create();
    await networkHelpers.time.increase(INTERVAL + GRACE - 10n);
    await app.write.ping([1n]);
    await networkHelpers.time.increase(INTERVAL);
    await viem.assertions.revertWithCustomError(app.write.requestRelease([1n]), app, 'StillAlive');
  });

  it('cancels a release during the contest window with one ping', async () => {
    await create();
    await deposit(100n * USD);
    await goSilent();
    await app.write.requestRelease([1n], { account: stranger.account });
    await viem.assertions.emit(app.write.ping([1n]), app, 'ReleaseCancelled');
    await networkHelpers.time.increase(CONTEST);
    await viem.assertions.revertWithCustomError(claim(mum), app, 'ReleaseNotRequested');
    // A later silence needs a fresh request and a fresh window.
    await release();
    await claim(mum);
    assert.equal(await wallet(mum), estate(100n * USD) / 2n);
  });

  it('loses control only at the first claim', async () => {
    await create();
    await release();
    await claim(stranger);
    await viem.assertions.revertWithCustomError(app.write.ping([1n]), app, 'AlreadyReleased');
    await viem.assertions.revertWithCustomError(app.write.withdraw([1n, ...(await amount(1n))]), app, 'AlreadyReleased');
    await viem.assertions.revertWithCustomError(app.write.requestRelease([1n]), app, 'AlreadyReleased');
  });

  it('can change the periods, and the clock restarts from now', async () => {
    await create();
    await networkHelpers.time.increase(INTERVAL + GRACE - 10n);
    // Far shorter than the time already spent silent, yet it must not flatline the vault.
    await app.write.setPeriods([1n, 60n, 60n]);
    await viem.assertions.revertWithCustomError(app.write.requestRelease([1n]), app, 'StillAlive');
    await networkHelpers.time.increase(121n);
    await app.write.requestRelease([1n]);
    await viem.assertions.emit(app.write.setPeriods([1n, 86400n * 45n, 3600n]), app, 'ReleaseCancelled');
    const [, interval, grace, , claimsOpenAt] = await app.read.vaultInfo([1n]);
    assert.deepEqual([interval, grace, claimsOpenAt], [86400n * 45n, 3600n, 0n]);
  });

  it('keeps the periods safe from strangers, bad values and late changes', async () => {
    await create();
    const set = (i: bigint, g: bigint, w = owner) => app.write.setPeriods([1n, i, g], { account: w.account });
    const max = 86400n * 3650n;
    await viem.assertions.revertWithCustomError(set(60n, 60n, mum), app, 'NotOwner');
    for (const [i, g] of [[59n, 60n], [60n, 59n], [0n, 60n], [max + 1n, 60n], [60n, max + 1n], [2n ** 64n - 1n, 60n]]) {
      await viem.assertions.revertWithCustomError(set(i, g), app, 'PeriodOutOfRange');
    }
    await set(max, max);
    await set(INTERVAL, GRACE);
    await release();
    await claim(stranger);
    await viem.assertions.revertWithCustomError(set(max, max), app, 'AlreadyReleased');
  });

  it('credits only what arrived when a deposit is unaffordable', async () => {
    await create();
    await deposit(5000n * USD);
    assert.equal(await vaultBalance(), 0n);
    assert.equal(await wallet(owner), 1000n * USD);
  });

  it('withdraws part, then everything when asking for too much', async () => {
    await create();
    await deposit(100n * USD);
    await app.write.withdraw([1n, ...(await amount(40n * USD))]);
    assert.equal(await vaultBalance(), 59n * USD);
    await app.write.withdraw([1n, ...(await amount(2n ** 64n - 1n))]);
    assert.equal(await vaultBalance(), 0n);
    assert.equal(await wallet(owner), 900n * USD + net(40n * USD) + net(59n * USD));
  });

  it('can rewrite the will', async () => {
    await create();
    await deposit(100n * USD);
    await app.write.updateWill([1n, await will([[addr(babe), 0]])]);
    await release();
    await claim(mum);
    await claim(babe);
    assert.equal(await wallet(mum), 0n);
    assert.equal(await wallet(babe), estate(100n * USD));
  });

  it('is the only one who can manage or read the vault', async () => {
    await create();
    await deposit(100n * USD);
    await viem.assertions.revertWithCustomError(app.write.ping([1n], { account: mum.account }), app, 'NotOwner');
    const euint64 = await app.read.balanceOf([1n]);
    const [heirs] = await app.read.willOf([1n]);
    const as = (w: typeof owner) => ({ contractAddress: app.address, userAddress: addr(w) });
    assert.equal(await fhevm.helpers.decryptUint64({ euint64, ...as(owner) }), 99n * USD);
    await assert.rejects(fhevm.helpers.decryptUint64({ euint64, ...as(mum) }));
    await assert.rejects(fhevm.helpers.decryptAddress({ eaddress: heirs[0], ...as(mum) }));
  });

  it('keeps vaults apart in the shared token pool', async () => {
    await create();
    await deposit(100n * USD);
    await create([[addr(stranger), 0]]);
    assert.deepEqual(await app.read.vaultsOf([addr(owner)]), [1n, 2n]);
    await release();
    await app.write.requestRelease([2n]);
    await networkHelpers.time.increase(CONTEST);
    await app.write.claim([2n], { account: stranger.account });
    assert.equal(await wallet(stranger), 0n);
    await claim(mum);
    assert.equal(await wallet(mum), estate(100n * USD) / 2n);
  });

  it('rejects bad periods and oversized letters', async () => {
    const w = await will(FAMILY());
    await viem.assertions.revertWithCustomError(app.write.createVault([59n, GRACE, w]), app, 'PeriodOutOfRange');
    const long = { ...w, letter: `0x${'00'.repeat(4097)}` as Hex };
    await viem.assertions.revertWithCustomError(app.write.createVault([INTERVAL, GRACE, long]), app, 'LetterTooLong');
  });
});

describe('disperse now', () => {
  it('lets heirs claim at once while the owner is alive', async () => {
    await create();
    await deposit(100n * USD);
    await app.write.disperse([1n]);
    for (const w of [mum, brother, babe]) await claim(w);
    const left = estate(100n * USD);
    assert.equal(await wallet(mum), (left * 50n) / 100n);
    assert.equal(await wallet(brother), (left * 30n) / 100n);
    assert.equal(await wallet(babe), (left * 20n) / 100n);
  });

  it('can be taken back until the first claim, not after', async () => {
    await create();
    await deposit(100n * USD);
    await app.write.disperse([1n]);
    await viem.assertions.emit(app.write.ping([1n]), app, 'ReleaseCancelled');
    await viem.assertions.revertWithCustomError(claim(mum), app, 'ReleaseNotRequested');
    await app.write.disperse([1n]);
    await claim(stranger);
    await viem.assertions.revertWithCustomError(app.write.ping([1n]), app, 'AlreadyReleased');
    await viem.assertions.revertWithCustomError(app.write.disperse([1n]), app, 'AlreadyReleased');
  });

  it('is for the owner only', async () => {
    await create();
    await viem.assertions.revertWithCustomError(app.write.disperse([1n], { account: mum.account }), app, 'NotOwner');
    await viem.assertions.revertWithCustomError(app.write.disperse([9n]), app, 'NoSuchVault');
  });
});

describe('fees', () => {
  it('pays the treasury what it asks for or nothing, once per period', async () => {
    await create();
    await deposit(300n * USD);
    const collect = (v: bigint) => app.write.collectFees([v], { account: treasury.account });
    await viem.assertions.revertWithCustomError(app.write.collectFees([1n]), app, 'NotTreasury');
    await viem.assertions.revertWithCustomError(collect(1n), app, 'CollectedTooRecently');
    await networkHelpers.time.increase(COLLECT_PERIOD);
    await collect(3n * USD + 1n);
    assert.equal(await wallet(treasury), 0n);
    await viem.assertions.revertWithCustomError(collect(1n), app, 'CollectedTooRecently');
    await networkHelpers.time.increase(COLLECT_PERIOD);
    await collect(3n * USD);
    assert.equal(await wallet(treasury), 3n * USD);
  });

  it('charges the release fee once, not on every claim', async () => {
    await create();
    await deposit(300n * USD);
    await release();
    for (const w of [mum, brother, babe]) await claim(w);
    await networkHelpers.time.increase(COLLECT_PERIOD);
    const fees = 300n * USD - estate(300n * USD);
    await app.write.collectFees([fees], { account: treasury.account });
    assert.equal(await wallet(treasury), fees);
  });

  it('pays all ten heirs', async () => {
    const people = (await viem.getWalletClients()).slice(6, 16);
    await create(people.map((w) => [addr(w), 10]));
    await deposit(100n * USD);
    await release();
    for (const w of people) await claim(w);
    for (const w of people) assert.equal(await wallet(w), estate(100n * USD) / 10n);
  });
});

describe('unclaimed money', () => {
  const settle = async (claimants: (typeof owner)[]) => {
    await create();
    await deposit(100n * USD);
    await release();
    for (const w of claimants) await claim(w);
  };
  const wait = () => networkHelpers.time.increase(CLAIM_PERIOD);

  it('goes to the first heir in the will who did claim', async () => {
    await settle([babe, brother]); // mum, first in the will, never shows up
    await viem.assertions.revertWithCustomError(remainder(brother), app, 'RemainderNotOpen');
    await wait();
    await remainder(babe);
    assert.equal(await wallet(babe), (estate(100n * USD) * 20n) / 100n);
    await remainder(brother);
    assert.equal(await wallet(brother), (estate(100n * USD) * 80n) / 100n);
    await viem.assertions.revertWithCustomError(remainder(brother), app, 'AlreadyClaimed');
    await viem.assertions.revertWithCustomError(remainder(mum), app, 'NotEligible');
    // Too late: her share has been handed on, and the vault pays nobody twice.
    await claim(mum);
    assert.equal(await wallet(mum), 0n);
  });

  it('still pays a late heir if the remainder has not been taken', async () => {
    await settle([brother]);
    await wait();
    await claim(mum);
    assert.equal(await wallet(mum), estate(100n * USD) / 2n);
  });

  it('returns to the owner only when no heir ever claimed', async () => {
    await settle([stranger]);
    await wait();
    await remainder(stranger);
    assert.equal(await wallet(stranger), 0n);
    await remainder(owner);
    assert.equal(await wallet(owner), 900n * USD + estate(100n * USD));
  });

  it('gives the owner nothing when an heir did claim', async () => {
    await settle([babe]);
    await wait();
    await remainder(owner);
    assert.equal(await wallet(owner), 900n * USD);
    const [, euint64] = await app.read.remainderOf([1n, addr(owner)]);
    const who = { contractAddress: app.address, userAddress: addr(owner) };
    assert.equal(await fhevm.helpers.decryptUint64({ euint64, ...who }), 0n);
  });
});

describe('cost', () => {
  it('stays well inside the BSC testnet FHE limits', async () => {
    const client = await viem.getPublicClient();
    const txs = { create: await create(), deposit: await deposit(100n * USD), claim: '0x' as Hex, remainder: '0x' as Hex };
    await release();
    txs.claim = await claim(mum);
    await networkHelpers.time.increase(CLAIM_PERIOD);
    txs.remainder = await remainder(mum);
    for (const [name, hash] of Object.entries(txs)) {
      const { gasUsed } = await client.getTransactionReceipt({ hash });
      const { globalHCU, maxHCUDepth } = await fhevm.computeTransactionHCU(hash);
      console.log(`    ${name}: gas ${gasUsed}, HCU ${globalHCU} / 20M, depth ${maxHCUDepth} / 5M`);
      assert.ok(globalHCU < 16_000_000 && maxHCUDepth < 4_000_000);
    }
  });
});
