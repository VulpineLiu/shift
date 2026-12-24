/** The characters an OCR engine reads a half-rendered CJK stroke as.
 *
 * They sit inside the CJK Unified block, so a range check alone accepts them,
 * but they are radical stubs that almost never appear as text on their own. */
const RADICAL_STUBS = new Set([
  "囗", "宀", "灬", "讠", "丿", "亠", "巛", "殳", "冫", "艹", "亻", "卩", "阝",
  "夂", "夊", "廴", "凵", "匚", "兀", "亍", "彳",
]);

/** Punctuation worth counting as text, alongside ASCII alphanumerics. */
const PUNCTUATION = "。，、；：？！“”‘’（）《》【】—…·．¥℃%";

/**
 * How much of a string looks like text rather than misreads.
 *
 * Small CJK text resampled at different scales comes back wrong in different
 * ways, and the two answers are not equally good. This is the measure that
 * picks between them: a ratio, so it does not depend on how much was read.
 */
export function plausibility(text: string): number {
  const characters = Array.from(text).filter((character) => !/\s/.test(character));
  if (characters.length === 0) return 0;
  let good = 0;
  for (const character of characters) {
    const code = character.codePointAt(0) as number;
    const alphanumeric =
      (code >= 0x30 && code <= 0x39) ||
      (code >= 0x41 && code <= 0x5a) ||
      (code >= 0x61 && code <= 0x7a);
    if (
      alphanumeric ||
      PUNCTUATION.includes(character) ||
      (code >= 0x4e00 && code <= 0x9fff && !RADICAL_STUBS.has(character))
    ) {
      good += 1;
    }
  }
  return good / characters.length;
}

/**
 * The code points where a single space between two of them is an artifact.
 *
 * Hiragana, Katakana and Hangul are deliberately absent: there the space is
 * orthography, and removing it would corrupt the output.
 */
function isIdeographic(code: number): boolean {
  return (
    (code >= 0x3000 && code <= 0x303f) ||
    (code >= 0x3400 && code <= 0x4dbf) ||
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xff00 && code <= 0xffef)
  );
}

/**
 * Drop the spaces an OCR engine inserted between CJK characters.
 *
 * Chinese does not use spaces, so an engine that reads one glyph at a time
 * invents them and `发 票 号 码` is unreadable to paste. Only U+0020 between
 * two ideographic characters is removed: line breaks carry the document
 * structure, a leading or trailing space is the user's, and a space at a CJK
 * boundary with Latin text is correct typography.
 *
 * Neighbours are read from the input, so the result does not depend on
 * decisions already made and cannot cascade.
 */
export function tidyOcrText(text: string): string {
  const characters = Array.from(text);
  let output = "";
  for (let index = 0; index < characters.length; index += 1) {
    const character = characters[index];
    const before = index > 0 ? (characters[index - 1].codePointAt(0) as number) : -1;
    const after =
      index + 1 < characters.length
        ? (characters[index + 1].codePointAt(0) as number)
        : -1;
    if (character === " " && isIdeographic(before) && isIdeographic(after)) continue;
    output += character;
  }
  return output;
}
