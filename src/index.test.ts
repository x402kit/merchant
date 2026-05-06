import { describe, expect, test } from "bun:test";
import type { Address } from "viem";
import { createMerchant, createInMemoryNonceStore } from "./index";

const RECEIVER = "0x1111111111111111111111111111111111111111" as Address;
const TOKEN = "0x2222222222222222222222222222222222222222" as Address;
const FAKE_TX = ("0x" + "ab".repeat(32)) as `0x${string}`;

describe("createMerchant — issueChallenge", () => {
  test("returns 402 with x402-shaped body", async () => {
    const m = createMerchant({ receiver: RECEIVER });
    const challenge = await m.issueChallenge({
      resourceId: "article-1",
      chainId: 84532,
      token: TOKEN,
      amount: 100_000n,
      symbol: "USDC",
    });
    expect(challenge.status).toBe(402);
    expect(challenge.body.scheme).toBe("exact");
    expect(challenge.body.receiver).toBe(RECEIVER);
    expect(challenge.body.token).toBe(TOKEN);
    expect(challenge.body.amount).toBe("100000");
    expect(challenge.body.symbol).toBe("USDC");
    expect(challenge.body.nonce).toMatch(/^[0-9a-f]{32}$/);
    expect(challenge.headers["X-Payment-Nonce"]).toBe(challenge.body.nonce);
  });

  test("accepts amount as string or bigint", async () => {
    const m = createMerchant({ receiver: RECEIVER });
    const a = await m.issueChallenge({
      resourceId: "r",
      chainId: 84532,
      token: TOKEN,
      amount: "12345",
    });
    const b = await m.issueChallenge({
      resourceId: "r",
      chainId: 84532,
      token: TOKEN,
      amount: 12345n,
    });
    expect(a.body.amount).toBe("12345");
    expect(b.body.amount).toBe("12345");
  });

  test("each call produces a unique nonce", async () => {
    const m = createMerchant({ receiver: RECEIVER });
    const seen = new Set<string>();
    for (let i = 0; i < 20; i++) {
      const c = await m.issueChallenge({
        resourceId: "x",
        chainId: 84532,
        token: TOKEN,
        amount: 1n,
      });
      seen.add(c.body.nonce);
    }
    expect(seen.size).toBe(20);
  });

  test("explicit per-call receiver overrides config", async () => {
    const m = createMerchant({ receiver: RECEIVER });
    const other = "0x9999999999999999999999999999999999999999" as Address;
    const c = await m.issueChallenge({
      resourceId: "r",
      chainId: 84532,
      receiver: other,
      token: TOKEN,
      amount: 1n,
    });
    expect(c.body.receiver).toBe(other);
  });
});

describe("createMerchant — verifyPayment (non-strict)", () => {
  test("verifies a valid X-PAYMENT after challenge", async () => {
    const m = createMerchant({ receiver: RECEIVER, strictVerify: false });
    const challenge = await m.issueChallenge({
      resourceId: "a",
      chainId: 84532,
      token: TOKEN,
      amount: 1n,
    });
    const result = await m.verifyPayment({
      resourceId: "a",
      chainId: 84532,
      xPaymentHeader: `${challenge.body.nonce}:${FAKE_TX}`,
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.txHash).toBe(FAKE_TX);
      expect(result.challenge.amount).toBe("1");
    }
  });

  test("rejects malformed X-PAYMENT", async () => {
    const m = createMerchant({ receiver: RECEIVER, strictVerify: false });
    const r1 = await m.verifyPayment({
      resourceId: "a",
      chainId: 84532,
      xPaymentHeader: "garbage",
    });
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.reason).toBe("malformed_x_payment");

    const r2 = await m.verifyPayment({
      resourceId: "a",
      chainId: 84532,
      xPaymentHeader: "abc:not-hex",
    });
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.reason).toBe("malformed_x_payment");
  });

  test("rejects unknown / expired nonce", async () => {
    const m = createMerchant({ receiver: RECEIVER, strictVerify: false });
    const r = await m.verifyPayment({
      resourceId: "a",
      chainId: 84532,
      xPaymentHeader: `00000000000000000000000000000000:${FAKE_TX}`,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("nonce_expired_or_unknown");
  });

  test("rejects nonce reuse (consume on success)", async () => {
    const m = createMerchant({ receiver: RECEIVER, strictVerify: false });
    const challenge = await m.issueChallenge({
      resourceId: "a",
      chainId: 84532,
      token: TOKEN,
      amount: 1n,
    });
    const xp = `${challenge.body.nonce}:${FAKE_TX}`;
    const first = await m.verifyPayment({
      resourceId: "a",
      chainId: 84532,
      xPaymentHeader: xp,
    });
    expect(first.ok).toBe(true);
    const second = await m.verifyPayment({
      resourceId: "a",
      chainId: 84532,
      xPaymentHeader: xp,
    });
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.reason).toBe("nonce_expired_or_unknown");
  });

  test("rejects nonce used for a different resource", async () => {
    const m = createMerchant({ receiver: RECEIVER, strictVerify: false });
    const challenge = await m.issueChallenge({
      resourceId: "a",
      chainId: 84532,
      token: TOKEN,
      amount: 1n,
    });
    const r = await m.verifyPayment({
      resourceId: "b",
      chainId: 84532,
      xPaymentHeader: `${challenge.body.nonce}:${FAKE_TX}`,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("nonce_resource_mismatch");
  });

  test("rejects nonce used on a different chain", async () => {
    const m = createMerchant({ receiver: RECEIVER, strictVerify: false });
    const challenge = await m.issueChallenge({
      resourceId: "a",
      chainId: 84532,
      token: TOKEN,
      amount: 1n,
    });
    const r = await m.verifyPayment({
      resourceId: "a",
      chainId: 80002,
      xPaymentHeader: `${challenge.body.nonce}:${FAKE_TX}`,
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("nonce_chain_mismatch");
  });
});

describe("createMerchant — pluggable nonce store", () => {
  test("custom store receives put/get/consume calls", async () => {
    const inner = createInMemoryNonceStore();
    const calls: string[] = [];
    const tracked = {
      put: (e: Parameters<typeof inner.put>[0]) => {
        calls.push("put");
        return inner.put(e);
      },
      get: (n: string) => {
        calls.push("get");
        return inner.get(n);
      },
      consume: (n: string) => {
        calls.push("consume");
        return inner.consume(n);
      },
    };
    const m = createMerchant({
      receiver: RECEIVER,
      nonceStore: tracked,
      strictVerify: false,
    });
    const c = await m.issueChallenge({
      resourceId: "r",
      chainId: 84532,
      token: TOKEN,
      amount: 1n,
    });
    await m.verifyPayment({
      resourceId: "r",
      chainId: 84532,
      xPaymentHeader: `${c.body.nonce}:${FAKE_TX}`,
    });
    expect(calls).toEqual(["put", "get", "consume"]);
  });
});
