// Space kept between a floating menu and its anchor, and between the menu and the edge of the screen
const GAP = 4;
const EDGE = 8;

/**
 * Where a floating menu opens next to its anchor so it is always fully on screen: below when it fits (or below has
 * more room), else above; its height is cut to the room there (it scrolls inside). `anchor`: the anchor's
 * { top, bottom } on screen; `viewportHeight`: window.innerHeight; `maxHeight`: the menu's own limit.
 * Returns { top } or { bottom } (fixed position) and the maxHeight to use.
 */
export function popoverPlacement(anchor, viewportHeight, maxHeight) {
  const roomBelow = viewportHeight - anchor.bottom - GAP - EDGE;
  const roomAbove = anchor.top - GAP - EDGE;
  if (roomBelow >= maxHeight || roomBelow >= roomAbove) {
    return { top: anchor.bottom + GAP, maxHeight: Math.max(0, Math.min(maxHeight, roomBelow)) };
  }
  return { bottom: viewportHeight - anchor.top + GAP, maxHeight: Math.max(0, Math.min(maxHeight, roomAbove)) };
}
