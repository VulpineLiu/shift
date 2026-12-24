import assert from "node:assert/strict";
import { test } from "node:test";

import { scalesFor, targetSize } from "./ocr.ts";

test("a selection is read at both scales", () => {
  // Small text is where the two scales disagree, and a second pass here costs
  // tens of milliseconds.
  assert.deepEqual(scalesFor(600, 60), [2, 3]);
});

test("a whole document page is read once", () => {
  // The radial ring reads every page of a PDF in a loop, so a second pass there
  // would double a job that can run for minutes. Its text is already large
  // enough that the two scales rarely disagree.
  assert.deepEqual(scalesFor(1800, 2546), [2]);
  assert.deepEqual(scalesFor(1920, 1080), [2]);
});

test("the white border around a selection is part of the canvas", () => {
  // A glyph touching the edge of a selection is clipped without it.
  assert.deepEqual(targetSize(100, 50, 2), { width: 232, height: 132 });
});

test("an upscale that would not fit is skipped rather than shrunk", () => {
  // The caller reads a missing target as "no second opinion" and keeps the
  // reading it already has, so this must not return a smaller canvas.
  assert.equal(targetSize(3840, 2160, 3), null);
  assert.equal(targetSize(3840, 2160, 2), null);
  // The ceiling is on the output, so a quarter-screen selection at 1440p still
  // gets its second pass: this is the case the extra scale was added for.
  assert.deepEqual(targetSize(2560, 1440, 2), { width: 5152, height: 2912 });
});
