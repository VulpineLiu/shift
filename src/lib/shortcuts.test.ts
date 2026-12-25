import assert from "node:assert/strict";
import { test } from "node:test";

import {
  DEFAULT_SHORTCUTS,
  formatShortcut,
  globalShortcutFromEvent,
  isModifierCode,
  maskToDragShortcut,
  modifierMask,
  shortcutKeyFromCode,
} from "./shortcuts.ts";

const event = (overrides: Partial<Parameters<typeof globalShortcutFromEvent>[0]> = {}) => ({
  code: "Digit2",
  shiftKey: false,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  ...overrides,
});

test("defaults match the documented capture and drag bindings", () => {
  assert.deepEqual(DEFAULT_SHORTCUTS, {
    capture: "shift+control+2",
    record: "shift+control+3",
    fullscreen: "shift+control+4",
    formats: "shift",
    tools: "shift+control",
  });
});

test("labels use symbols on macOS and words elsewhere", () => {
  assert.equal(formatShortcut("shift+control+2", true), "⌃⇧2");
  assert.equal(formatShortcut("shift+control+2", false), "Shift+Ctrl+2");
  assert.equal(formatShortcut("super+shift+a", true), "⇧⌘A");
  assert.equal(formatShortcut("super+shift+a", false), "Shift+Win+A");
  assert.equal(formatShortcut("shift+control", true), "⌃⇧");
  assert.equal(formatShortcut("shift+control", false), "Shift+Ctrl");
  assert.equal(formatShortcut("alt+f5", true), "⌥F5");
});

test("keyboard events become the backend's canonical global shortcut", () => {
  assert.deepEqual(
    globalShortcutFromEvent(event({ shiftKey: true, ctrlKey: true })),
    { ok: true, shortcut: "shift+control+2" },
  );
  assert.deepEqual(
    globalShortcutFromEvent(event({ code: "KeyA", metaKey: true })),
    { ok: true, shortcut: "super+a" },
  );
  assert.deepEqual(
    globalShortcutFromEvent(event({ code: "F5", altKey: true, shiftKey: true })),
    { ok: true, shortcut: "shift+alt+f5" },
  );
});

test("global shortcuts reject shift-only and unknown keys", () => {
  assert.deepEqual(globalShortcutFromEvent(event({ shiftKey: true })), {
    ok: false,
    error: "errShortcutNeedsModifier",
  });
  assert.deepEqual(globalShortcutFromEvent(event({ code: "IntlBackslash", ctrlKey: true })), {
    ok: false,
    error: "errShortcutInvalid",
  });
});

test("drag masks accumulate a modifier-only combination", () => {
  assert.equal(modifierMask({ shiftKey: true, ctrlKey: true, altKey: false }), 3);
  assert.equal(maskToDragShortcut(3), "shift+control");
  assert.equal(maskToDragShortcut(4), "alt");
  assert.equal(maskToDragShortcut(0), "");
  assert.equal(isModifierCode("ShiftLeft"), true);
  assert.equal(isModifierCode("KeyA"), false);
});

test("supported key codes include digits, letters, function keys and numpad keys", () => {
  assert.equal(shortcutKeyFromCode("Digit9"), "9");
  assert.equal(shortcutKeyFromCode("KeyQ"), "q");
  assert.equal(shortcutKeyFromCode("F12"), "f12");
  assert.equal(shortcutKeyFromCode("Numpad5"), "numpad5");
  assert.equal(shortcutKeyFromCode("ArrowUp"), "arrowup");
  assert.equal(shortcutKeyFromCode("IntlBackslash"), null);
});
