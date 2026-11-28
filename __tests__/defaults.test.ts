import { Ledger, memoryStorage } from '../src';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe('Ledger.open', () => {
  it('with a ledger.json that is not an array, rejects', async () => {
    const storage = memoryStorage();
    await storage.write('ledger.json', bytes('{"a":1}'));

    const opening = Ledger.open(storage);

    await expect(opening).rejects.toThrow('ledger.json is not an array');
  });
});

describe('Ledger.add defaults', () => {
  it('with no options and no itemId, generates a uuid item id and a current date', async () => {
    const ledger = await Ledger.open(memoryStorage());

    const entry = await ledger.add({ name: 'a.txt', bytes: bytes('x') }, { kind: 'brief', source: 'drop' });

    expect(entry.itemId).toMatch(UUID_PATTERN);
    expect(Number.isNaN(Date.parse(entry.addedAt))).toBe(false);
  });

  it('with a newId option and no itemId, uses the generated id', async () => {
    const ledger = await Ledger.open(memoryStorage(), { newId: () => 'item-7' });

    const entry = await ledger.add({ name: 'a.txt', bytes: bytes('x') }, { kind: 'brief', source: 'drop' });

    expect(entry.itemId).toBe('item-7');
  });
});
