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

export const freezeEntry = (entry: Entry): Entry => Object.freeze({ ...entry, links: Object.freeze([...entry.links]) });

const validateEntry = (raw: unknown): Entry => {
  if (!isRecord(raw)) {
    throw new Error('evidence-ledger: ledger.json entry is not an object');
  }
  assertSegment('itemId', text(raw, 'itemId'));
  assertSegment('name', text(raw, 'name'));
  assertVersion(raw.version);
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
