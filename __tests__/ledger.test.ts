import { Ledger, memoryStorage } from '../src';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const HELLO_SHA256 = '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824';
const fixedNow = (): Date => new Date('2026-11-28T10:00:00.000Z');

const openLedger = async (): Promise<{ ledger: Ledger; storage: ReturnType<typeof memoryStorage> }> => {
  const storage = memoryStorage();
  const ledger = await Ledger.open(storage, { now: fixedNow });
  return { ledger, storage };
};

describe('AC-02 Ledger.add', () => {
  it('with a new file, records sha256, date, source, kind and version 1', async () => {
    const { ledger } = await openLedger();

    const entry = await ledger.add({ name: 'brief.txt', bytes: bytes('hello') }, { kind: 'brief', source: 'drop' });

    expect(entry).toMatchObject({ sha256: HELLO_SHA256, addedAt: '2026-11-28T10:00:00.000Z', source: 'drop', kind: 'brief', version: 1, links: [] });
  });

  it('with a new file, copies the bytes to items/<itemId>/<version>/<name>', async () => {
    const { ledger, storage } = await openLedger();

    const entry = await ledger.add({ name: 'brief.txt', bytes: bytes('hello') }, { kind: 'brief', source: 'drop' });

    expect(await storage.read(`items/${entry.itemId}/1/brief.txt`)).toEqual(bytes('hello'));
  });

  it('with an existing itemId and no version, adds the next version', async () => {
    const { ledger } = await openLedger();
    const first = await ledger.add({ name: 'a.txt', bytes: bytes('one') }, { kind: 'page', source: 'script' });

    const second = await ledger.add({ name: 'a.txt', bytes: bytes('two') }, { kind: 'page', source: 'sync', itemId: first.itemId });

    expect(ledger.versions(first.itemId).map((e) => e.version)).toEqual([1, 2]);
    expect(second.version).toBe(2);
  });

  it('with links, stores them on the entry', async () => {
    const { ledger } = await openLedger();

    const entry = await ledger.add({ name: 'a.txt', bytes: bytes('x') }, { kind: 'page', source: 'script', links: ['https://pages.example/p/abc'] });

    expect(entry.links).toEqual(['https://pages.example/p/abc']);
  });

  it('with a version that already exists for the item, rejects and changes nothing', async () => {
    const { ledger, storage } = await openLedger();
    const first = await ledger.add({ name: 'a.txt', bytes: bytes('one') }, { kind: 'page', source: 'script' });
    const before = await storage.read('ledger.json');

    const attempt = ledger.add({ name: 'a.txt', bytes: bytes('two') }, { kind: 'page', source: 'script', itemId: first.itemId, version: 1 });

    await expect(attempt).rejects.toThrow(/already exists/);
    expect(await storage.read('ledger.json')).toEqual(before);
  });

  it('with a name that escapes the item folder, rejects', async () => {
    const { ledger } = await openLedger();

    const attempt = ledger.add({ name: '../ledger.json', bytes: bytes('x') }, { kind: 'page', source: 'script' });

    await expect(attempt).rejects.toThrow(/invalid name/);
  });

  it('after a second add, the first entry is unchanged in ledger.json', async () => {
    const { ledger, storage } = await openLedger();
    const first = await ledger.add({ name: 'a.txt', bytes: bytes('one') }, { kind: 'page', source: 'script' });

    await ledger.add({ name: 'b.txt', bytes: bytes('two') }, { kind: 'page', source: 'script' });

    const stored = JSON.parse(new TextDecoder().decode(await storage.read('ledger.json'))) as unknown[];
    expect(stored[0]).toEqual(first);
    expect(stored).toHaveLength(2);
  });

  it('exposes no way to change or remove an entry', async () => {
    const { ledger } = await openLedger();

    const surface = Object.getOwnPropertyNames(Object.getPrototypeOf(ledger) as object).sort();

    expect(surface).toEqual(['add', 'constructor', 'entries', 'verify', 'versions']);
  });

  it('with a returned entry mutated by the caller, the ledger entry is unchanged', async () => {
    const { ledger } = await openLedger();
    const entry = await ledger.add({ name: 'a.txt', bytes: bytes('x') }, { kind: 'page', source: 'script' });

    expect(() => { (entry as { sha256: string }).sha256 = 'tampered'; }).toThrow();
    expect(ledger.entries()[0]?.sha256).not.toBe('tampered');
  });

  it('when reopened over the same storage, returns the stored entries', async () => {
    const { ledger, storage } = await openLedger();
    await ledger.add({ name: 'a.txt', bytes: bytes('x') }, { kind: 'page', source: 'script' });

    const reopened = await Ledger.open(storage);

    expect(reopened.entries()).toEqual(ledger.entries());
  });
});

describe('AC-03 Ledger.verify', () => {
  it('with untouched files, returns ok and no mismatches', async () => {
    const { ledger } = await openLedger();
    await ledger.add({ name: 'a.txt', bytes: bytes('x') }, { kind: 'page', source: 'script' });

    const result = await ledger.verify();

    expect(result).toEqual({ ok: true, mismatches: [] });
  });

  it('when a file changes on disk, reports a hash mismatch on that item', async () => {
    const { ledger, storage } = await openLedger();
    const entry = await ledger.add({ name: 'a.txt', bytes: bytes('x') }, { kind: 'page', source: 'script' });
    await storage.write(`items/${entry.itemId}/1/a.txt`, bytes('changed'));

    const result = await ledger.verify();

    expect(result.ok).toBe(false);
    expect(result.mismatches).toEqual([{ entryId: entry.id, itemId: entry.itemId, version: 1, reason: 'hash-mismatch' }]);
  });

  it('when a file is missing on disk, reports it as missing', async () => {
    const { ledger, storage } = await openLedger();
    const entry = await ledger.add({ name: 'a.txt', bytes: bytes('x') }, { kind: 'page', source: 'script' });
    await storage.remove(`items/${entry.itemId}/1/a.txt`);

    const result = await ledger.verify();

    expect(result.mismatches).toEqual([{ entryId: entry.id, itemId: entry.itemId, version: 1, reason: 'missing' }]);
  });

  it('with two items and one changed, flags only the changed item', async () => {
    const { ledger, storage } = await openLedger();
    await ledger.add({ name: 'a.txt', bytes: bytes('a') }, { kind: 'page', source: 'script' });
    const bad = await ledger.add({ name: 'b.txt', bytes: bytes('b') }, { kind: 'page', source: 'script' });
    await storage.write(`items/${bad.itemId}/1/b.txt`, bytes('B'));

    const result = await ledger.verify();

    expect(result.mismatches.map((m) => m.itemId)).toEqual([bad.itemId]);
  });

  it('with an older version changed, flags that version and not the newer one', async () => {
    const { ledger, storage } = await openLedger();
    const v1 = await ledger.add({ name: 'a.txt', bytes: bytes('one') }, { kind: 'page', source: 'script' });
    await ledger.add({ name: 'a.txt', bytes: bytes('two') }, { kind: 'page', source: 'script', itemId: v1.itemId });
    await storage.write(`items/${v1.itemId}/1/a.txt`, bytes('edited'));

    const result = await ledger.verify();

    expect(result.mismatches.map((m) => m.version)).toEqual([1]);
  });
});
