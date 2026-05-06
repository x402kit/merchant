# @x402kit/merchant

[![npm](https://img.shields.io/npm/v/@x402kit/merchant?color=blue)](https://www.npmjs.com/package/@x402kit/merchant)
[![License](https://img.shields.io/badge/license-Apache--2.0-green.svg)](./LICENSE)
[![Node](https://img.shields.io/node/v/@x402kit/merchant.svg)](https://nodejs.org)

Framework-agnostic merchant SDK for accepting **stablecoin micropayments** via the [x402 protocol](https://docs.cdp.coinbase.com/x402/docs/welcome) on top of ERC-4337 Smart Accounts.

Drop into any Node.js / Bun backend to gate routes behind a paid stablecoin transfer with no custom protocol code.

```ts
import { createMerchant } from "@x402kit/merchant";
import { paymentRequired } from "@x402kit/merchant/hono";

const merchant = createMerchant({
  receiver: "0xYourMerchantAddress",
  strictVerify: true,
});

app.get(
  "/article/:id",
  paymentRequired({
    merchant,
    pricing: (c) => ({
      resourceId: c.req.param("id")!,
      chainId: 84532,                                 // Base Sepolia
      token: "0x036CbD53842c5426634e7929541eC2318f3dCF7e", // USDC
      amount: 100_000n,                               // 0.1 USDC (6 decimals)
    }),
  }),
  (c) => c.json({ article: { /* … */ }, paidWithTx: c.var.payment.txHash }),
);
```

That's it. No webhooks to wire up, no checkout pages, no merchant-of-record.

---

## What it does

| | |
|---|---|
| **HTTP 402 challenge** | First request returns `402 Payment Required` with a signed challenge body — `receiver`, `token`, `amount`, `nonce`, `deadline`. Compliant with [x402](https://docs.cdp.coinbase.com/x402/docs/welcome). |
| **On-chain verification** | Second request (with `X-PAYMENT: <nonce>:<txHash>`) is verified by parsing the ERC-20 `Transfer` event from the tx receipt. Returns the payer's smart-account address. |
| **Pluggable nonce store** | In-memory by default. Swap in Redis / SQL for multi-instance deployments. |
| **Framework adapters** | First-class middleware for [Hono](https://hono.dev) and [Express](https://expressjs.com). Plain core works anywhere. |
| **Chain-agnostic** | Built-in defaults for Base Sepolia + Polygon Amoy; pass `rpcUrls` for any other EVM chain. |

## What it does **not** do

- **Hold funds.** Payments go directly from the buyer's smart account to your `receiver` address on-chain. No custodial layer.
- **Manage wallets.** That's the buyer's side. This SDK is merchant-only.
- **Settle / convert / off-ramp.** Funds arrive as the configured stablecoin; conversion to fiat is your responsibility.
- **Refunds.** Out of scope; do this with a normal on-chain transfer.
- **Recurring billing.** x402 is per-call; for subscriptions, combine with a session key on the buyer side.

---

## Install

```bash
npm install @x402kit/merchant viem
# or
bun add @x402kit/merchant viem
# or
pnpm add @x402kit/merchant viem
```

`viem` is the only required runtime peer. `hono` is an optional peer for the Hono adapter.

Requires **Node.js 20+** (or Bun 1.1+). ESM only.

---

## Quickstart by framework

### Hono

```ts
import { Hono } from "hono";
import { createMerchant } from "@x402kit/merchant";
import { paymentRequired, type PaymentVar } from "@x402kit/merchant/hono";

const merchant = createMerchant({
  receiver: "0xYourMerchantAddress",
  strictVerify: true,
});

const app = new Hono<{ Variables: { payment: PaymentVar } }>();

app.get(
  "/article/:id",
  paymentRequired({
    merchant,
    pricing: (c) => ({
      resourceId: c.req.param("id")!,
      chainId: 84532,
      token: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
      amount: 100_000n,
    }),
  }),
  (c) => {
    const { txHash, payer } = c.var.payment;
    return c.json({ article: { /* … */ }, paidWithTx: txHash, payer });
  },
);

export default app;
```

### Express

```ts
import express from "express";
import { createMerchant } from "@x402kit/merchant";
import { paymentRequired } from "@x402kit/merchant/express";

const merchant = createMerchant({ receiver: "0x...", strictVerify: true });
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
    }),
  }),
  (req, res) => {
    const { txHash, payer } = (req as any).payment;
    res.json({ article: { /* … */ }, paidWithTx: txHash, payer });
  },
);

app.listen(3000);
```

### Plain core (any framework)

```ts
import { createMerchant } from "@x402kit/merchant";

const merchant = createMerchant({ receiver: "0x...", strictVerify: true });

// In your route handler:
const xPayment = req.header("X-PAYMENT");
if (!xPayment) {
  const { status, headers, body } = await merchant.issueChallenge({
    resourceId: "article-42",
    chainId: 84532,
    token: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    amount: 100_000n,
  });
  res.status(status).set(headers).json(body);
  return;
}

const verified = await merchant.verifyPayment({
  resourceId: "article-42",
  chainId: 84532,
  xPaymentHeader: xPayment,
});
if (!verified.ok) {
  res.status(verified.status).json({ error: verified.reason });
  return;
}

res.json({ article: { /* … */ }, paidWithTx: verified.txHash });
```

---

## Configuration

```ts
createMerchant({
  // Required: address that receives the stablecoin transfer
  receiver: "0x...",

  // Optional: verify on-chain Transfer event before unlocking the resource.
  // Default: false (demo / local). Set true in production.
  strictVerify: true,

  // Optional: per-chain RPC URL overrides. Defaults exist for Base Sepolia
  // (84532) and Polygon Amoy (80002). Pass URLs for any other chain.
  rpcUrls: {
    84532: "https://base-sepolia.g.alchemy.com/v2/<key>",
    8453:  "https://base-mainnet.g.alchemy.com/v2/<key>",
  },

  // Optional: pluggable nonce storage (default: in-memory)
  nonceStore: redisNonceStore,

  // Optional: nonce TTL in ms (default: 5 minutes)
  nonceTtlMs: 5 * 60 * 1000,
});
```

### Pluggable nonce store

Default storage is process-local. For horizontally scaled deployments use Redis / SQL:

```ts
import type { NonceStore } from "@x402kit/merchant";

const redisStore: NonceStore = {
  async put(entry) {
    const ttl = entry.expiresAt - Date.now();
    await redis.set(`nonce:${entry.nonce}`, JSON.stringify(entry), "PX", ttl);
  },
  async get(nonce) {
    const v = await redis.get(`nonce:${nonce}`);
    return v ? JSON.parse(v) : null;
  },
  async consume(nonce) {
    // Atomic GETDEL — Redis ≥ 6.2
    const v = await redis.sendCommand(["GETDEL", `nonce:${nonce}`]);
    return v ? JSON.parse(v as string) : null;
  },
};

createMerchant({ receiver: "0x...", nonceStore: redisStore });
```

---

## API reference

### `createMerchant(config) → Merchant`

| Method | Returns |
|---|---|
| `issueChallenge(args)` | `{ status: 402, headers, body }` ready to send back to the client. |
| `verifyPayment(args)` | `{ ok: true, txHash, payer?, challenge }` on success, or `{ ok: false, status, reason }` on failure. |
| `nonces` | The underlying `NonceStore` (for diagnostics / admin). |

### `paymentRequired(opts)` (Hono / Express)

Wraps a route. On a missing/invalid `X-PAYMENT`, returns 402. On valid payment, attaches `c.var.payment` (Hono) or `req.payment` (Express) and calls the next handler.

### Failure modes (`VerifyFailureReason`)

```
malformed_x_payment  ·  nonce_expired_or_unknown  ·  nonce_resource_mismatch
nonce_chain_mismatch ·  tx_not_found              ·  tx_failed
no_matching_transfer ·  unsupported_chain
```

See [`src/types.ts`](./src/types.ts) for full type definitions.

---

## How `strictVerify: true` works

1. Client posts `X-PAYMENT: <nonce>:<txHash>`
2. SDK looks up the nonce → confirms `resourceId` and `chainId` match
3. SDK fetches the tx receipt from the chain RPC
4. SDK parses `Transfer` events, looking for one where:
   - `event.address == challenge.token`
   - `event.args.to == challenge.receiver`
   - `event.args.value >= challenge.amount`
5. On match: nonce is consumed, `payer = event.args.from` is returned
6. On mismatch: returns `{ ok: false, status: 402, reason: "no_matching_transfer" }`

The SDK does **not** check the tx is mined into a finalized block — it trusts the receipt. For high-value transfers add a confirmation depth check on top.

---

## Status

`v0.1.0` — initial public release. APIs may change before `1.0`. Tested against:

- viem `^2.48`
- Bun `≥ 1.1` / Node.js `≥ 20`
- Hono `^4.6` (optional)
- Base Sepolia (84532), Polygon Amoy (80002)

## Roadmap

- [ ] Webhook-style event emission (`payment.completed`, `nonce.expired`)
- [ ] Built-in Redis nonce store
- [ ] Cloudflare Workers adapter
- [ ] Solana / non-EVM support (when x402 multi-chain spec lands)

## Contributing

Issues and PRs welcome. Please run `bun test` and `bun run typecheck` before submitting.

## License

[Apache 2.0](./LICENSE) © 2026 x402kit contributors
