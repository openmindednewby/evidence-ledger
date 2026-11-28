import { assertSegment, LEDGER_FILE } from './paths';
import type { Entry, LedgerStorage } from './types';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;

export const isPositiveInteger = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value > 0;

export const assertVersion = (value: unknown): void => {
  if (!isPositiveInteger(value)) {
    throw new Error(`evidence-ledger: invalid version "${String(value)}"`);
  }
};

const text = (record: Record<string, unknown>, key: string): string => {
  const value = record[key];
  return typeof value === 'string' ? value : '';
};

const SHA256_HEX = /^[0-9a-f]{64}$/;

const assertLinks = (value: unknown): void => {
  if (!Array.isArray(value) || !value.every((link) => typeof link === 'string')) {
    throw new Error('evidence-ledger: invalid links');
  }
};

const assertSha256 = (value: string): void => {
  if (!SHA256_HEX.test(value)) {
    throw new Error(`evidence-ledger: invalid sha256 "${value}"`);
  }
};

const assertId = (value: string): void => {
  if (value === '') {
    throw new Error('evidence-ledger: invalid id ""');
  }
};

export const freezeEntry = (entry: Entry): Entry => Object.freeze({ ...entry, links: Object.freeze([...entry.links]) });

const validateEntry = (raw: unknown): Entry => {
  if (!isRecord(raw)) {
    throw new Error('evidence-ledger: ledger.json entry is not an object');
  }
  assertSegment('itemId', text(raw, 'itemId'));
  assertSegment('name', text(raw, 'name'));
  assertVersion(raw.version);
  assertId(text(raw, 'id'));
  assertSha256(text(raw, 'sha256'));
  assertLinks(raw.links);
  return freezeEntry(raw as unknown as Entry);
};

export const loadEntries = async (storage: LedgerStorage): Promise<Entry[]> => {
  const raw = await storage.read(LEDGER_FILE);
  if (raw === null) {
    return [];
  }
  const parsed: unknown = JSON.parse(new TextDecoder().decode(raw));
  if (!Array.isArray(parsed)) {
    throw new Error('evidence-ledger: ledger.json is not an array');
  }
  return parsed.map(validateEntry);
};
