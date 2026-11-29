// Remembers, per device, which mortgages were already shown the "add property" window
// (so it opens by itself only once; the banner stays until a property is linked).

const KEY = 'blendit.propertyPrompted';

function read(): string[] {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
}

export function wasPrompted(mortgageId: string): boolean {
  return read().includes(mortgageId);
}

export function dismissPropertyPrompt(mortgageId: string): void {
  try {
    const ids = new Set(read());
    ids.add(mortgageId);
    globalThis.localStorage?.setItem(KEY, JSON.stringify([...ids]));
  } catch {
    /* private mode: the window may open again, that's all */
  }
}
