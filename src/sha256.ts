const HEX_RADIX = 16;
const HEX_WIDTH = 2;

export const sha256Hex = async (bytes: Uint8Array): Promise<string> => {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest), (b) => b.toString(HEX_RADIX).padStart(HEX_WIDTH, '0')).join('');
};
