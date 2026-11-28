import { Ledger, memoryStorage } from '../src';
import { sha256Hex } from '../src/sha256';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const ABC_SHA256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const EMPTY_SHA256 = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

const ledgerJson = (entries: unknown[]): Uint8Array => bytes(JSON.stringify(entries));

const goodEntry = {
  id: 'i1:1', itemId: 'i1', name: 'a.txt', kind: 'k', sha256: EMPTY_SHA256, addedAt: '2026-11-28T10:00:00.000Z', source: 's', version: 1, links: [],
};

describe('sha256Hex', () => {
  it('with the bytes of abc, returns the FIPS 180 known vector', async () => {
    const result = await sha256Hex(bytes('abc'));

    expect(result).toBe(ABC_SHA256);
  });

  it('with no bytes, returns the empty-input known vector', async () => {
    const result = await sha256Hex(new Uint8Array());

    expect(result).toBe(EMPTY_SHA256);
  });
});

describe('Ledger.add version', () => {
  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('with version %p, rejects and writes nothing', async (version) => {
    const storage = memoryStorage();
    const ledger = await Ledger.open(storage);

    const attempt = ledger.add({ name: 'a.txt', bytes: bytes('x') }, { kind: 'k', source: 's', itemId: 'i1', version });

    await expect(attempt).rejects.toThrow(/invalid version/);
    expect(await storage.read('ledger.json')).toBeNull();
  });
});

describe('Ledger.add blob safety', () => {
  it('with a blob already at the target path, rejects and leaves the blob and ledger untouched', async () => {
    const storage = memoryStorage();
    const ledger = await Ledger.open(storage);
    await storage.write('items/i1/1/a.txt', bytes('original'));

    const attempt = ledger.add({ name: 'a.txt', bytes: bytes('new') }, { kind: 'k', source: 's', itemId: 'i1' });

    await expect(attempt).rejects.toThrow(/already exists/);
    expect(await storage.read('items/i1/1/a.txt')).toEqual(bytes('original'));
    expect(await storage.read('ledger.json')).toBeNull();
  });

  it('with two ledgers open over one storage, the second add takes the next version and keeps the first entry', async () => {
    const storage = memoryStorage();
    const one = await Ledger.open(storage);
    const two = await Ledger.open(storage);
    await one.add({ name: 'a.txt', bytes: bytes('one') }, { kind: 'k', source: 's', itemId: 'i1' });

    const second = await two.add({ name: 'a.txt', bytes: bytes('two') }, { kind: 'k', source: 's', itemId: 'i1' });

    expect(second.version).toBe(2);
    expect(two.entries().map((e) => e.version)).toEqual([1, 2]);
    expect(await storage.read('items/i1/1/a.txt')).toEqual(bytes('one'));
  });
});

describe('Ledger.open entry validation', () => {
  it.each([
    ['an itemId that escapes', { ...goodEntry, itemId: '../x' }],
    ['a name with a separator', { ...goodEntry, name: 'a/b.txt' }],
    ['a zero version', { ...goodEntry, version: 0 }],
    ['a fractional version', { ...goodEntry, version: 1.5 }],
    ['a non-string name', { ...goodEntry, name: 7 }],
    ['a non-object entry', 'text'],
    ['a null entry', null],
    ['no links', { ...goodEntry, links: undefined }],
    ['links that are not an array', { ...goodEntry, links: 'i2' }],
    ['a link that is not a string', { ...goodEntry, links: [7] }],
    ['no sha256', { ...goodEntry, sha256: undefined }],
    ['an uppercase sha256', { ...goodEntry, sha256: EMPTY_SHA256.toUpperCase() }],
    ['a short sha256', { ...goodEntry, sha256: 'abc' }],
    ['no id', { ...goodEntry, id: undefined }],
    ['an empty id', { ...goodEntry, id: '' }],
  ])('with %s in ledger.json, rejects with the ledger error', async (_label, entry) => {
    const storage = memoryStorage();
    await storage.write('ledger.json', ledgerJson([entry]));

    const attempt = Ledger.open(storage);

    await expect(attempt).rejects.toThrow(/evidence-ledger/);
  });

  it('with a ledger.json that is not an array, rejects', async () => {
    const storage = memoryStorage();
    await storage.write('ledger.json', bytes('{}'));

    const attempt = Ledger.open(storage);

    await expect(attempt).rejects.toThrow(/not an array/);
  });

  it('with a valid stored entry, opens it', async () => {
    const storage = memoryStorage();
    await storage.write('ledger.json', ledgerJson([goodEntry]));

    const ledger = await Ledger.open(storage);

    expect(ledger.entries()).toEqual([goodEntry]);
  });
});

describe('Ledger.verify entry validation', () => {
  it('when ledger.json gains an unsafe entry after open, rejects', async () => {
    const storage = memoryStorage();
    const ledger = await Ledger.open(storage);
    await storage.write('ledger.json', ledgerJson([{ ...goodEntry, itemId: '../x' }]));

    const attempt = ledger.verify();

    await expect(attempt).rejects.toThrow(/invalid itemId/);
  });

  it('when ledger.json loses an entry after open, reports it as removed', async () => {
    const storage = memoryStorage();
    const ledger = await Ledger.open(storage);
    const entry = await ledger.add({ name: 'a.txt', bytes: bytes('x') }, { kind: 'k', source: 's' });
    await storage.write('ledger.json', ledgerJson([]));

    const result = await ledger.verify();

    expect(result).toEqual({ ok: false, mismatches: [{ entryId: entry.id, itemId: entry.itemId, version: 1, reason: 'entry-removed' }] });
  });

  it('when ledger.json is deleted after open, reports every entry as removed', async () => {
    const storage = memoryStorage();
    const ledger = await Ledger.open(storage);
    await ledger.add({ name: 'a.txt', bytes: bytes('x') }, { kind: 'k', source: 's' });
    await storage.remove('ledger.json');

    const result = await ledger.verify();

    expect(result.mismatches.map((m) => m.reason)).toEqual(['entry-removed']);
  });
});

describe('assertSegment', () => {
  it.each(['a:b', 'C:', 'CON', 'con', 'NUL.txt', 'com1', 'LPT9.log', 'aux.tar.gz'])('with name %p, rejects', async (name) => {
    const ledger = await Ledger.open(memoryStorage());

    const attempt = ledger.add({ name, bytes: bytes('x') }, { kind: 'k', source: 's' });

    await expect(attempt).rejects.toThrow(/invalid name/);
  });

  it.each(['console.txt', 'com10.txt', 'a.b.txt', 'nul-1'])('with name %p, accepts', async (name) => {
    const ledger = await Ledger.open(memoryStorage());

    const entry = await ledger.add({ name, bytes: bytes('x') }, { kind: 'k', source: 's' });

    expect(entry.name).toBe(name);
  });
});
