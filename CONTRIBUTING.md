# Contributing to `@x402kit/merchant`

Thanks for your interest. Issues and pull requests are welcome.

## Quick start

```bash
git clone https://github.com/x402kit/merchant.git
cd merchant
bun install
bun test
bun run typecheck
```

## Tests

`bun test` runs the unit tests in `src/**/*.test.ts`. New features should land with tests covering both the success path and at least one failure mode.

## Code style

- TypeScript strict mode (`tsc --noEmit` must pass)
- ESM only — keep `.js` extension on relative imports per Node ESM conventions
- Prefer pure functions; reserve classes for stateful pools (see `ChainClientPool`)
- Comments explain *why*, not *what*. Don't restate what well-named identifiers already say.

## Versioning

[Semantic Versioning 2.0](https://semver.org/spec/v2.0.0.html). Pre-`1.0.0`:

- `0.x.0` — additive features and additive breaks (with CHANGELOG entry)
- `0.x.y` — patches and bugfixes

After `1.0.0`, breaking changes are major-version bumps only.

## Pull requests

1. Fork → branch from `main`
2. Add / update tests
3. Update `CHANGELOG.md` under `## [Unreleased]`
4. Open a PR with a description of *why* the change exists, not just *what* changed

## Reporting security issues

For security-relevant issues, please email security@x402kit.dev rather than opening a public issue.

## License

By contributing you agree that your contributions are licensed under the
[Apache License 2.0](./LICENSE) (the project's license).
