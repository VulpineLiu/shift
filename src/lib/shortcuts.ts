import type { Shortcuts } from "../types";

export const DEFAULT_SHORTCUTS: Shortcuts = {
  capture: "shift+control+2",
  record: "shift+control+3",
  fullscreen: "shift+control+4",
  formats: "shift",
  tools: "shift+control",
};

export type ShortcutField = keyof Shortcuts;

export interface ShortcutKeyEvent {
  code: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
}

export type GlobalShortcutResult =
  | { ok: true; shortcut: string }
  | { ok: false; error: "errShortcutNeedsModifier" | "errShortcutInvalid" };

const MODIFIER_CODES = new Set([
  "ShiftLeft",
  "ShiftRight",
  "ControlLeft",
  "ControlRight",
  "AltLeft",
  "AltRight",
  "MetaLeft",
  "MetaRight",
  "OSLeft",
  "OSRight",
]);

const NAMED_KEYS: Record<string, string> = {
  Space: "space",
  Enter: "enter",
  NumpadEnter: "numpadenter",
  Tab: "tab",
  Backspace: "backspace",
  Delete: "delete",
  Insert: "insert",
  Home: "home",
  End: "end",
  PageUp: "pageup",
  PageDown: "pagedown",
  ArrowUp: "arrowup",
  ArrowDown: "arrowdown",
  ArrowLeft: "arrowleft",
  ArrowRight: "arrowright",
  Minus: "minus",
  Equal: "equal",
  BracketLeft: "bracketleft",
  BracketRight: "bracketright",
  Backslash: "backslash",
  Semicolon: "semicolon",
  Quote: "quote",
  Comma: "comma",
  Period: "period",
  Slash: "slash",
  Backquote: "backquote",
  NumpadAdd: "numpadadd",
  NumpadSubtract: "numpadsubtract",
  NumpadMultiply: "numpadmultiply",
  NumpadDivide: "numpaddivide",
  NumpadDecimal: "numpaddecimal",
  NumpadEqual: "numpadequal",
  PrintScreen: "printscreen",
  Pause: "pause",
  NumLock: "numlock",
  CapsLock: "capslock",
  ScrollLock: "scrolllock",
};

export function isModifierCode(code: string): boolean {
  return MODIFIER_CODES.has(code);
}

/** Shift = 1, Control = 2, Alt = 4, matching the native drag bridge. */
export function modifierMask(
  event: Pick<ShortcutKeyEvent, "shiftKey" | "ctrlKey" | "altKey">,
): number {
  return (
    (event.shiftKey ? 1 : 0) |
    (event.ctrlKey ? 2 : 0) |
    (event.altKey ? 4 : 0)
  );
}

export function maskToDragShortcut(mask: number): string {
  const parts: string[] = [];
  if (mask & 1) parts.push("shift");
  if (mask & 2) parts.push("control");
  if (mask & 4) parts.push("alt");
  return parts.join("+");
}

/** Turn a KeyboardEvent code into the key token the Rust hotkey parser accepts. */
export function shortcutKeyFromCode(code: string): string | null {
  const digit = /^Digit([0-9])$/.exec(code);
  if (digit) return digit[1];
  const letter = /^Key([A-Z])$/.exec(code);
  if (letter) return letter[1].toLowerCase();
  const functionKey = /^F([1-9]|1[0-9]|2[0-4])$/.exec(code);
  if (functionKey) return `f${functionKey[1]}`;
  const numpad = /^Numpad([0-9])$/.exec(code);
  if (numpad) return `numpad${numpad[1]}`;
  return NAMED_KEYS[code] ?? null;
}

export function globalShortcutFromEvent(event: ShortcutKeyEvent): GlobalShortcutResult {
  const key = shortcutKeyFromCode(event.code);
  if (!key) return { ok: false, error: "errShortcutInvalid" };
  if (!event.ctrlKey && !event.altKey && !event.metaKey) {
    return { ok: false, error: "errShortcutNeedsModifier" };
  }
  const parts: string[] = [];
  if (event.shiftKey) parts.push("shift");
  if (event.ctrlKey) parts.push("control");
  if (event.altKey) parts.push("alt");
  if (event.metaKey) parts.push("super");
  parts.push(key);
  return { ok: true, shortcut: parts.join("+") };
}

function keyLabel(key: string, isMac: boolean): string {
  if (!key) return "";
  if (/^[0-9]$/.test(key)) return key;
  if (/^[a-z]$/.test(key)) return key.toUpperCase();
  if (/^f([1-9]|1[0-9]|2[0-4])$/.test(key)) return key.toUpperCase();
  if (isMac) {
    const symbols: Record<string, string> = {
      arrowup: "↑",
      arrowdown: "↓",
      arrowleft: "←",
      arrowright: "→",
      enter: "↩",
      numpadenter: "↩",
      tab: "⇥",
      backspace: "⌫",
      delete: "⌦",
      space: "Space",
      pageup: "⇞",
      pagedown: "⇟",
      home: "↖",
      end: "↘",
    };
    if (symbols[key]) return symbols[key];
  }
  const names: Record<string, string> = {
    arrowup: "↑",
    arrowdown: "↓",
    arrowleft: "←",
    arrowright: "→",
    enter: "Enter",
    numpadenter: "Num Enter",
    tab: "Tab",
    backspace: "Backspace",
    delete: "Delete",
    space: "Space",
    pageup: "Page Up",
    pagedown: "Page Down",
    home: "Home",
    end: "End",
    numpadadd: "Num +",
    numpadsubtract: "Num −",
    numpadmultiply: "Num ×",
    numpaddivide: "Num ÷",
    numpaddecimal: "Num .",
    numpadequal: "Num =",
  };
  if (names[key]) return names[key];
  if (/^numpad[0-9]$/.test(key)) return `Num ${key.slice(-1)}`;
  return key
    .replace(/^bracketleft$/, "[")
    .replace(/^bracketright$/, "]")
    .replace(/^backslash$/, "\\")
    .replace(/^semicolon$/, ";")
    .replace(/^quote$/, "'")
    .replace(/^comma$/, ",")
    .replace(/^period$/, ".")
    .replace(/^slash$/, "/")
    .replace(/^backquote$/, "`")
    .replace(/^minus$/, "−")
    .replace(/^equal$/, "=");
}

/** Human-readable label for both global shortcuts and modifier-only drag bindings. */
export function formatShortcut(value: string, isMac: boolean): string {
  const modifiers = new Set<"shift" | "control" | "alt" | "super">();
  let key = "";
  for (const raw of value.split("+")) {
    const token = raw.trim().toLowerCase();
    if (!token) continue;
    if (token === "shift") modifiers.add("shift");
    else if (token === "control" || token === "ctrl") modifiers.add("control");
    else if (token === "alt" || token === "option" || token === "opt") modifiers.add("alt");
    else if (
      token === "super" ||
      token === "meta" ||
      token === "cmd" ||
      token === "command"
    ) {
      modifiers.add("super");
    } else {
      key = token;
    }
  }
  if (isMac) {
    let label = "";
    if (modifiers.has("control")) label += "⌃";
    if (modifiers.has("alt")) label += "⌥";
    if (modifiers.has("shift")) label += "⇧";
    if (modifiers.has("super")) label += "⌘";
    return `${label}${keyLabel(key, true)}`;
  }
  const labels = {
    shift: "Shift",
    control: "Ctrl",
    alt: "Alt",
    super: "Win",
  } as const;
  const parts: string[] = (["shift", "control", "alt", "super"] as const)
    .filter((modifier) => modifiers.has(modifier))
    .map((modifier) => labels[modifier]);
  if (key) parts.push(keyLabel(key, false));
  return parts.join("+");
}
