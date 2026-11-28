export const LEDGER_FILE = 'ledger.json';

const FORBIDDEN = ['/', '\\', '\u0000'];

const isSafeSegment = (value: string): boolean =>
  value !== '' && value !== '.' && value !== '..' && !FORBIDDEN.some((c) => value.includes(c));

export const assertSegment = (label: string, value: string): void => {
  if (!isSafeSegment(value)) {
    throw new Error(`evidence-ledger: invalid ${label} "${value}"`);
  }
};

export const blobPath = (itemId: string, version: number, name: string): string =>
  `items/${itemId}/${String(version)}/${name}`;
