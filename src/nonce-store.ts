import type { NonceEntry, NonceStore } from "./types.js";

/**
 * Default in-memory nonce store. Single-process; replace with a Redis or SQL
 * implementation for multi-instance deployments.
 *
 * Garbage-collects expired entries on every access — fine for the moderate
 * volumes a single merchant process handles. For very high throughput, run
 * a periodic GC instead.
 */
export function createInMemoryNonceStore(): NonceStore {
  const map = new Map<string, NonceEntry>();

  function gc(): void {
    const now = Date.now();
    for (const [n, e] of map) {
      if (e.expiresAt <= now) map.delete(n);
    }
  }

  return {
    put(entry: NonceEntry): void {
      gc();
      map.set(entry.nonce, entry);
    },
    get(nonce: string): NonceEntry | null {
      gc();
      return map.get(nonce) ?? null;
    },
    consume(nonce: string): NonceEntry | null {
      gc();
      const entry = map.get(nonce);
      if (!entry) return null;
      map.delete(nonce);
      return entry;
    },
  };
}

export function generateNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}
