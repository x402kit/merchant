/**
 * Hono adapter for `@x402kit/merchant`. Provides a middleware that:
 *
 *   - issues HTTP 402 with the canonical x402 body when the request lacks a
 *     valid `X-PAYMENT` header
 *   - lets the request through when payment verifies
 *   - sets `c.var.payment` for downstream handlers (with `txHash`, `payer`)
 *
 * Usage:
 *
 * ```ts
 * import { Hono } from "hono";
 * import { paymentRequired } from "@x402kit/merchant/hono";
 * import { createMerchant } from "@x402kit/merchant";
 *
 * const merchant = createMerchant({ receiver: "0x..." });
 * const app = new Hono();
 *
 * app.get(
 *   "/article/:id",
 *   paymentRequired({
 *     merchant,
 *     pricing: (c) => ({
 *       resourceId: c.req.param("id")!,
 *       chainId: 84532,
 *       token: "0x036C...",
 *       amount: 100_000n, // 0.1 USDC
 *     }),
 *   }),
 *   (c) => c.json({ article: ... }),
 * );
 * ```
 */

import type { Context, MiddlewareHandler } from "hono";
import type { Address, Hex } from "viem";
import type { Merchant } from "./types.js";

export interface PricingContext {
  resourceId: string;
  chainId: number;
  token: Address;
  amount: bigint | string;
  receiver?: Address;
  symbol?: string;
  metadata?: Record<string, unknown>;
}

export interface PaymentVar {
  txHash: Hex;
  payer?: Address;
  resourceId: string;
}

export interface PaymentRequiredOptions {
  merchant: Merchant;
  /**
   * Compute the price + resource id from the request. Synchronous or async.
   * Return undefined to bypass payment for this request (e.g. free-tier).
   */
  pricing: (
    c: Context,
  ) => PricingContext | undefined | Promise<PricingContext | undefined>;
}

export function paymentRequired(opts: PaymentRequiredOptions): MiddlewareHandler {
  return async (c, next) => {
    const pricing = await opts.pricing(c);
    if (!pricing) return next();

    const xPayment = c.req.header("X-PAYMENT");

    if (!xPayment) {
      const challenge = await opts.merchant.issueChallenge({
        resourceId: pricing.resourceId,
        chainId: pricing.chainId,
        token: pricing.token,
        amount: pricing.amount,
        receiver: pricing.receiver,
        symbol: pricing.symbol,
        metadata: pricing.metadata,
      });
      for (const [k, v] of Object.entries(challenge.headers)) c.header(k, v);
      return c.json(challenge.body, challenge.status);
    }

    const result = await opts.merchant.verifyPayment({
      resourceId: pricing.resourceId,
      chainId: pricing.chainId,
      xPaymentHeader: xPayment,
    });
    if (!result.ok) {
      return c.json({ error: result.reason }, result.status);
    }

    // Stash on Hono's variables so the downstream handler can read it.
    // biome-ignore lint/suspicious/noExplicitAny: Hono's c.set is variadic
    (c as any).set("payment", {
      txHash: result.txHash,
      payer: result.payer,
      resourceId: pricing.resourceId,
    } satisfies PaymentVar);

    return next();
  };
}
