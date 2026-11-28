import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Ledger } from '../src';
import { fileSystemAccessStorage } from '../src/browser';
import type { DirectoryHandleLike, FileHandleLike } from '../src/browser';
import { nodeFsStorage } from '../src/node';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);

const notFound = (): Error => Object.assign(new Error('missing'), { name: 'NotFoundError' });

const fakeDirectory = (): DirectoryHandleLike => {
  const files = new Map<string, Uint8Array>();
  const dirAt = (prefix: string): DirectoryHandleLike => ({
    getDirectoryHandle: (name, options) => {
      const known = [...files.keys()].some((k) => k.startsWith(`${prefix}${name}/`));
      return options?.create === true || known ? Promise.resolve(dirAt(`${prefix}${name}/`)) : Promise.reject(notFound());
    },
    getFileHandle: (name, options) => {
      const key = `${prefix}${name}`;
      if (!files.has(key) && options?.create !== true) {
        return Promise.reject(notFound());
      }
      const handle: FileHandleLike = {
        getFile: () => Promise.resolve({ arrayBuffer: () => Promise.resolve((files.get(key) ?? new Uint8Array()).slice().buffer) }),
        createWritable: () => {
          let pending: Uint8Array = new Uint8Array();
          return Promise.resolve({
            write: (data: Uint8Array) => {
              pending = data;
              return Promise.resolve();
            },
            close: () => {
              files.set(key, pending);
              return Promise.resolve();
            },
          });
        },
      };
      return Promise.resolve(handle);
    },
  });
  return dirAt('');
};

describe('nodeFsStorage', () => {
  const dir = mkdtempSync(join(tmpdir(), 'evidence-ledger-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('with a path never written, reads null', async () => {
    const storage = nodeFsStorage(dir);

    const result = await storage.read('nothing/here.txt');

    expect(result).toBeNull();
  });

  it('with a ledger over a real folder, detects a changed file', async () => {
    const storage = nodeFsStorage(dir);
    const ledger = await Ledger.open(storage);
    const entry = await ledger.add({ name: 'a.txt', bytes: bytes('x') }, { kind: 'page', source: 'script' });
    await storage.write(`items/${entry.itemId}/1/a.txt`, bytes('y'));

    const result = await ledger.verify();

    expect(result.mismatches.map((m) => m.reason)).toEqual(['hash-mismatch']);
  });

  it('with a read error other than not found, rethrows it', async () => {
    const storage = nodeFsStorage(dir);

    const attempt = storage.read('items');

    await expect(attempt).rejects.toThrow();
  });
});

describe('fileSystemAccessStorage', () => {
  it('with a path never written, reads null', async () => {
    const storage = fileSystemAccessStorage(fakeDirectory());

    const result = await storage.read('items/a/1/x.txt');

    expect(result).toBeNull();
  });

  it('with a written file, reads the same bytes back', async () => {
    const storage = fileSystemAccessStorage(fakeDirectory());
    await storage.write('items/a/1/x.txt', bytes('hi'));

    const result = await storage.read('items/a/1/x.txt');

    expect(result).toEqual(bytes('hi'));
  });

  it('with a ledger over the handle, detects a changed file', async () => {
    const storage = fileSystemAccessStorage(fakeDirectory());
    const ledger = await Ledger.open(storage);
    const entry = await ledger.add({ name: 'a.txt', bytes: bytes('x') }, { kind: 'page', source: 'drop' });
    await storage.write(`items/${entry.itemId}/1/a.txt`, bytes('y'));

    const result = await ledger.verify();

    expect(result.ok).toBe(false);
  });

  it('with an error that is not a missing file, rethrows it', async () => {
    const broken: DirectoryHandleLike = {
      getDirectoryHandle: () => Promise.reject(new Error('denied')),
      getFileHandle: () => Promise.reject(new Error('denied')),
    };

    const attempt = fileSystemAccessStorage(broken).read('a/b.txt');

    await expect(attempt).rejects.toThrow('denied');
  });
});
