import { parseAbi, type Address } from 'viem';

export const LASTPING = (import.meta.env.VITE_LASTPING_ADDRESS || undefined) as Address | undefined;

// Zama's official test tokens on BNB Smart Chain testnet.
export const USDC: Address = '0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC';
export const CUSDC: Address = '0xbD875FBC6048461f703691793049Da082CeF9e78';
export const EXPLORER = 'https://testnet.bscscan.com';

export const HEIR_SLOTS = 10;

export const usdcAbi = parseAbi([
  'function mint(address to, uint256 amount)',
  'function approve(address spender, uint256 amount) returns (bool)',
]);
export const cusdcAbi = parseAbi([
  'function wrap(address to, uint256 amount)',
  'function setOperator(address operator, uint48 until)',
  'function isOperator(address holder, address spender) view returns (bool)',
  'function confidentialBalanceOf(address account) view returns (bytes32)',
]);
