import '@testing-library/jest-dom';

// Polyfills for browser environment in tests if needed
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }),
});

const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] || null,
    setItem: (key: string, value: string) => { store[key] = value.toString(); },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { store = {}; }
  };
})();
Object.defineProperty(window, 'localStorage', { value: localStorageMock });

// jsdom has no object URLs: evidence previews and photos (C-15) need them.
if (typeof URL.createObjectURL !== 'function') {
  let objectUrlSeq = 0;
  Object.assign(URL, {
    createObjectURL: () => `blob:jsdom-${++objectUrlSeq}`,
    revokeObjectURL: () => undefined,
  });
}
