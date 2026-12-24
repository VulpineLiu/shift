/** The eight grips around a selection, in the order they are drawn.
 *
 * Each one moves the corner or edge nearest to it, which is what makes the
 * difference between `nw` and `n` matter: a grip that only resizes from one
 * corner cannot widen a selection without also moving its opposite side. */
export type Grip = "n" | "s" | "e" | "w" | "nw" | "ne" | "sw" | "se";

/** A selection as the overlay holds it: two opposite corners, unnormalised. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** How far from a pointer a grip has to be to count as grabbed.
 *
 * Wider than the grip itself, because the pointer is aimed by eye and a two-pixel
 * target on a screenshot of a screenshot is unusable. */
export const GRIP_SLOP = 10;

/** Which grip is under a pointer, or null when it is over the middle.
 *
 * Corners are tested before edges so the corner wins where the two overlap;
 * without that order a diagonal drag near a corner would resize one axis only. */
export function gripAt(x: number, y: number, box: Box, slop = GRIP_SLOP): Grip | null {
  const nearX = (edge: number) => Math.abs(x - edge) <= slop;
  const nearY = (edge: number) => Math.abs(y - edge) <= slop;
  const left = box.left;
  const right = box.left + box.width;
  const top = box.top;
  const bottom = box.top + box.height;
  const horizontal = nearX(left) || nearX(right);
  const vertical = nearY(top) || nearY(bottom);
  if (vertical && horizontal) {
    if (nearY(top) && nearX(left)) return "nw";
    if (nearY(top) && nearX(right)) return "ne";
    if (nearY(bottom) && nearX(left)) return "sw";
    if (nearY(bottom) && nearX(right)) return "se";
  }
  // Only on an edge, and between the corners: the corners already returned above.
  if (nearY(top) && x > left + slop && x < right - slop) return "n";
  if (nearY(bottom) && x > left + slop && x < right - slop) return "s";
  if (nearX(left) && y > top + slop && y < bottom - slop) return "w";
  if (nearX(right) && y > top + slop && y < bottom - slop) return "e";
  return null;
}

/** True when the pointer is inside the selection, i.e. a press there moves it. */
export function insideBox(x: number, y: number, box: Box): boolean {
  return (
    x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height
  );
}

/** The box after a grip has been dragged by a delta.
 *
 * A grip on the left or top edge moves that edge and leaves the opposite one
 * alone, so dragging the west edge widens or narrows without moving the east.
 * The result is normalised, because dragging past the opposite edge has to flip
 * the box rather than produce a negative size the drawing code cannot show. */
export function resizeBox(box: Box, grip: Grip, dx: number, dy: number): Box {
  let left = box.left;
  let top = box.top;
  let right = box.left + box.width;
  let bottom = box.top + box.height;
  if (grip.includes("w")) left += dx;
  if (grip.includes("e")) right += dx;
  if (grip.includes("n")) top += dy;
  if (grip.includes("s")) bottom += dy;
  return {
    left: Math.min(left, right),
    top: Math.min(top, bottom),
    width: Math.abs(right - left),
    height: Math.abs(bottom - top),
  };
}

/** The box after the whole selection has been moved, keeping its size.
 *
 * Clamped to the viewport: a selection dragged off the edge could not be grabbed
 * back, and the user would have to start the capture again. */
export function moveBox(
  box: Box,
  dx: number,
  dy: number,
  viewportWidth: number,
  viewportHeight: number,
): Box {
  const left = Math.min(Math.max(0, box.left + dx), Math.max(0, viewportWidth - box.width));
  const top = Math.min(Math.max(0, box.top + dy), Math.max(0, viewportHeight - box.height));
  return { ...box, left, top };
}

/** The cursor a grip should show, so the affordance is visible before clicking. */
export function gripCursor(grip: Grip | null): string {
  switch (grip) {
    case "n":
    case "s":
      return "ns-resize";
    case "e":
    case "w":
      return "ew-resize";
    case "nw":
    case "se":
      return "nwse-resize";
    case "ne":
    case "sw":
      return "nesw-resize";
    default:
      return "crosshair";
  }
}

/** What a left press at (x, y) should do to the box on screen.
 *
 * Decided by coordinates alone, never by which DOM element received the event:
 * the grips, the border and the size chip all sit above the stage, so filtering
 * on `event.target === stage` throws away every press on a handle or an edge. */
export type PressAction =
  | { kind: "resize"; grip: Grip }
  | { kind: "move" }
  | { kind: "new" };

/** Smallest box side that can still be edited as a box rather than redrawn. */
export const MIN_EDIT_SIZE = 8;

export function pressAction(x: number, y: number, box: Box | null): PressAction {
  if (box && box.width >= MIN_EDIT_SIZE && box.height >= MIN_EDIT_SIZE) {
    const grip = gripAt(x, y, box);
    if (grip) return { kind: "resize", grip };
    if (insideBox(x, y, box)) return { kind: "move" };
  }
  return { kind: "new" };
}

/** Cursor for a resting pointer over a box (or the empty stage). */
export function cursorAt(x: number, y: number, box: Box | null): string {
  const action = pressAction(x, y, box);
  if (action.kind === "resize") return gripCursor(action.grip);
  if (action.kind === "move") return "move";
  return "crosshair";
}

export interface Point {
  x: number;
  y: number;
}

/** One pointer gesture on the overlay. */
export type Gesture =
  | { kind: "new"; origin: Point }
  | { kind: "move"; origin: Point; box: Box }
  | { kind: "resize"; grip: Grip; origin: Point; box: Box };

/** The box a gesture produces when the pointer reaches (x, y).
 *
 * Shared by `pointermove` and `pointerup`: browsers coalesce pointer moves, so
 * applying only moves leaves a resize a few pixels short of where the button
 * was released. Editing deltas always run from `gesture.box` at press time so
 * they never compound. */
export function gestureBox(
  gesture: Gesture,
  x: number,
  y: number,
  viewportWidth: number,
  viewportHeight: number,
): Box {
  if (gesture.kind === "new") {
    const left = Math.min(gesture.origin.x, x);
    const top = Math.min(gesture.origin.y, y);
    return {
      left,
      top,
      width: Math.abs(x - gesture.origin.x),
      height: Math.abs(y - gesture.origin.y),
    };
  }
  if (gesture.kind === "resize") {
    return resizeBox(gesture.box, gesture.grip, x - gesture.origin.x, y - gesture.origin.y);
  }
  return moveBox(gesture.box, x - gesture.origin.x, y - gesture.origin.y, viewportWidth, viewportHeight);
}
