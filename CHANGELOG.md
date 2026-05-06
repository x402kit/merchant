# Changelog

All notable changes to `@x402kit/merchant` are documented here. Follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and uses
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] — 2026-05-06

### Added

Initial public release.

- `createMerchant(config)` factory exposing `issueChallenge` / `verifyPayment` /
  `nonces` per the x402 protocol (HTTP 402 + `X-PAYMENT` header).
- Pluggable `NonceStore` interface with bundled `createInMemoryNonceStore`.
  Drop in Redis / SQL implementations for multi-process deployments.
- On-chain verification via viem: parses ERC-20 `Transfer` event from the
  paid tx receipt, ensures `value ≥ amount`, returns the payer address.
- `strictVerify` toggle — skip on-chain check for demos.
- Pluggable `rpcUrls` per chain id with bundled defaults for Base Sepolia
  (84532) and Polygon Amoy (80002).
- `paymentRequired(opts)` middleware adapters for Hono and Express.
- Subpath imports: `@x402kit/merchant/hono`, `@x402kit/merchant/express`,
  `@x402kit/merchant/nonce-store`.

### Verified failure modes

`malformed_x_payment` · `nonce_expired_or_unknown` · `nonce_resource_mismatch` ·
`nonce_chain_mismatch` · `tx_not_found` · `tx_failed` · `no_matching_transfer` ·
`unsupported_chain`

### Notes

- Chain-agnostic: any EVM chain can be configured by passing its RPC URL via
  `rpcUrls`. Built-in defaults exist for the two we test against.
- Framework-agnostic core; Hono / Express adapters are optional subpath
  imports so applications using neither don't pull them in.
- ESM only.
