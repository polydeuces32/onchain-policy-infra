"use client";

import { useEffect, useMemo, useState } from "react";
import { formatEther } from "viem";
import { useAccount, useChainId, usePublicClient, useWriteContract, useSwitchChain } from "wagmi";
import { factoryAbi, chainName, explorerBase } from "@/lib/factoryAbi";
import { escrowAbi } from "@/lib/escrowAbi";

type EscrowRow = {
  escrow: `0x${string}`;
  payer: `0x${string}`;
  payee: `0x${string}`;
  amount: bigint;
  profile: number;
  releaseTime: bigint;
  finalRefundTime: bigint;
  // state (best-effort)
  disputed?: boolean;
  released?: boolean;
  refunded?: boolean;
};

async function safeRead<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch {
    return undefined;
  }
}

export default function MyEscrowsPage() {
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const { writeContractAsync, isPending } = useWriteContract();
  const { switchChainAsync, isPending: switching } = useSwitchChain();

  const factoryAddress = process.env.NEXT_PUBLIC_FACTORY_ADDRESS as
    | `0x${string}`
    | undefined;
  const requiredChainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID || "11155111");
  const wrongNetwork = isConnected && chainId !== requiredChainId;

  const [rows, setRows] = useState<EscrowRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const explorer = explorerBase(chainId);

  async function switchToRequiredNetwork() {
    setError("");
    try {
      await switchChainAsync({ chainId: requiredChainId });
    } catch (e: any) {
      setError(e?.shortMessage || e?.message || "Network switch failed");
    }
  }

  async function refresh() {
    if (!isConnected || !address || !factoryAddress) return;

    setLoading(true);
    setError("");

    try {
      const logs = await publicClient!.getLogs({
        address: factoryAddress,
        abi: factoryAbi,
        eventName: "EscrowCreated",
        fromBlock: 0n,
        toBlock: "latest",
      });

      const mine: EscrowRow[] = [];

      for (const log of logs) {
        // @ts-ignore
        const { payer, payee, escrow, amount, profile, releaseTime, finalRefundTime } = log.args;

        if (payer?.toLowerCase?.() === address.toLowerCase()) {
          mine.push({
            escrow,
            payer,
            payee,
            amount,
            profile: Number(profile),
            releaseTime,
            finalRefundTime,
          });
        }
      }

      // newest first
      mine.reverse();

      // best-effort state fetch (read-only)
      const enriched: EscrowRow[] = [];
      for (const r of mine) {
        const disputed = await safeRead(async () =>
          (await publicClient!.readContract({
            address: r.escrow,
            abi: escrowAbi,
            functionName: "disputed",
          })) as boolean
        );

        const released = await safeRead(async () =>
          (await publicClient!.readContract({
            address: r.escrow,
            abi: escrowAbi,
            functionName: "released",
          })) as boolean
        );

        const refunded = await safeRead(async () =>
          (await publicClient!.readContract({
            address: r.escrow,
            abi: escrowAbi,
            functionName: "refunded",
          })) as boolean
        );

        enriched.push({ ...r, disputed, released, refunded });
      }

      setRows(enriched);
    } catch (e: any) {
      setError(e?.message || "Failed to load escrows");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, isConnected, factoryAddress, publicClient]);

  const statusLabel = useMemo(() => {
    return (r: EscrowRow) => {
      if (r.released) return "RELEASED";
      if (r.refunded) return "REFUNDED";
      if (r.disputed) return "DISPUTED";
      return "ACTIVE";
    };
  }, []);

  async function act(escrow: `0x${string}`, action: "release" | "refund") {
    setError("");
    if (wrongNetwork) return setError(`Wrong network. Switch to ${chainName(requiredChainId)}.`);

    try {
      const hash = await writeContractAsync({
        address: escrow,
        abi: escrowAbi,
        functionName: action,
      });
      await publicClient!.waitForTransactionReceipt({ hash });
      await refresh();
    } catch (e: any) {
      setError(e?.shortMessage || e?.message || "Action failed");
    }
  }

  return (
    <main className="max-w-5xl mx-auto p-8 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">My Escrows</h1>
        <div className="text-sm">
          <a className="underline" href="/">Create new</a>
        </div>
      </div>

      {wrongNetwork && (
        <div className="rounded-lg border p-3 text-sm space-y-2">
          <div>
            You’re on <b>{chainName(chainId)}</b>. This page requires{" "}
            <b>{chainName(requiredChainId)}</b>.
          </div>
          <button
            onClick={switchToRequiredNetwork}
            disabled={switching}
            className="border px-4 py-2 rounded-lg"
          >
            {switching ? "Switching…" : `Switch to ${chainName(requiredChainId)}`}
          </button>
        </div>
      )}

      {!isConnected && (
        <p className="text-sm opacity-70">Connect your wallet to view your escrows.</p>
      )}

      {loading && <p className="text-sm">Loading escrows…</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}

      {!loading && rows.length === 0 && isConnected && (
        <p className="text-sm opacity-70">No escrows found.</p>
      )}

      {rows.length > 0 && (
        <div className="overflow-x-auto border rounded-xl">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b">
                <th className="text-left p-2">Escrow</th>
                <th className="text-left p-2">Status</th>
                <th className="text-right p-2">Amount</th>
                <th className="text-right p-2">Profile</th>
                <th className="text-right p-2">Release</th>
                <th className="text-right p-2">Refund</th>
                <th className="text-right p-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const status = statusLabel(r);
                const addrUrl = explorer ? `${explorer}/address/${r.escrow}` : "";
                return (
                  <tr key={r.escrow} className="border-b">
                    <td className="p-2 font-mono">
                      {r.escrow}
                      <div className="text-xs opacity-70">
                        <a className="underline" href={`/escrow/${r.escrow}`}>Inspect</a>
                        {addrUrl && (
                          <>
                            {" "}
                            · <a className="underline" href={addrUrl} target="_blank">Explorer</a>
                          </>
                        )}
                      </div>
                    </td>
                    <td className="p-2">{status}</td>
                    <td className="p-2 text-right">{formatEther(r.amount)}</td>
                    <td className="p-2 text-right">{r.profile}</td>
                    <td className="p-2 text-right">
                      {new Date(Number(r.releaseTime) * 1000).toLocaleString()}
                    </td>
                    <td className="p-2 text-right">
                      {new Date(Number(r.finalRefundTime) * 1000).toLocaleString()}
                    </td>
                    <td className="p-2 text-right">
                      <div className="flex justify-end gap-2 flex-wrap">
                        <button
                          disabled={isPending || wrongNetwork}
                          onClick={() => act(r.escrow, "release")}
                          className="border px-3 py-2 rounded-lg"
                        >
                          Release
                        </button>
                        <button
                          disabled={isPending || wrongNetwork}
                          onClick={() => act(r.escrow, "refund")}
                          className="border px-3 py-2 rounded-lg"
                        >
                          Refund
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}

