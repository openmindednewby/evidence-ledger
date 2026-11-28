import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { LedgerStorage } from '../types';

const isMissing = (error: unknown): boolean => (error as NodeJS.ErrnoException).code === 'ENOENT';

export const nodeFsStorage = (root: string): LedgerStorage => ({
  read: async (path): Promise<Uint8Array | null> => {
    try {
      return new Uint8Array(await readFile(join(root, path)));
    } catch (error) {
      if (isMissing(error)) {
        return null;
      }
      throw error;
    }
  },
  write: async (path, bytes): Promise<void> => {
    const target = join(root, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes);
  },
});
