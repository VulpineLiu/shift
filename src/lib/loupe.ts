/** Side of the magnified box, in viewport pixels. */
export const LOUPE_SIZE = 120;
/** Side of the source region magnified into it. */
export const LOUPE_SOURCE = 30;
/** Clearance between the cursor and the box. */
export const LOUPE_GAP = 16;
/** Margin the box keeps from the screen edge when it flips to the other side. */
const EDGE = 2;

/**
 * Where the magnifier box goes, given the cursor.
 *
 * It sits down and to the right of the cursor — the side that is not already
 * carrying the selection — and steps to the other side when that one would run
 * off the screen.
 */
export function loupePlacement(
  x: number,
  y: number,
  viewportWidth: number,
  viewportHeight: number,
) {
  const right = x + LOUPE_GAP + LOUPE_SIZE + EDGE <= viewportWidth;
  const down = y + LOUPE_GAP + LOUPE_SIZE + EDGE <= viewportHeight;
  return {
    left: Math.max(
      EDGE,
      Math.min(
        right ? x + LOUPE_GAP : x - LOUPE_GAP - LOUPE_SIZE,
        Math.max(EDGE, viewportWidth - LOUPE_SIZE - EDGE),
      ),
    ),
    top: Math.max(
      EDGE,
      Math.min(
        down ? y + LOUPE_GAP : y - LOUPE_GAP - LOUPE_SIZE,
        Math.max(EDGE, viewportHeight - LOUPE_SIZE - EDGE),
      ),
    ),
  };
}

/**
 * Which pixel of the frozen frame the cursor is over.
 *
 * The frame is drawn stretched to the viewport, so the ratio is measured from the
 * two sizes rather than taken from a scale factor: a monitor's scale factor is
 * wrong wherever the window is not exactly one monitor.
 *
 * Both the magnifier and the colour readout map through this, so they cannot
 * disagree about which pixel is being looked at.
 */
export function framePixel(
  x: number,
  y: number,
  frameWidth: number,
  frameHeight: number,
  viewportWidth: number,
  viewportHeight: number,
) {
  return {
    x: Math.min(
      Math.round(x * (frameWidth / Math.max(1, viewportWidth))),
      Math.max(0, frameWidth - 1),
    ),
    y: Math.min(
      Math.round(y * (frameHeight / Math.max(1, viewportHeight))),
      Math.max(0, frameHeight - 1),
    ),
  };
}
