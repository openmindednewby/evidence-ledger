export const LEDGER_FILE = 'ledger.json';

const FORBIDDEN = ['/', '\\', ':', '\u0000'];
const RESERVED_WINDOWS_NAME = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;

const isSafeSegment = (value: string): boolean =>
  value !== '' && value !== '.' && value !== '..' && !FORBIDDEN.some((c) => value.includes(c)) && !RESERVED_WINDOWS_NAME.test(value);

export const assertSegment = (label: string, value: string): void => {
  if (!isSafeSegment(value)) {
    throw new Error(`evidence-ledger: invalid ${label} "${value}"`);
  }
};

export const blobPath = (itemId: string, version: number, name: string): string =>
  `items/${itemId}/${String(version)}/${name}`;
