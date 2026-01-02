"use client";

import { WagmiProvider, createConfig, http } from "wagmi";
import { mainnet, sepolia } from "wagmi/chains";
import { injected, coinbaseWallet, walletConnect, safe } from "wagmi/connectors";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const queryClient = new QueryClient();

const targetChainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID || "11155111");
const wcProjectId = process.env.NEXT_PUBLIC_WC_PROJECT_ID || "";

const chains = [mainnet, sepolia] as const;
const chain = chains.find((c) => c.id === targetChainId) ?? sepolia;

const rpcUrl =
  process.env.NEXT_PUBLIC_RPC_URL ||
  (chain.id === sepolia.id ? "https://rpc.sepolia.org" : "https://cloudflare-eth.com");

export const config = createConfig({
  chains: [chain],
  connectors: [
    injected({ shimDisconnect: true }),
    coinbaseWallet({ appName: "Escrow Factory" }),
    walletConnect({
      projectId: wcProjectId,
      metadata: {
        name: "Escrow Factory",
        description: "Policy-gated escrow creation",
        url: "http://localhost:3000",
        icons: ["https://walletconnect.com/walletconnect-logo.png"],
      },
    }),
    safe(),
  ],
  transports: {
    [chain.id]: http(rpcUrl),
  },
});

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
}

