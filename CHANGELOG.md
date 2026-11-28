# Changelog

## 0.1.3 (unreleased)

- Entries loaded from ledger.json are also validated for id (non-empty), sha256 (64 lowercase hex) and links (array of strings); a bad value gives an `evidence-ledger: invalid ...` error instead of a TypeError.

## 0.1.2

- Lockfile regenerated with npm 11 so `npm ci` passes on npm 10 and 11; the minimatch override is scoped by version.

## 0.1.1

- Version must be a positive integer; add never overwrites a blob and re-reads ledger.json first; entries are validated on load and in verify (itemId, name, version); verify reports removed entries; names with a colon or a Windows reserved name are rejected.

## 0.1.0

- Ledger with add, verify, versions; Node fs and File System Access storage.
