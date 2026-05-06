/**
 * `@micropayment/merchant` — framework-agnostic SDK for accepting stablecoin
 * micropayments via the x402 protocol + ERC-4337 Smart Accounts.
 *
 * Quick start:
 *
 * ```ts
 * import { createMerchant } from "@micropayment/merchant";
 *
 * const merchant = createMerchant({
 *   receiver: "0xMerchantAddr",
 *   strictVerify: true,
 * });
 *
 * // Issue HTTP 402:
 * const challenge = await merchant.issueChallenge({
 *   resourceId: "article-42",
 *   chainId: 84532,
 *   token: USDC,
 *   amount: 100_000n,
 * });
 * res.status(challenge.status).set(challenge.headers).json(challenge.body);
 *
 * // Verify on the next request:
 * const verified = await merchant.verifyPayment({
 *   resourceId: "article-42",
 *   chainId: 84532,
 *   xPaymentHeader: req.header("X-PAYMENT"),
 * });
 * if (!verified.ok) res.status(verified.status).json({ reason: verified.reason });
 * else res.json({ article: ... });
 * ```
 *
 * Hono / Express adapters live in `@x402kit/merchant/hono` and
 * `@x402kit/merchant/express` (subpath imports).
 */

import type { Address, Hex } from "viem";
import {
  createInMemoryNonceStore,
  generateNonce,
} from "./nonce-store.js";
import {
  ChainClientPool,
  verifyOnChainTransfer,
} from "./verify.js";
import type {
  IssueChallengeArgs,
  IssueChallengeResult,
  Merchant,
  MerchantConfig,
  NonceStore,
  PaymentChallenge,
  VerifyPaymentArgs,
  VerifyPaymentResult,
} from "./types.js";

const DEFAULT_NONCE_TTL_MS = 5 * 60 * 1000;

export function createMerchant(config: MerchantConfig): Merchant {
  const nonces = config.nonceStore ?? createInMemoryNonceStore();
  const ttlMs = config.nonceTtlMs ?? DEFAULT_NONCE_TTL_MS;
  const strict = config.strictVerify ?? false;
  const pool = new ChainClientPool(config.rpcUrls);

  async function issueChallenge(
    args: IssueChallengeArgs,
  ): Promise<IssueChallengeResult> {
    const receiver = (args.receiver ?? config.receiver) as Address;
    const amountStr =
      typeof args.amount === "bigint" ? args.amount.toString() : args.amount;
    const nonce = generateNonce();
    const issuedAt = Date.now();
    const expiresAt = issuedAt + ttlMs;

    await nonces.put({
      nonce,
      resourceId: args.resourceId,
      chainId: args.chainId,
      receiver,
      token: args.token,
      amount: amountStr,
      issuedAt,
      expiresAt,
    });

    const body: PaymentChallenge = {
      scheme: "exact",
      chainId: args.chainId,
      receiver,
      token: args.token,
      amount: amountStr,
      symbol: args.symbol,
      nonce,
      deadline: expiresAt,
      resourceId: args.resourceId,
      metadata: args.metadata,
    };

    return {
      status: 402,
      headers: { "X-Payment-Nonce": nonce },
      body,
    };
  }

  async function verifyPayment(
    args: VerifyPaymentArgs,
  ): Promise<VerifyPaymentResult> {
    const [nonce, txHashRaw] = args.xPaymentHeader.split(":");
    if (!nonce || !txHashRaw) {
      return { ok: false, status: 400, reason: "malformed_x_payment" };
    }
    if (!/^0x[0-9a-fA-F]{64}$/.test(txHashRaw)) {
      return { ok: false, status: 400, reason: "malformed_x_payment" };
    }

    // Read but don't consume yet — we want to keep the nonce around if
    // verification fails, so the client can retry without re-issuing 402.
    const entry = await nonces.get(nonce);
    if (!entry) {
      return { ok: false, status: 400, reason: "nonce_expired_or_unknown" };
    }
    if (entry.resourceId !== args.resourceId) {
      return { ok: false, status: 400, reason: "nonce_resource_mismatch" };
    }
    if (entry.chainId !== args.chainId) {
      return { ok: false, status: 400, reason: "nonce_chain_mismatch" };
    }

    const txHash = txHashRaw as Hex;

    if (strict) {
      const v = await verifyOnChainTransfer({
        pool,
        chainId: entry.chainId,
        txHash,
        expectedToken: entry.token as Address,
        expectedReceiver: entry.receiver as Address,
        expectedAmount: BigInt(entry.amount),
      });
      if (!v.ok) {
        return {
          ok: false,
          status: 402,
          reason: v.reason ?? "no_matching_transfer",
        };
      }
      // Atomic consume — only after on-chain verification passes.
      await nonces.consume(nonce);
      return {
        ok: true,
        txHash,
        payer: v.payer,
        challenge: {
          amount: entry.amount,
          token: entry.token as Address,
          receiver: entry.receiver as Address,
          chainId: entry.chainId,
        },
      };
    }

    // Non-strict (demo) — consume without on-chain verification.
    await nonces.consume(nonce);
    return {
      ok: true,
      txHash,
      challenge: {
        amount: entry.amount,
        token: entry.token as Address,
        receiver: entry.receiver as Address,
        chainId: entry.chainId,
      },
    };
  }

  return {
    issueChallenge,
    verifyPayment,
    nonces,
  };
}

export type {
  PaymentChallenge,
  IssueChallengeArgs,
  IssueChallengeResult,
  VerifyPaymentArgs,
  VerifyPaymentResult,
  VerifyFailureReason,
  NonceEntry,
  NonceStore,
  Merchant,
  MerchantConfig,
} from "./types.js";

export {
  createInMemoryNonceStore,
  generateNonce,
} from "./nonce-store.js";
