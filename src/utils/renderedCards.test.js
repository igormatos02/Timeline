import { expect, it, vi } from 'vitest';
import { addRenderedCard, getRenderedCards, subscribeRenderedCards } from './renderedCards.js';

it('counts the cards on the page and tells it once per batch', async () => {
  const listener = vi.fn();
  const unsubscribe = subscribeRenderedCards(listener);

  const removals = Array.from({ length: 300 }, addRenderedCard);
  await Promise.resolve();
  expect(getRenderedCards()).toBe(300);
  expect(listener).toHaveBeenCalledTimes(1);

  removals.slice(0, 100).forEach((remove) => remove());
  await Promise.resolve();
  expect(getRenderedCards()).toBe(200);
  expect(listener).toHaveBeenCalledTimes(2);

  unsubscribe();
  removals.slice(100).forEach((remove) => remove());
  await Promise.resolve();
  expect(getRenderedCards()).toBe(0);
  expect(listener).toHaveBeenCalledTimes(2);
});
