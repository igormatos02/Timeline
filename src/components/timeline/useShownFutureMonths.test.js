import { createElement, useState } from 'react';
import { renderToString } from 'react-dom/server';
import { expect, it } from 'vitest';
import { useShownFutureMonths } from './useShownFutureMonths.js';

it('keeps the loaded months in the same timeline and starts again in another one', () => {
  const seen = [];
  function Probe() {
    const [step, setStep] = useState(0);
    const timelineId = step < 2 ? 'balance' : step < 3 ? 'wallet' : 'balance';
    const [months, setMonths] = useShownFutureMonths(timelineId);
    seen[step] = months;
    if (step === 0) setMonths(12);
    if (step < 3) setStep(step + 1);
    return null;
  }
  renderToString(createElement(Probe));
  expect(seen).toEqual([0, 12, 0, 0]);
});
