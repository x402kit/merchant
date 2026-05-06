import type { Address, Hex } from "viem";

/**
 * Public x402 challenge body returned with HTTP 402.
 *
 * Compliant with the (draft) x402 protocol — the client reads `receiver`,
 * `token`, `amount` from this body, signs an on-chain transfer, and replays
 * the request with `X-PAYMENT: <nonce>:<txHash>`.
 */
export interface PaymentChallenge {
  scheme: "exact";
  chainId: number;
  receiver: Address;
  token: Address;
  /** Amount in token base units, as a string (JSON-safe representation of bigint). */
  amount: string;
  /** Token symbol — informational only, not authoritative. */
  symbol?: string;
  /** Server-issued nonce; the client echoes it back unchanged. */
  nonce: string;
  /** Unix ms after which the nonce is rejected. */
  deadline: number;
  /** Caller-provided id (e.g. article slug, order id). Surfaced for UX. */
  resourceId: string;
  /** Optional caller metadata (title, preview, anything JSON-serializable). */
  metadata?: Record<string, unknown>;
}

export interface IssueChallengeArgs {
  resourceId: string;
  chainId: number;
  receiver?: Address;
  token: Address;
  /** Amount in token base units. Accepts bigint or numeric string. */
  amount: bigint | string;
  symbol?: string;
  metadata?: Record<string, unknown>;
}

export interface IssueChallengeResult {
  status: 402;
  headers: Record<string, string>;
  body: PaymentChallenge;
}

export interface VerifyPaymentArgs {
  resourceId: string;
  chainId: number;
  /** Raw `X-PAYMENT` header value (`<nonce>:<txHash>`). */
  xPaymentHeader: string;
}

export type VerifyPaymentResult =
  | {
      ok: true;
      txHash: Hex;
      payer?: Address;
      /** Echoed back from the original challenge for caller convenience. */
      challenge: {
        amount: string;
        token: Address;
        receiver: Address;
        chainId: number;
      };
    }
  | {
      ok: false;
      status: 400 | 402;
      reason: VerifyFailureReason;
    };

export type VerifyFailureReason =
  | "malformed_x_payment"
  | "nonce_expired_or_unknown"
  | "nonce_resource_mismatch"
  | "nonce_chain_mismatch"
  | "tx_not_found"
  | "tx_failed"
  | "no_matching_transfer"
  | "unsupported_chain";

export interface NonceEntry {
  nonce: string;
  resourceId: string;
  chainId: number;
  receiver: Address;
  token: Address;
  amount: string;
  issuedAt: number;
  expiresAt: number;
}

/**
 * Pluggable storage for one-time nonces. Implementations:
 *   - in-memory (default, single process)
 *   - Redis / Memcached (multi-process / multi-instance)
 *   - SQL (persistent, audit-friendly)
 */
export interface NonceStore {
  put(entry: NonceEntry): Promise<void> | void;
  /** Read without consuming. */
  get(nonce: string): Promise<NonceEntry | null> | NonceEntry | null;
  /** Read AND delete atomically. */
  consume(nonce: string): Promise<NonceEntry | null> | NonceEntry | null;
}

export interface ChainRpcConfig {
  /**
   * RPC URL per chain id. Falls back to bundled public defaults for
   * Base Sepolia (84532) and Polygon Amoy (80002) when omitted. Pass
   * URLs for any other chain you accept payments on.
   */
  rpcUrls?: Record<number, string>;
}

export interface MerchantConfig extends ChainRpcConfig {
  /** Default receiver address for `issueChallenge` calls without an explicit one. */
  receiver: Address;
  /** Pluggable nonce store. Defaults to in-memory. */
  nonceStore?: NonceStore;
  /** Default nonce TTL in ms. Defaults to 5 min. */
  nonceTtlMs?: number;
  /**
   * Whether to verify `txHash` on-chain in `verifyPayment`.
   *
   *   - true (default in production builds): fetch receipt, parse Transfer
   *     event, ensure value ≥ amount.
   *   - false (demo): trust the X-PAYMENT header without RPC round-trip.
   */
  strictVerify?: boolean;
}

export interface Merchant {
  issueChallenge(args: IssueChallengeArgs): Promise<IssueChallengeResult>;
  verifyPayment(args: VerifyPaymentArgs): Promise<VerifyPaymentResult>;
  /** Read the underlying nonce store (e.g. for diagnostics / admin tools). */
  readonly nonces: NonceStore;
}
