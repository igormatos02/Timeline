import { useEffect, useSyncExternalStore } from 'react';

// How many event cards are on the page now. The months far from the screen have none (LazyMonthBody).
let count = 0;
let isNotifying = false;
const listeners = new Set();

// Once per batch: a month can add hundreds of cards at the same time
const notify = () => {
  if (isNotifying) return;
  isNotifying = true;
  queueMicrotask(() => {
    isNotifying = false;
    listeners.forEach((listener) => listener());
  });
};

/** Counts one card; the returned function takes it out. */
export function addRenderedCard() {
  count += 1;
  notify();
  return () => {
    count -= 1;
    notify();
  };
}

export const getRenderedCards = () => count;

export function subscribeRenderedCards(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** In a card: counted while it is on the page. */
export const useCountAsRendered = () => useEffect(addRenderedCard, []);

/** The number, kept up to date. */
export const useRenderedCards = () => useSyncExternalStore(subscribeRenderedCards, getRenderedCards, getRenderedCards);
