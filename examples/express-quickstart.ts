/**
 * Express quickstart for `@x402kit/merchant`.
 *
 * Run:
 *   npm install express @x402kit/merchant viem
 *   tsx express-quickstart.ts
 *
 * See `hono-quickstart.ts` for curl examples — same flow.
 */

import express from "express";
import { createMerchant } from "@x402kit/merchant";
import { paymentRequired } from "@x402kit/merchant/express";

const merchant = createMerchant({
  receiver: "0x1111111111111111111111111111111111111111",
  strictVerify: false,
});

const app = express();

app.get(
  "/article/:id",
  paymentRequired({
    merchant,
    pricing: (req) => ({
      resourceId: req.params.id,
      chainId: 84532,
      token: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
      amount: 100_000n,
      symbol: "USDC",
    }),
  }),
  (req, res) => {
    // biome-ignore lint/suspicious/noExplicitAny: Express type augmentation
    const { txHash, payer } = (req as any).payment;
    res.json({
      id: req.params.id,
      body: "Premium article content unlocked by your payment 🎉",
      paidWithTx: txHash,
      payer,
    });
  },
);

app.listen(3000, () => {
  console.log("listening on http://localhost:3000");
});
