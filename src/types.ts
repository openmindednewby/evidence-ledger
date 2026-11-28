export interface LedgerStorage {
  read(path: string): Promise<Uint8Array | null>;
  write(path: string, bytes: Uint8Array): Promise<void>;
}

export interface Entry {
  readonly id: string;
  readonly itemId: string;
  readonly name: string;
  readonly kind: string;
  readonly sha256: string;
  readonly addedAt: string;
  readonly source: string;
  readonly version: number;
  readonly links: readonly string[];
}

export interface FileInput {
  name: string;
  bytes: Uint8Array;
}

export interface AddMeta {
  kind: string;
  source: string;
  itemId?: string;
  version?: number;
  links?: string[];
}

export interface LedgerOptions {
  now?: () => Date;
  newId?: () => string;
}

export type MismatchReason = 'hash-mismatch' | 'missing' | 'entry-removed';

export interface Mismatch {
  entryId: string;
  itemId: string;
  version: number;
  reason: MismatchReason;
}

export interface VerifyResult {
  ok: boolean;
  mismatches: Mismatch[];
}
