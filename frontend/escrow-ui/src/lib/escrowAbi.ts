export const escrowAbi = [
  // ─────────────────────────────────────────────────────────────
  // Events (timeline)
  // ─────────────────────────────────────────────────────────────
  {
    type: "event",
    name: "Disputed",
    inputs: [],
    anonymous: false,
  },
  {
    type: "event",
    name: "Released",
    inputs: [],
    anonymous: false,
  },
  {
    type: "event",
    name: "Refunded",
    inputs: [],
    anonymous: false,
  },

  // ─────────────────────────────────────────────────────────────
  // Views (inspector)
  // ─────────────────────────────────────────────────────────────
  {
    type: "function",
    name: "payer",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "payee",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "arbiter",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "address" }],
  },
  {
    type: "function",
    name: "amount",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "releaseTime",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "finalRefundTime",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "uint256" }],
  },
  {
    type: "function",
    name: "disputed",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "released",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "bool" }],
  },
  {
    type: "function",
    name: "refunded",
    stateMutability: "view",
    inputs: [],
    outputs: [{ type: "bool" }],
  },

  // ─────────────────────────────────────────────────────────────
  // Actions
  // ─────────────────────────────────────────────────────────────
  {
    type: "function",
    name: "release",
    stateMutability: "nonpayable",
    inputs: [],
    outputs: [],
  },
  {
    type: "function",
    name: "refund",
    stateMutability: "nonpayable",
    inputs: [],
    outputs: [],
  },
] as const;

