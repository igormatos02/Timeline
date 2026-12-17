import { describe, expect, it } from 'vitest';
import { periodLoadMore } from './periodLoadMore.js';

describe('periodLoadMore', () => {
  it('offers both buttons without a period', () => {
    expect(periodLoadMore({ periodYear: '', periodMonth: '' })).toEqual({ future: true, past: true });
  });

  it('offers none for a chosen year, with or without a month', () => {
    expect(periodLoadMore({ periodYear: '2025', periodMonth: '' })).toEqual({ future: false, past: false });
    expect(periodLoadMore({ periodYear: '2025', periodMonth: '7' })).toEqual({ future: false, past: false });
  });

  it('offers only older years for a month alone', () => {
    expect(periodLoadMore({ periodYear: '', periodMonth: '7' })).toEqual({ future: false, past: true });
  });
});
