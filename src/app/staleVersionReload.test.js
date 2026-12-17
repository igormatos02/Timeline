import { describe, expect, it, vi } from 'vitest';
import { reloadOnStaleVersion } from './staleVersionReload.js';

describe('page left open when a new version is published', () => {
  it('opens again once, and never in a loop', () => {
    const target = new EventTarget();
    const stored = new Map();
    const storage = { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value) };
    const reload = vi.fn();
    let time = 1000000;
    reloadOnStaleVersion({ target, storage, reload, now: () => time });
    const fail = () => {
      const event = new Event('vite:preloadError', { cancelable: true });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };

    expect(fail()).toBe(true);
    time += 5000;
    expect(fail()).toBe(false);
    expect(reload).toHaveBeenCalledTimes(1);
    time += 60000;
    expect(fail()).toBe(true);
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it('does not open again when it cannot remember that it did', () => {
    const target = new EventTarget();
    const reload = vi.fn();
    reloadOnStaleVersion({ target, storage: { getItem: () => { throw new Error('blocked'); } }, reload });
    target.dispatchEvent(new Event('vite:preloadError', { cancelable: true }));
    expect(reload).not.toHaveBeenCalled();
  });
});
