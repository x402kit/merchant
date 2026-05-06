/**
 * Hono quickstart for `@x402kit/merchant`.
 *
 * Run:
 *   bun add hono @x402kit/merchant
 *   bun run hono-quickstart.ts
 *
 * Then test with curl:
 *   curl -i http://localhost:3000/article/hello
 *   # → 402, with x402 challenge body and X-Payment-Nonce header
 *
 *   curl -i http://localhost:3000/article/hello \
 *     -H 'X-PAYMENT: <nonce-from-above>:0x<64-hex-tx-hash>'
 *   # → 200 with the article body (in lax mode)
 *
 * For production-style behaviour pass `strictVerify: true` and replace the
 * fake tx hash with a real on-chain ERC-20 Transfer.
 */

import { Hono } from "hono";
import { createMerchant } from "@x402kit/merchant";
import { paymentRequired, type PaymentVar } from "@x402kit/merchant/hono";

const merchant = createMerchant({
  receiver: "0x1111111111111111111111111111111111111111",
  // Set true and provide a real tx hash to force on-chain verification.
  strictVerify: false,
});

const app = new Hono<{ Variables: { payment: PaymentVar } }>();

app.get(
  "/article/:id",
  paymentRequired({
    merchant,
    pricing: (c) => ({
      resourceId: c.req.param("id")!,
      chainId: 84532, // Base Sepolia
      token: "0x036CbD53842c5426634e7929541eC2318f3dCF7e", // USDC
      amount: 100_000n, // 0.1 USDC (6 decimals)
      symbol: "USDC",
    }),
  }),
  (c) => {
    const { txHash, payer } = c.var.payment;
    return c.json({
      id: c.req.param("id"),
      body: "Premium article content unlocked by your payment 🎉",
      paidWithTx: txHash,
      payer,
    });
  },
);

export default {
  port: 3000,
  fetch: app.fetch,
};
