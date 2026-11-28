import type { LedgerStorage } from '../types';

export interface WritableLike {
  write(data: Uint8Array): Promise<void>;
  close(): Promise<void>;
}

export interface FileHandleLike {
  getFile(): Promise<{ arrayBuffer(): Promise<ArrayBuffer> }>;
  createWritable(): Promise<WritableLike>;
}

export interface DirectoryHandleLike {
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirectoryHandleLike>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileHandleLike>;
}

const isNotFound = (error: unknown): boolean => (error as { name?: string }).name === 'NotFoundError';

const walk = async (root: DirectoryHandleLike, folders: string[], create: boolean): Promise<DirectoryHandleLike> => {
  let dir = root;
  for (const folder of folders) {
    dir = await dir.getDirectoryHandle(folder, { create });
  }
  return dir;
};

const splitPath = (path: string): { folders: string[]; file: string } => {
  const parts = path.split('/');
  return { folders: parts.slice(0, -1), file: parts[parts.length - 1] ?? '' };
};

export const fileSystemAccessStorage = (root: DirectoryHandleLike): LedgerStorage => ({
  read: async (path): Promise<Uint8Array | null> => {
    const { folders, file } = splitPath(path);
    try {
      const handle = await (await walk(root, folders, false)).getFileHandle(file);
      return new Uint8Array(await (await handle.getFile()).arrayBuffer());
    } catch (error) {
      if (isNotFound(error)) {
        return null;
      }
      throw error;
    }
  },
  write: async (path, bytes): Promise<void> => {
    const { folders, file } = splitPath(path);
    const handle = await (await walk(root, folders, true)).getFileHandle(file, { create: true });
    const writable = await handle.createWritable();
    await writable.write(bytes);
    await writable.close();
  },
});
