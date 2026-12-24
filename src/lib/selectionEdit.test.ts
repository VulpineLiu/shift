import assert from "node:assert/strict";
import { test } from "node:test";

import {
  cursorAt,
  gripAt,
  gestureBox,
  gripCursor,
  insideBox,
  moveBox,
  pressAction,
  resizeBox,
  type Box,
} from "./selectionEdit.ts";

const BOX: Box = { left: 100, top: 200, width: 400, height: 300 };

test("every grip is found where it is drawn", () => {
  assert.equal(gripAt(100, 200, BOX), "nw");
  assert.equal(gripAt(500, 200, BOX), "ne");
  assert.equal(gripAt(100, 500, BOX), "sw");
  assert.equal(gripAt(500, 500, BOX), "se");
  assert.equal(gripAt(300, 200, BOX), "n");
  assert.equal(gripAt(300, 500, BOX), "s");
  assert.equal(gripAt(100, 350, BOX), "w");
  assert.equal(gripAt(500, 350, BOX), "e");
});

test("the middle of a selection is not a grip", () => {
  // It is the part you drag to move the box.
  assert.equal(gripAt(300, 350, BOX), null);
  assert.ok(insideBox(300, 350, BOX));
});

test("a grip still counts within a few pixels of the edge", () => {
  // Aimed by eye on a screenshot of a screenshot; a two-pixel target is unusable.
  assert.equal(gripAt(104, 197, BOX), "nw");
  assert.equal(gripAt(497, 503, BOX), "se");
});

test("a corner wins where an edge would also match", () => {
  // Without this, a diagonal drag near a corner resizes one axis only.
  assert.equal(gripAt(102, 202, BOX), "nw");
});

test("dragging the west edge widens without moving the east", () => {
  const resized = resizeBox(BOX, "w", -50, 0);
  assert.equal(resized.left, 50);
  assert.equal(resized.width, 450);
  assert.equal(resized.top, BOX.top, "the vertical edges are untouched");
  assert.equal(resized.height, BOX.height);
});

test("dragging a corner moves both of its axes", () => {
  const resized = resizeBox(BOX, "se", 30, 20);
  assert.equal(resized.width, 430);
  assert.equal(resized.height, 320);
  assert.equal(resized.left, BOX.left, "the opposite corner stays put");
  assert.equal(resized.top, BOX.top);
});

test("dragging past the opposite edge flips instead of going negative", () => {
  // The west edge dragged 600 px right crosses the east edge at 500, so the box
  // comes out the other way round: left is the east edge, and the width is the
  // distance between them rather than a negative number.
  const flipped = resizeBox(BOX, "w", 600, 0);
  assert.ok(flipped.width > 0, "a negative width cannot be drawn");
  assert.equal(flipped.left, 500);
  assert.equal(flipped.width, 200);
  assert.equal(flipped.height, BOX.height, "only the dragged axis changes");
});

test("moving keeps the size and stays on screen", () => {
  const moved = moveBox(BOX, 25, -40, 1600, 900);
  assert.deepEqual({ ...moved }, { left: 125, top: 160, width: 400, height: 300 });
  const clamped = moveBox(BOX, -500, -500, 1600, 900);
  assert.deepEqual({ left: clamped.left, top: clamped.top }, { left: 0, top: 0 });
  assert.equal(clamped.width, BOX.width, "moving never resizes");
});

test("each grip announces the cursor it will use", () => {
  assert.equal(gripCursor("n"), "ns-resize");
  assert.equal(gripCursor("e"), "ew-resize");
  assert.equal(gripCursor("se"), "nwse-resize");
  assert.equal(gripCursor("ne"), "nesw-resize");
  assert.equal(gripCursor(null), "crosshair");
});

test("pressing an edge resizes and pressing the middle moves", () => {
  // BOX is left=100, top=200, width=400, height=300: right edge is x=500.
  assert.deepEqual(pressAction(500, 350, BOX), { kind: "resize", grip: "e" });
  assert.deepEqual(pressAction(300, 200, BOX), { kind: "resize", grip: "n" });
  assert.deepEqual(pressAction(500, 200, BOX), { kind: "resize", grip: "ne" });
  assert.deepEqual(pressAction(300, 350, BOX), { kind: "move" });
  assert.deepEqual(pressAction(50, 50, BOX), { kind: "new" });
  assert.deepEqual(pressAction(50, 50, null), { kind: "new" });
});

test("a collapsed or tiny selection draws a new box instead of resizing", () => {
  const tiny: Box = { left: 200, top: 200, width: 3, height: 3 };
  assert.deepEqual(pressAction(200, 200, tiny), { kind: "new" });
});

test("the resting cursor matches the action a press would take", () => {
  assert.equal(cursorAt(500, 350, BOX), "ew-resize");
  assert.equal(cursorAt(300, 350, BOX), "move");
  assert.equal(cursorAt(50, 50, BOX), "crosshair");
  assert.equal(cursorAt(50, 50, null), "crosshair");
});

test("a move gesture lands on the pointer-up position without compounding", () => {
  const g = { kind: "move", origin: { x: 300, y: 350 }, box: BOX } as const;
  assert.deepEqual(gestureBox(g, 320, 360, 1600, 900), { ...BOX, left: 120, top: 210 });
  assert.deepEqual(gestureBox(g, 340, 380, 1600, 900), { ...BOX, left: 140, top: 230 });
});

test("a resize gesture only moves its own grip", () => {
  const g = { kind: "resize", grip: "e", origin: { x: 500, y: 350 }, box: BOX } as const;
  assert.deepEqual(gestureBox(g, 550, 420, 1600, 900), { ...BOX, width: 450 });
});
