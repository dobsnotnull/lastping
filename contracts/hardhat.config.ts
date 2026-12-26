import fhevmPlugin from '@fhevm/hardhat-plugin-v3';
import hardhatToolboxViem from '@nomicfoundation/hardhat-toolbox-viem';
import { configVariable, defineConfig } from 'hardhat/config';

export default defineConfig({
  plugins: [hardhatToolboxViem, fhevmPlugin],
  solidity: {
    version: '0.8.27',
    settings: { evmVersion: 'cancun', optimizer: { enabled: true, runs: 200 } },
  },
  networks: {
    bscTestnet: {
      type: 'http',
      chainType: 'l1',
      chainId: 97,
      url: 'https://bsc-testnet-rpc.publicnode.com',
      accounts: [configVariable('BSC_TESTNET_PRIVATE_KEY')],
    },
  },
});
