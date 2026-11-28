import { assertVersion, freezeEntry, loadEntries } from './entries';
import { assertSegment, blobPath, LEDGER_FILE } from './paths';
import { sha256Hex } from './sha256';
import type { AddMeta, Entry, FileInput, LedgerOptions, LedgerStorage, Mismatch, VerifyResult } from './types';

const JSON_INDENT = 2;

const serialise = (entries: readonly Entry[]): Uint8Array =>
  new TextEncoder().encode(JSON.stringify(entries, null, JSON_INDENT));

const versionsOf = (list: readonly Entry[], itemId: string): Entry[] =>
  list.filter((e) => e.itemId === itemId).sort((a, b) => a.version - b.version);

const nextVersion = (list: readonly Entry[], itemId: string): number =>
  versionsOf(list, itemId).reduce((max, e) => Math.max(max, e.version), 0) + 1;

const checkEntry = async (storage: LedgerStorage, entry: Entry): Promise<Mismatch['reason'] | null> => {
  const bytes = await storage.read(blobPath(entry.itemId, entry.version, entry.name));
  if (bytes === null) {
    return 'missing';
  }
  return (await sha256Hex(bytes)) === entry.sha256 ? null : 'hash-mismatch';
};

const buildEntry = async (list: readonly Entry[], file: FileInput, meta: AddMeta, options: LedgerOptions): Promise<Entry> => {
  assertSegment('name', file.name);
  const itemId = meta.itemId ?? (options.newId ?? ((): string => globalThis.crypto.randomUUID()))();
  assertSegment('itemId', itemId);
  const version = meta.version ?? nextVersion(list, itemId);
  assertVersion(version);
  if (versionsOf(list, itemId).some((e) => e.version === version)) {
    throw new Error(`evidence-ledger: version ${String(version)} of ${itemId} already exists`);
  }
  return freezeEntry({
    id: `${itemId}:${String(version)}`,
    itemId,
    name: file.name,
    kind: meta.kind,
    sha256: await sha256Hex(file.bytes),
    addedAt: (options.now ?? ((): Date => new Date()))().toISOString(),
    source: meta.source,
    version,
    links: meta.links ?? [],
  });
};

export class Ledger {
  private queue: Promise<unknown> = Promise.resolve();

  private constructor(
    private readonly storage: LedgerStorage,
    private list: Entry[],
    private readonly options: LedgerOptions,
  ) {}

  static async open(storage: LedgerStorage, options: LedgerOptions = {}): Promise<Ledger> {
    return new Ledger(storage, await loadEntries(storage), options);
  }

  add(file: FileInput, meta: AddMeta): Promise<Entry> {
    const run = this.queue.then(async () => {
      const current = await loadEntries(this.storage);
      const entry = await buildEntry(current, file, meta, this.options);
      const path = blobPath(entry.itemId, entry.version, entry.name);
      if ((await this.storage.read(path)) !== null) {
        throw new Error(`evidence-ledger: blob ${path} already exists`);
      }
      await this.storage.write(path, file.bytes);
      const next = [...current, entry];
      await this.storage.write(LEDGER_FILE, serialise(next));
      this.list = next;
      return entry;
    });
    this.queue = run.catch(() => undefined);
    return run;
  }

  entries(): Entry[] {
    return [...this.list];
  }

  versions(itemId: string): Entry[] {
    return versionsOf(this.list, itemId);
  }

  async verify(): Promise<VerifyResult> {
    const stored = await loadEntries(this.storage);
    const storedIds = new Set(stored.map((e) => e.id));
    const mismatches: Mismatch[] = this.list
      .filter((e) => !storedIds.has(e.id))
      .map((e) => ({ entryId: e.id, itemId: e.itemId, version: e.version, reason: 'entry-removed' }));
    for (const entry of stored) {
      const reason = await checkEntry(this.storage, entry);
      if (reason !== null) {
        mismatches.push({ entryId: entry.id, itemId: entry.itemId, version: entry.version, reason });
      }
    }
    return { ok: mismatches.length === 0, mismatches };
  }
}
