/**
 * Express / Connect adapter for `@x402kit/merchant`. Same shape as the
 * Hono adapter but uses (req, res, next) signatures.
 *
 * Usage:
 *
 * ```ts
 * import express from "express";
 * import { createMerchant } from "@x402kit/merchant";
 * import { paymentRequired } from "@x402kit/merchant/express";
 *
 * const merchant = createMerchant({ receiver: "0x..." });
 * const app = express();
 *
 * app.get(
 *   "/article/:id",
 *   paymentRequired({
 *     merchant,
 *     pricing: (req) => ({
 *       resourceId: req.params.id,
 *       chainId: 84532,
 *       token: "0x036C...",
 *       amount: 100_000n,
 *     }),
 *   }),
 *   (req, res) => res.json({ article: ... }),
 * );
 * ```
 *
 * The verified payment is attached to `req.payment` for downstream handlers.
 */

import type { Address, Hex } from "viem";
import type { Merchant } from "./types.js";

export interface PricingContextExpress {
  resourceId: string;
  chainId: number;
  token: Address;
  amount: bigint | string;
  receiver?: Address;
  symbol?: string;
  metadata?: Record<string, unknown>;
}

export interface ExpressLikeRequest {
  header(name: string): string | undefined;
  // biome-ignore lint/suspicious/noExplicitAny: Express request has many shapes
  [key: string]: any;
}
export interface ExpressLikeResponse {
  status(code: number): ExpressLikeResponse;
  setHeader(name: string, value: string): ExpressLikeResponse;
  json(body: unknown): unknown;
}
export type ExpressNext = (err?: unknown) => void;

export interface PaymentRequiredOptions {
  merchant: Merchant;
  pricing: (
    req: ExpressLikeRequest,
  ) =>
    | PricingContextExpress
    | undefined
    | Promise<PricingContextExpress | undefined>;
}

export function paymentRequired(opts: PaymentRequiredOptions) {
  return async (
    req: ExpressLikeRequest,
    res: ExpressLikeResponse,
    next: ExpressNext,
  ) => {
    try {
      const pricing = await opts.pricing(req);
      if (!pricing) {
        next();
        return;
      }

      const xPayment = req.header("X-PAYMENT") ?? req.header("x-payment");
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
        for (const [k, v] of Object.entries(challenge.headers))
          res.setHeader(k, v);
        res.status(challenge.status).json(challenge.body);
        return;
      }

      const result = await opts.merchant.verifyPayment({
        resourceId: pricing.resourceId,
        chainId: pricing.chainId,
        xPaymentHeader: xPayment,
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.reason });
        return;
      }

      req.payment = {
        txHash: result.txHash as Hex,
        payer: result.payer as Address | undefined,
        resourceId: pricing.resourceId,
      };
      next();
    } catch (e) {
      next(e);
    }
  };
}
