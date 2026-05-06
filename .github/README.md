# Repo extraction templates

When the SDK gets extracted to its own public repo (`x402kit/merchant`), copy
the contents of `.github-template/` to `.github/` at the new repo root so
GitHub Actions picks them up.

```bash
# From the new public repo root, after copying the package contents:
cp -r .github-template .github
rm -rf .github-template
```

This directory is excluded from the npm tarball (see `.npmignore`) and only
exists for the future extraction.
