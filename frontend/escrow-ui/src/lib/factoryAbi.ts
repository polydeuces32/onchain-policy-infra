export const factoryAbi = [
  {
    type: "function",
    name: "createEscrowWithProfile",
    stateMutability: "payable",
    inputs: [
      { name: "profile", type: "uint8" },
      { name: "payee", type: "address" },
      { name: "arbiter", type: "address" },
      { name: "amount", type: "uint256" },
      { name: "releaseDeadline", type: "uint256" },
      { name: "finalRefundDeadline", type: "uint256" },
    ],
    outputs: [{ name: "escrow", type: "address" }],
  },
  {
    type: "event",
    name: "EscrowCreated",
    inputs: [
      { indexed: true, name: "escrow", type: "address" },
      { indexed: true, name: "payer", type: "address" },
      { indexed: true, name: "payee", type: "address" },
      { indexed: false, name: "arbiter", type: "address" },
      { indexed: false, name: "gate", type: "address" },
      { indexed: false, name: "amount", type: "uint256" },
      { indexed: false, name: "releaseTime", type: "uint256" },
      { indexed: false, name: "finalRefundTime", type: "uint256" },
      { indexed: false, name: "profile", type: "uint8" },
    ],
    anonymous: false,
  },
] as const;

export const PROFILES = {
  STANDARD: 0,
  HIGH_RISK: 1,
  ENTERPRISE: 2,
} as const;

export function chainName(chainId: number) {
  if (chainId === 1) return "Ethereum Mainnet";
  if (chainId === 11155111) return "Sepolia";
  return `Chain ${chainId}`;
}

export function explorerBase(chainId: number) {
  if (chainId === 1) return "https://etherscan.io";
  if (chainId === 11155111) return "https://sepolia.etherscan.io";
  return "";
}

