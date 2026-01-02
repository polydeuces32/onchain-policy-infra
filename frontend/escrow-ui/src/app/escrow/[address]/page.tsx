"use client";

import { useEffect, useMemo, useState } from "react";
import { formatEther } from "viem";
import {
  useAccount,
  useChainId,
  usePublicClient,
  useWriteContract,
  useSwitchChain,
} from "wagmi";
import { escrowAbi } from "@/lib/escrowAbi";
import { chainName, explorerBase } from "@/lib/factoryAbi";

async function safeRead<T>(fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch {
    return undefined;
  }
}

type TimelineEvent = {
  name: string;
  blockNumber: bigint;
  txHash?: `0x${string}`;
};

export default function EscrowInspector({
  params,
}: {
  params: { address: string };
}) {
  const escrow = params.address as `0x${string}`;

  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const publicClient = usePublicClient();
  const { writeContractAsync, isPending } = useWriteContract();
  const { switchChainAsync, isPending: switching } = useSwitchChain();

  const requiredChainId = Number(
    process.env.NEXT_PUBLIC_CHAIN_ID || "11155111"
  );
  const wrongNetwork = isConnected && chainId !== requiredChainId;

  const explorer = explorerBase(chainId);
  const escrowUrl = explorer ? `${explorer}/address/${escrow}` : "";

  const [data, setData] = useState<any>({});
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [error, setError] = useState("");

  const status = useMemo(() => {
    if (data.released) return "RELEASED";
    if (data.refunded) return "REFUNDED";
    if (data.disputed) return "DISPUTED";
    return "ACTIVE";
  }, [data]);

  const userRole = useMemo(() => {
    if (!address) return "NONE";
    const a = address.toLowerCase();
    const payer = String(data.payer ?? "").toLowerCase();
    const payee = String(data.payee ?? "").toLowerCase();
    const arbiter = String(data.arbiter ?? "").toLowerCase();

    if (payer && a === payer) return "PAYER";
    if (payee && a === payee) return "PAYEE";
    if (arbiter && a === arbiter) return "ARBITER";
    return "VIEWER";
  }, [address, data.payer, data.payee, data.arbiter]);

  async function switchNetwork() {
    setError("");
    try {
      await switchChainAsync({ chainId: requiredChainId });
    } catch (e: any) {
      setError(e?.shortMessage || e?.message || "Network switch failed");
    }
  }

  async function load() {
    setLoading(true);
    setError("");

    try {
      const payer = await safeRead(() =>
        publicClient!.readContract({
          address: escrow,
          abi: escrowAbi,
          functionName: "payer",
        })
      );

      const payee = await safeRead(() =>
        publicClient!.readContract({
          address: escrow,
          abi: escrowAbi,
          functionName: "payee",
        })
      );

      const arbiter = await safeRead(() =>
        publicClient!.readContract({
          address: escrow,
          abi: escrowAbi,
          functionName: "arbiter",
        })
      );

      const amount = await safeRead(() =>
        publicClient!.readContract({
          address: escrow,
          abi: escrowAbi,
          functionName: "amount",
        })
      );

      const releaseTime = await safeRead(() =>
        publicClient!.readContract({
          address: escrow,
          abi: escrowAbi,
          functionName: "releaseTime",
        })
      );

      const finalRefundTime = await safeRead(() =>
        publicClient!.readContract({
          address: escrow,
          abi: escrowAbi,
          functionName: "finalRefundTime",
        })
      );

      const disputed = await safeRead(() =>
        publicClient!.readContract({
          address: escrow,
          abi: escrowAbi,
          functionName: "disputed",
        })
      );

      const released = await safeRead(() =>
        publicClient!.readContract({
          address: escrow,
          abi: escrowAbi,
          functionName: "released",
        })
      );

      const refunded = await safeRead(() =>
        publicClient!.readContract({
          address: escrow,
          abi: escrowAbi,
          functionName: "refunded",
        })
      );

      setData({
        payer,
        payee,
        arbiter,
        amount,
        releaseTime,
        finalRefundTime,
        disputed,
        released,
        refunded,
      });
    } catch (e: any) {
      setError(e?.message || "Failed to load escrow");
    } finally {
      setLoading(false);
    }
  }

  async function loadEvents() {
    setLoadingEvents(true);

    try {
      // Pull ALL logs emitted by the escrow, then decode known events.
      const logs = await publicClient!.getLogs({
        address: escrow,
        fromBlock: 0n,
        toBlock: "latest",
      });

      const decoded: TimelineEvent[] = [];

      for (const log of logs) {
        try {
          const parsed = publicClient!.decodeEventLog({
            abi: escrowAbi,
            data: log.data,
            topics: log.topics,
          });

          // Only keep the lifecycle events we care about (others can be added later)
          if (
            parsed.eventName === "Disputed" ||
            parsed.eventName === "Released" ||
            parsed.eventName === "Refunded"
          ) {
            decoded.push({
              name: parsed.eventName,
              blockNumber: log.blockNumber ?? 0n,
              txHash: log.transactionHash as `0x${string}` | undefined,
            });
          }
        } catch {
          // ignore unknown logs
        }
      }

      decoded.sort((a, b) => (a.blockNumber > b.blockNumber ? 1 : -1));
      setEvents(decoded);
    } catch {
      setEvents([]);
    } finally {
      setLoadingEvents(false);
    }
  }

  async function act(action: "release" | "refund") {
    setError("");
    if (wrongNetwork) {
      setError(`Wrong network. Switch to ${chainName(requiredChainId)}.`);
      return;
    }

    try {
      const hash = await writeContractAsync({
        address: escrow,
        abi: escrowAbi,
        functionName: action,
      });

      await publicClient!.waitForTransactionReceipt({ hash });

      // refresh state + events after action
      await load();
      await loadEvents();
    } catch (e: any) {
      setError(e?.shortMessage || e?.message || "Action failed");
    }
  }

  useEffect(() => {
    load();
    loadEvents();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [escrow]);

  const txUrl = (h?: `0x${string}`) =>
    explorer && h ? `${explorer}/tx/${h}` : "";

  const canRelease = userRole === "PAYEE" || userRole === "ARBITER";
  const canRefund = userRole === "PAYER" || userRole === "ARBITER";

  return (
    <main className="max-w-3xl mx-auto p-8 space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Escrow Inspector</h1>
        <div className="text-sm">
          Role: <span className="font-mono">{userRole}</span>
        </div>
        <div className="text-sm">
          Status: <span className="font-mono">{status}</span>
        </div>
      </div>

      <section className="border rounded-xl p-4 space-y-2 text-sm">
        <div>
          Escrow: <span className="font-mono">{escrow}</span>
        </div>
        {escrowUrl && (
          <a className="underline" href={escrowUrl} target="_blank">
            View on Explorer
          </a>
        )}
        <div className="text-xs opacity-70">Network: {chainName(chainId)}</div>
      </section>

      {wrongNetwork && (
        <section className="border rounded-xl p-4 text-sm space-y-2">
          <div>
            Wrong network. Required: <b>{chainName(requiredChainId)}</b>
          </div>
          <button
            onClick={switchNetwork}
            disabled={switching}
            className="border px-4 py-2 rounded-lg"
          >
            {switching ? "Switching…" : "Switch Network"}
          </button>
        </section>
      )}

      {loading && <div className="text-sm">Loading escrow…</div>}
      {error && <div className="text-sm text-red-600">{error}</div>}

      <section className="border rounded-xl p-4 space-y-2 text-sm">
        <div>
          Payer: <span className="font-mono">{String(data.payer ?? "—")}</span>
        </div>
        <div>
          Payee: <span className="font-mono">{String(data.payee ?? "—")}</span>
        </div>
        <div>
          Arbiter: <span className="font-mono">{String(data.arbiter ?? "—")}</span>
        </div>

        <div>
          Amount:{" "}
          <span className="font-mono">
            {typeof data.amount === "bigint"
              ? `${formatEther(data.amount)} ETH`
              : "—"}
          </span>
        </div>

        <div>
          Release:{" "}
          <span className="font-mono">
            {typeof data.releaseTime === "bigint"
              ? new Date(Number(data.releaseTime) * 1000).toLocaleString()
              : "—"}
          </span>
        </div>

        <div>
          Final Refund:{" "}
          <span className="font-mono">
            {typeof data.finalRefundTime === "bigint"
              ? new Date(Number(data.finalRefundTime) * 1000).toLocaleString()
              : "—"}
          </span>
        </div>

        <div>
          Disputed: <span className="font-mono">{String(data.disputed ?? "—")}</span>
        </div>
        <div>
          Released: <span className="font-mono">{String(data.released ?? "—")}</span>
        </div>
        <div>
          Refunded: <span className="font-mono">{String(data.refunded ?? "—")}</span>
        </div>
      </section>

      <section className="border rounded-xl p-4 space-y-2 text-sm">
        <h2 className="font-semibold">Escrow Timeline</h2>

        {loadingEvents && <div className="opacity-70">Loading events…</div>}

        {!loadingEvents && events.length === 0 && (
          <div className="opacity-70">No lifecycle events yet.</div>
        )}

        {events.length > 0 && (
          <ul className="space-y-1">
            {events.map((e, i) => (
              <li key={`${e.name}-${e.blockNumber.toString()}-${i}`} className="flex gap-2">
                <span className="font-mono">{e.name}</span>
                <span className="opacity-60">(block {e.blockNumber.toString()})</span>
                {e.txHash && txUrl(e.txHash) && (
                  <a className="underline" href={txUrl(e.txHash)} target="_blank">
                    tx
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="border rounded-xl p-4 space-y-2 text-sm">
        <h2 className="font-semibold">Actions</h2>

        <div className="flex gap-2 flex-wrap">
          {canRelease && (
            <button
              disabled={isPending || wrongNetwork}
              onClick={() => act("release")}
              className="border px-4 py-2 rounded-lg"
            >
              Release
            </button>
          )}

          {canRefund && (
            <button
              disabled={isPending || wrongNetwork}
              onClick={() => act("refund")}
              className="border px-4 py-2 rounded-lg"
            >
              Refund
            </button>
          )}

          {!canRelease && !canRefund && (
            <div className="opacity-70">
              You don’t have permission to take actions on this escrow.
            </div>
          )}
        </div>
      </section>

      <div className="text-sm">
        <a className="underline" href="/my-escrows">
          Back to My Escrows
        </a>
      </div>
    </main>
  );
}

