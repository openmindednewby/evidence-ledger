# @dloizides/evidence-ledger

Append-only ledger of evidence files. Each file is copied into the ledger folder and one entry records its sha256, date, source, kind and version. Entries are never changed or removed. `verify()` reports every file whose bytes changed or went missing.

```ts
import { Ledger } from '@dloizides/evidence-ledger';
import { nodeFsStorage } from '@dloizides/evidence-ledger/node';

const ledger = await Ledger.open(nodeFsStorage('/path/to/engagement'));
const entry = await ledger.add({ name: 'brief.pdf', bytes }, { kind: 'brief', source: 'drop' });
await ledger.add({ name: 'brief.pdf', bytes: next }, { itemId: entry.itemId, kind: 'brief', source: 'sync' });
ledger.versions(entry.itemId);
await ledger.verify();
```

Files: `ledger.json` (array of entries) and `items/<itemId>/<version>/<name>`.

Browser: `fileSystemAccessStorage(directoryHandle)` from `@dloizides/evidence-ledger/browser`.
Tests: `memoryStorage()` from the main entry.
