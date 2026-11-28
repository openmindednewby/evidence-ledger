import type { LedgerStorage } from './types';

export interface MemoryStorage extends LedgerStorage {
  remove(path: string): Promise<void>;
}

export const memoryStorage = (): MemoryStorage => {
  const files = new Map<string, Uint8Array>();
  return {
    read: (path): Promise<Uint8Array | null> => Promise.resolve(files.get(path)?.slice() ?? null),
    write: (path, bytes): Promise<void> => {
      files.set(path, bytes.slice());
      return Promise.resolve();
    },
    remove: (path): Promise<void> => {
      files.delete(path);
      return Promise.resolve();
    },
  };
};
