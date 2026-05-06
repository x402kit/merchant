import {
  createPublicClient,
  http,
  parseEventLogs,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import type { ChainRpcConfig, VerifyFailureReason } from "./types.js";

const ERC20_TRANSFER_EVENT = [
  {
    type: "event",
    name: "Transfer",
    inputs: [
      { name: "from", type: "address", indexed: true },
      { name: "to", type: "address", indexed: true },
      { name: "value", type: "uint256", indexed: false },
    ],
  },
] as const;

/**
 * Bundled defaults for the chains we test against in development. Override
 * via `createMerchant({ rpcUrls })` for any other chain or to use a paid
 * tier (Alchemy / QuickNode / Infura).
 */
const DEFAULT_RPCS: Record<number, string> = {
  84532: "https://sepolia.base.org",
  80002: "https://rpc-amoy.polygon.technology",
};

export class ChainClientPool {
  private cache = new Map<number, PublicClient>();
  constructor(private rpcUrls?: ChainRpcConfig["rpcUrls"]) {}

  /**
   * Resolve and cache a viem PublicClient for the given chain. Returns null
   * when no RPC URL is known — caller maps this to the
   * `unsupported_chain` failure mode.
   */
  get(chainId: number): PublicClient | null {
    const cached = this.cache.get(chainId);
    if (cached) return cached;
    const url = this.rpcUrls?.[chainId] ?? DEFAULT_RPCS[chainId];
    if (!url) return null;
    const client = createPublicClient({
      transport: http(url),
    }) as PublicClient;
    this.cache.set(chainId, client);
    return client;
  }
}

export interface OnChainVerifyArgs {
  pool: ChainClientPool;
  chainId: number;
  txHash: Hex;
  expectedToken: Address;
  expectedReceiver: Address;
  expectedAmount: bigint;
}

export interface OnChainVerifyResult {
  ok: boolean;
  reason?: VerifyFailureReason;
  payer?: Address;
}

/**
 * Verify that `txHash` includes an ERC-20 `Transfer` event with
 * (token=expectedToken, to=expectedReceiver, value≥expectedAmount).
 *
 * Returns the from-address of the matched log (i.e. the payer / Smart Account
 * that signed the UserOp) on success.
 */
export async function verifyOnChainTransfer(
  args: OnChainVerifyArgs,
): Promise<OnChainVerifyResult> {
  const client = args.pool.get(args.chainId);
  if (!client) {
    return { ok: false, reason: "unsupported_chain" };
  }

  let receipt: Awaited<ReturnType<PublicClient["getTransactionReceipt"]>>;
  try {
    receipt = await client.getTransactionReceipt({ hash: args.txHash });
  } catch {
    return { ok: false, reason: "tx_not_found" };
  }
  if (!receipt) return { ok: false, reason: "tx_not_found" };
  if (receipt.status !== "success") return { ok: false, reason: "tx_failed" };

  const events = parseEventLogs({
    abi: ERC20_TRANSFER_EVENT,
    logs: receipt.logs,
    eventName: "Transfer",
  });

  const match = events.find(
    (e) =>
      e.address.toLowerCase() === args.expectedToken.toLowerCase() &&
      e.args.to.toLowerCase() === args.expectedReceiver.toLowerCase() &&
      BigInt(e.args.value) >= args.expectedAmount,
  );
  if (!match) {
    return { ok: false, reason: "no_matching_transfer" };
  }

  return { ok: true, payer: match.args.from };
}
