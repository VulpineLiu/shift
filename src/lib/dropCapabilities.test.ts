import assert from "node:assert/strict";
import { test } from "node:test";

import {
  actionCanServe,
  dragPathsKnown,
  convertible,
  dropEffectFor,
  kindFromPath,
  ocrCanRead,
  rowDropEffectFor,
} from "./dropCapabilities.ts";

test("the classifier matches the backend's kind tables", () => {
  assert.equal(kindFromPath("C:\\Users\\me\\photo.HEIC"), "image");
  assert.equal(kindFromPath("/tmp/clip.mp4"), "video");
  assert.equal(kindFromPath("/tmp/voice.m4a"), "audio");
  assert.equal(kindFromPath("/tmp/report.pdf"), "pdf");
  assert.equal(kindFromPath("/tmp/notes.pages"), "document");
  assert.equal(kindFromPath("/tmp/deck.key"), "presentation");
  assert.equal(kindFromPath("/tmp/sheet.numbers"), "spreadsheet");
  assert.equal(kindFromPath("/tmp/archive.zip"), "other");
  assert.equal(kindFromPath("README"), "other");
});

test("only images reach OCR", () => {
  assert.ok(ocrCanRead(["/tmp/a.png", "C:\\tmp\\b.jpg"]));
  assert.ok(!ocrCanRead(["/tmp/a.pdf"]));
  // One unreadable file in a batch spends the button for the whole batch.
  assert.ok(!ocrCanRead(["/tmp/a.png", "/tmp/b.txt"]));
  assert.ok(!ocrCanRead([]));
});

test("a source with no conversion target spends convert", () => {
  assert.ok(convertible(["/tmp/report.pdf"]));
  assert.ok(!convertible(["/tmp/deck.key"]));
  assert.ok(!convertible(["/tmp/archive.zip"]));
  // A file that cannot convert spends the button for a mixed batch too.
  assert.ok(!convertible(["/tmp/deck.key", "/tmp/a.png"]));
});

test("the tool ring serves any file", () => {
  for (const paths of [["/tmp/a.png"], ["/tmp/x.zip"], ["/tmp/deck.key"], []]) {
    assert.ok(actionCanServe("tools", paths));
  }
});

test("an unknown payload is not a refusal", () => {
  // Spending every button because a drag reported no paths would disable a gesture
  // that does work, so "nothing known yet" leaves all three candidates lit.
  for (const action of ["formats", "tools", "ocr"] as const) {
    assert.ok(actionCanServe(action, null));
    assert.ok(actionCanServe(action, []));
  }
});

test("a PDF converts but never reaches the OCR button", () => {
  assert.ok(actionCanServe("formats", ["/tmp/report.pdf"]));
  assert.ok(actionCanServe("tools", ["/tmp/report.pdf"]));
  assert.ok(!actionCanServe("ocr", ["/tmp/report.pdf"]));
});

test("the drag cursor refuses a button that cannot serve the files", () => {
  assert.equal(dropEffectFor("ocr", ["/tmp/report.pdf"]), "none");
  assert.equal(dropEffectFor("formats", ["/tmp/report.pdf"]), "copy");
  assert.equal(dropEffectFor("tools", ["/tmp/report.pdf"]), "copy");
  assert.equal(dropEffectFor("formats", ["/tmp/deck.key"]), "none");
  assert.equal(dropEffectFor("ocr", ["/tmp/a.png"]), "copy");
  // Nothing under the pointer is not a drop target either.
  assert.equal(dropEffectFor(null, ["/tmp/report.pdf"]), "none");
  // A payload that is not known yet is not a refusal.
  assert.equal(dropEffectFor("ocr", null), "copy");
});

test("a Recent row is welcome between buttons and refused only by a spent one", () => {
  assert.equal(rowDropEffectFor(null, ["/tmp/report.pdf"]), "copy");
  assert.equal(rowDropEffectFor("ocr", ["/tmp/report.pdf"]), "none");
  assert.equal(rowDropEffectFor("formats", ["/tmp/report.pdf"]), "copy");
  assert.equal(rowDropEffectFor("tools", ["/tmp/report.pdf"]), "copy");
  // A payload that is not known yet is not a refusal.
  assert.equal(rowDropEffectFor("ocr", null), "copy");
});

test("a Recent row keeps its own path when the native channel reports none", () => {
  // macOS reports the page's own drag through the native channel too, with an empty
  // file list: overwriting the row with `[]` spent nothing and lit all three buttons.
  const row = ["/Users/me/files/report.pdf"];
  assert.deepEqual(dragPathsKnown(row, []), row);
  assert.ok(!actionCanServe("ocr", dragPathsKnown(row, [])));
  assert.ok(actionCanServe("formats", dragPathsKnown(row, [])));
  // A file from the file manager is the authority, in whichever order it arrives.
  assert.deepEqual(dragPathsKnown(row, ["/tmp/photo.png"]), ["/tmp/photo.png"]);
  // Nothing known and nothing reported stays unknown, which spends nothing.
  assert.equal(dragPathsKnown(null, []), null);
});
