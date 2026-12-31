import '@testing-library/jest-dom/vitest';

// Node >=22 ships an experimental global `localStorage` that is undefined unless
// --localstorage-file is passed, which shadows jsdom's Storage. Install a clean
// in-memory Storage for deterministic browser-local tests.
class MemoryStorage implements Storage {
  private data = new Map<string, string>();
  get length(): number {
    return this.data.size;
  }
  clear(): void {
    this.data.clear();
  }
  getItem(key: string): string | null {
    return this.data.has(key) ? (this.data.get(key) as string) : null;
  }
  key(index: number): string | null {
    return Array.from(this.data.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
  setItem(key: string, value: string): void {
    this.data.set(String(key), String(value));
  }
}

const memoryStorage = new MemoryStorage();
for (const target of [globalThis, typeof window !== 'undefined' ? window : null]) {
  if (!target) continue;
  Object.defineProperty(target, 'localStorage', {
    value: memoryStorage,
    configurable: true,
    writable: true,
  });
}
