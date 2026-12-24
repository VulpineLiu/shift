import assert from "node:assert/strict";
import { test } from "node:test";

import { framePixel, loupePlacement, LOUPE_SIZE } from "./loupe.ts";

const VIEWPORT = { width: 1600, height: 900 };

test("the box sits down and to the right of the cursor", () => {
  assert.deepEqual(loupePlacement(400, 300, VIEWPORT.width, VIEWPORT.height), {
    left: 416,
    top: 316,
  });
});

test("the box steps left near the right edge", () => {
  // Asserted against the gap the other side uses, not merely "on screen": a
  // placement that clamped instead of flipping would also satisfy that, and would
  // put the box under the cursor it is describing.
  const cursor = VIEWPORT.width - 20;
  const placed = loupePlacement(cursor, 300, VIEWPORT.width, VIEWPORT.height);
  assert.equal(placed.left, cursor - 16 - LOUPE_SIZE);
  assert.ok(placed.left + LOUPE_SIZE <= VIEWPORT.width, "the box must stay on screen");
});

test("the box steps up near the bottom edge", () => {
  const cursor = VIEWPORT.height - 20;
  const placed = loupePlacement(400, cursor, VIEWPORT.width, VIEWPORT.height);
  assert.equal(placed.top, cursor - 16 - LOUPE_SIZE);
  assert.ok(placed.top + LOUPE_SIZE <= VIEWPORT.height);
});

test("a viewport too small for the box is clamped rather than negative", () => {
  // The box may overlap the cursor here, but it must not land off the top-left.
  const placed = loupePlacement(0, 0, 100, 80);
  assert.ok(placed.left >= 0 && placed.top >= 0);
});

test("the pixel under the cursor is mapped from the frame, not assumed", () => {
  // A 2x frame drawn into the viewport: the cursor's frame pixel is twice its
  // viewport position, which is what makes the magnifier and the colour readout
  // agree on what is being looked at.
  assert.deepEqual(framePixel(100, 50, 2000, 1000, 1000, 500), { x: 200, y: 100 });
});

test("the mapped pixel is clamped inside the frame", () => {
  const edge = framePixel(1000, 500, 1000, 500, 1000, 500);
  assert.deepEqual(edge, { x: 999, y: 499 });
});
