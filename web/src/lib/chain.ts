import { createPublicClient, createWalletClient, custom, http, zeroHash, type Address, type EIP1193Provider, type Hex } from 'viem';
import { bscTestnet } from 'viem/chains';

declare global {
  interface Window { ethereum?: EIP1193Provider }
}

export const publicClient = createPublicClient({
  chain: bscTestnet,
  transport: http('https://bsc-testnet-rpc.publicnode.com'),
});

const makeWallet = (account: Address) =>
  createWalletClient({ account, chain: bscTestnet, transport: custom(window.ethereum!) });
export type Wallet = ReturnType<typeof makeWallet>;

export async function connectWallet(): Promise<Wallet> {
  if (!window.ethereum) throw new Error('No wallet found. Install MetaMask or open this page in your wallet app.');
  const [account] = await window.ethereum.request({ method: 'eth_requestAccounts' });
  const wallet = makeWallet(account);
  if ((await wallet.getChainId()) !== bscTestnet.id) {
    try {
      await wallet.switchChain({ id: bscTestnet.id });
    } catch (e) {
      if (/reject|denied/i.test(String(e))) throw e;
      await wallet.addChain({ chain: bscTestnet });
      await wallet.switchChain({ id: bscTestnet.id });
    }
  }
  return wallet;
}

export async function confirm(hash: Hex) {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== 'success') throw new Error('The transaction failed on-chain.');
  return receipt;
}

// The Zama SDK is large, so it is loaded the first time something is encrypted or decrypted.
let cached: { account: Address; sdk: ReturnType<typeof makeSdk> } | undefined;
async function makeSdk(wallet: Wallet) {
  const [{ ZamaSDK, indexedDBStorage }, { createConfig }, { web }, chains] = await Promise.all([
    import('@zama-fhe/sdk'),
    import('@zama-fhe/sdk/viem'),
    import('@zama-fhe/sdk/web'),
    import('@zama-fhe/sdk/chains'),
  ]);
  return new ZamaSDK(
    createConfig({
      chains: [chains.bscTestnet],
      publicClient,
      walletClient: wallet,
      storage: indexedDBStorage,
      relayers: { [chains.bscTestnet.id]: web() },
    }),
  );
}
function getSdk(wallet: Wallet) {
  const account = wallet.account.address;
  if (cached?.account !== account) {
    const sdk = makeSdk(wallet);
    cached = { account, sdk };
    sdk.catch(() => (cached = undefined));
  }
  return cached!.sdk;
}

export type Plain =
  | { type: 'eaddress'; value: Address }
  | { type: 'euint8' | 'euint64' | 'euint128'; value: bigint };

export async function encrypt(wallet: Wallet, contractAddress: Address, values: Plain[]) {
  const sdk = await getSdk(wallet);
  return sdk.encrypt({ values, contractAddress, userAddress: wallet.account.address });
}

/** Decrypts handles this wallet is allowed to read. The first call asks for a signature, not a transaction. */
export async function decrypt(wallet: Wallet, contractAddress: Address, handles: Hex[]) {
  const real = handles.filter((h) => h !== zeroHash);
  const sdk = await getSdk(wallet);
  const out = real.length
    ? ((await sdk.decryption.decryptValues(real.map((encryptedValue) => ({ encryptedValue, contractAddress })))) as Record<Hex, bigint | string | boolean>)
    : {};
  // A handle that was never set means zero.
  return handles.map((h) => (h === zeroHash ? 0n : out[h]));
}
