import { describe, expect, it } from 'vitest';
import { popoverPlacement } from './popoverPlacement.js';

describe('floating menu placement', () => {
  it('opens below the anchor when the menu fits there', () => {
    expect(popoverPlacement({ top: 100, bottom: 120 }, 900, 320)).toEqual({ top: 124, maxHeight: 320 });
  });

  it('opens above the anchor near the bottom of the screen', () => {
    expect(popoverPlacement({ top: 820, bottom: 840 }, 900, 320)).toEqual({ bottom: 84, maxHeight: 320 });
  });

  it('is cut to the room left (it scrolls inside) when neither side has enough', () => {
    expect(popoverPlacement({ top: 150, bottom: 170 }, 400, 320)).toEqual({ top: 174, maxHeight: 218 });
    expect(popoverPlacement({ top: 250, bottom: 270 }, 400, 320)).toEqual({ bottom: 154, maxHeight: 238 });
  });
});
