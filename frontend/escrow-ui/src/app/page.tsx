"use client";

import { useMemo, useState } from "react";
import { parseEther, formatEther } from "viem";
import {
  useAccount,
  useConnect,
  useDisconnect,
  usePublicClient,
  useWriteContract,
  useBalance,
  useChainId,
  useSwitchChain,
} from "wagmi";
import { factoryAbi, PROFILES, chainName, explorerBase } from "@/lib/factoryAbi";

function nowPlusDays(days: number): bigint {
  return BigInt(Math.floor(Date.now() / 1000 + days * 86400));
}

export default function Page() {
  const factoryAddress = process.env.NEXT_PUBLIC_FACTORY_ADDRESS as
    | `0x${string}`
    | undefined;

  const requiredChainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID || "11155111");

  const { address, isConnected } = useAccount();
  const chainId = useChainId();

  const { connectors, connectAsync, isPending: connecting } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChainAsync, isPending: switching } = useSwitchChain();

  const publicClient = usePublicClient();
  const { writeContractAsync, isPending: sending } = useWriteContract();

  const { data: balance, isLoading: balanceLoading } = useBalance({ address });

  const wrongNetwork = isConnected && chainId !== requiredChainId;

  const [walletModal, setWalletModal] = useState(false);

  const [profile, setProfile] = useState<number>(PROFILES.STANDARD);
  const [payee, setPayee] = useState("");
  const [arbiter, setArbiter] = useState("");
  const [amountEth, setAmountEth] = useState("0.1");
  const [releaseDays, setReleaseDays] = useState("1");
  const [finalRefundDays, setFinalRefundDays] = useState("3");

  const [sendValue, setSendValue] = useState(true);

  const [gasEstimate, setGasEstimate] = useState<bigint | null>(null);
  const [error, setError] = useState("");
  const [txHash, setTxHash] = useState("");
  const [newEscrow, setNewEscrow] = useState("");

  const disabled = useMemo(() => {
    return (
      !factoryAddress ||
      !isConnected ||
      wrongNetwork ||
      !payee.startsWith("0x") ||
      !arbiter.startsWith("0x") ||
      Number(finalRefundDays) <= Number(releaseDays)
    );
  }, [factoryAddress, isConnected, wrongNetwork, payee, arbiter, releaseDays, finalRefundDays]);

  async function connectWith(connector: any) {
    setError("");
    try {
      await connectAsync({ connector });
      setWalletModal(false);
    } catch (e: any) {
      setError(e?.shortMessage || e?.message || "Wallet connect failed");
    }
  }

  async function switchToRequiredNetwork() {
    setError("");
    try {
      await switchChainAsync({ chainId: requiredChainId });
    } catch (e: any) {
      setError(e?.shortMessage || e?.message || "Network switch failed");
    }
  }

  async function estimateGas() {
    setError("");
    setGasEstimate(null);

    if (!factoryAddress) return setError("Missing NEXT_PUBLIC_FACTORY_ADDRESS");
    if (!isConnected) return setError("Connect wallet first");
    if (wrongNetwork) return setError(`Wrong network. Switch to ${chainName(requiredChainId)}.`);

    try {
      const amount = parseEther(amountEth);
      const gas = await publicClient!.estimateContractGas({
        address: factoryAddress,
        abi: factoryAbi,
        functionName: "createEscrowWithProfile",
        args: [
          profile,
          payee as `0x${string}`,
          arbiter as `0x${string}`,
          amount,
          nowPlusDays(Number(releaseDays)),
          nowPlusDays(Number(finalRefundDays)),
        ],
        value: sendValue ? amount : 0n,
        account: address!,
      });
      setGasEstimate(gas);
    } catch (e: any) {
      setError(e?.shortMessage || e?.message || "Gas estimate failed");
    }
  }

  async function createEscrow() {
    setError("");
    setTxHash("");
    setNewEscrow("");

    if (!factoryAddress) return setError("Missing NEXT_PUBLIC_FACTORY_ADDRESS");
    if (wrongNetwork) return setError(`Wrong network. Switch to ${chainName(requiredChainId)}.`);

    try {
      const amount = parseEther(amountEth);

      const hash = await writeContractAsync({
        address: factoryAddress,
        abi: factoryAbi,
        functionName: "createEscrowWithProfile",
        args: [
          profile,
          payee as `0x${string}`,
          arbiter as `0x${string}`,
          amount,
          nowPlusDays(Number(releaseDays)),
          nowPlusDays(Number(finalRefundDays)),
        ],
        value: sendValue ? amount : 0n,
      });

      setTxHash(hash);

      const receipt = await publicClient!.waitForTransactionReceipt({ hash });

      // Decode EscrowCreated for the new escrow address
      for (const log of receipt.logs) {
        try {
          const decoded = publicClient!.decodeEventLog({
            abi: factoryAbi,
            data: log.data,
            topics: log.topics,
          });
          if (decoded.eventName === "EscrowCreated") {
            // @ts-ignore
            setNewEscrow(decoded.args.escrow as string);
            break;
          }
        } catch {}
      }
    } catch (e: any) {
      setError(e?.shortMessage || e?.message || "Transaction failed");
    }
  }

  const explorer = explorerBase(chainId);
  const txUrl = explorer && txHash ? `${explorer}/tx/${txHash}` : "";
  const escrowUrl = explorer && newEscrow ? `${explorer}/address/${newEscrow}` : "";

  return (
    <main className="max-w-3xl mx-auto p-8 space-y-6">
      <h1 className="text-2xl font-semibold">Escrow Factory</h1>
      <p className="text-sm opacity-80">
        Policy-gated escrows with institutional-grade controls.
      </p>

      {/* Wallet Card */}
      <section className="border rounded-xl p-4 space-y-3">
        {!isConnected ? (
          <div className="space-y-2">
            <button
              onClick={() => setWalletModal(true)}
              disabled={connecting}
              className="border px-4 py-2 rounded-lg"
            >
              {connecting ? "Connecting…" : "Connect Wallet"}
            </button>
          </div>
        ) : (
          <div className="flex justify-between items-center">
            <div className="space-y-1">
              <div className="text-sm font-mono">{address}</div>
              <div className="text-xs opacity-70">
                {balanceLoading
                  ? "Loading balance…"
                  : balance
                  ? `${balance.formatted} ${balance.symbol}`
                  : "—"}
              </div>
              <div className="text-xs opacity-70">Network: {chainName(chainId)}</div>
            </div>
            <button onClick={() => disconnect()} className="border px-3 py-2 rounded-lg">
              Disconnect
            </button>
          </div>
        )}

        {/* Network enforcement */}
        {wrongNetwork && (
          <div className="rounded-lg border p-3 text-sm space-y-2">
            <div>
              You’re on <b>{chainName(chainId)}</b>. This app requires{" "}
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
      </section>

      {/* Wallet Modal */}
      {walletModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4">
          <div className="bg-white text-black w-full max-w-md rounded-xl border p-4 space-y-3">
            <div className="flex justify-between items-center">
              <div className="font-semibold">Choose a wallet</div>
              <button className="border px-2 py-1 rounded-lg" onClick={() => setWalletModal(false)}>
                Close
              </button>
            </div>

            <div className="grid gap-2">
              {connectors.map((c) => (
                <button
                  key={c.id}
                  onClick={() => connectWith(c)}
                  className="border px-4 py-2 rounded-lg text-left"
                >
                  {c.name}
                </button>
              ))}
            </div>

            <div className="text-xs opacity-70">
              Safe appears when opened inside a Safe app environment.
            </div>
          </div>
        </div>
      )}

      {/* Create Form */}
      <section className="border rounded-xl p-4 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="text-sm">
            Profile
            <select
              className="mt-1 w-full border rounded-lg p-2"
              value={profile}
              onChange={(e) => setProfile(Number(e.target.value))}
            >
              <option value={PROFILES.STANDARD}>STANDARD</option>
              <option value={PROFILES.HIGH_RISK}>HIGH RISK</option>
              <option value={PROFILES.ENTERPRISE}>ENTERPRISE</option>
            </select>
          </label>

          <label className="text-sm">
            Amount (ETH)
            <input
              className="mt-1 w-full border rounded-lg p-2"
              value={amountEth}
              onChange={(e) => setAmountEth(e.target.value)}
            />
          </label>

          <label className="text-sm">
            Payee
            <input
              className="mt-1 w-full border rounded-lg p-2 font-mono"
              placeholder="0x..."
              value={payee}
              onChange={(e) => setPayee(e.target.value)}
            />
          </label>

          <label className="text-sm">
            Arbiter
            <input
              className="mt-1 w-full border rounded-lg p-2 font-mono"
              placeholder="0x..."
              value={arbiter}
              onChange={(e) => setArbiter(e.target.value)}
            />
          </label>

          <label className="text-sm">
            Release deadline (days)
            <input
              className="mt-1 w-full border rounded-lg p-2"
              value={releaseDays}
              onChange={(e) => setReleaseDays(e.target.value)}
            />
          </label>

          <label className="text-sm">
            Final refund deadline (days)
            <input
              className="mt-1 w-full border rounded-lg p-2"
              value={finalRefundDays}
              onChange={(e) => setFinalRefundDays(e.target.value)}
            />
          </label>
        </div>

        <label className="text-sm flex items-center gap-2">
          <input
            type="checkbox"
            checked={sendValue}
            onChange={(e) => setSendValue(e.target.checked)}
          />
          Send ETH now (fund escrow on create)
        </label>

        <div className="flex gap-2 flex-wrap">
          <button
            onClick={estimateGas}
            disabled={disabled || sending}
            className="border px-4 py-2 rounded-lg"
          >
            Estimate Gas
          </button>

          <button
            onClick={createEscrow}
            disabled={disabled || sending}
            className="border px-4 py-2 rounded-lg"
          >
            {sending ? "Creating…" : "Create Escrow"}
          </button>
        </div>

        {gasEstimate !== null && (
          <div className="text-sm">
            Estimated gas: <span className="font-mono">{gasEstimate.toString()}</span>
          </div>
        )}

        {error && <div className="text-sm text-red-600">{error}</div>}

        {txHash && (
          <div className="text-sm">
            Tx Hash: <span className="font-mono">{txHash}</span>
            {txUrl && (
              <>
                {" "}
                · <a className="underline" href={txUrl} target="_blank">View</a>
              </>
            )}
          </div>
        )}

        {newEscrow && (
          <div className="text-sm">
            Escrow Address: <span className="font-mono">{newEscrow}</span>
            {escrowUrl && (
              <>
                {" "}
                · <a className="underline" href={escrowUrl} target="_blank">View</a>
              </>
            )}
            {" "}
            · <a className="underline" href={`/escrow/${newEscrow}`}>Inspect</a>
          </div>
        )}

        {!factoryAddress && (
          <div className="text-sm text-amber-700">
            Missing NEXT_PUBLIC_FACTORY_ADDRESS in .env.local
          </div>
        )}
      </section>

      <div className="text-sm">
        <a className="underline" href="/my-escrows">Go to My Escrows</a>
      </div>
    </main>
  );
}

