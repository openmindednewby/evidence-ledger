import { assertSegment, blobPath, LEDGER_FILE } from './paths';
import { sha256Hex } from './sha256';
import type { AddMeta, Entry, FileInput, LedgerOptions, LedgerStorage, Mismatch, VerifyResult } from './types';

const JSON_INDENT = 2;

const freezeEntry = (entry: Entry): Entry => Object.freeze({ ...entry, links: Object.freeze([...entry.links]) });

const parseEntries = (raw: Uint8Array | null): Entry[] => {
  if (raw === null) {
    return [];
  }
  const parsed: unknown = JSON.parse(new TextDecoder().decode(raw));
  if (!Array.isArray(parsed)) {
    throw new Error('evidence-ledger: ledger.json is not an array');
  }
  return (parsed as Entry[]).map(freezeEntry);
};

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
    const list = parseEntries(await storage.read(LEDGER_FILE));
    return new Ledger(storage, list, options);
  }

  add(file: FileInput, meta: AddMeta): Promise<Entry> {
    const run = this.queue.then(async () => {
      const entry = await buildEntry(this.list, file, meta, this.options);
      await this.storage.write(blobPath(entry.itemId, entry.version, entry.name), file.bytes);
      const next = [...this.list, entry];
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
    const mismatches: Mismatch[] = [];
    for (const entry of this.list) {
      const reason = await checkEntry(this.storage, entry);
      if (reason !== null) {
        mismatches.push({ entryId: entry.id, itemId: entry.itemId, version: entry.version, reason });
      }
    }
    return { ok: mismatches.length === 0, mismatches };
  }
}
