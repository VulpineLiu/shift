import assert from "node:assert/strict";
import { test } from "node:test";

import { plausibility, tidyOcrText } from "./ocrText.ts";

test("a run of characters read one by one is joined back up", () => {
  assert.equal(tidyOcrText("发 票 号 码"), "发票号码");
});

test("the boundary with Latin text keeps its space", () => {
  // Chinese typography puts a space between the two scripts, and the engine does
  // not insert spaces inside a digit run, so a long number only arrives whole.
  assert.equal(tidyOcrText("发 票 号 码 24502000000018234567"), "发票号码 24502000000018234567");
  assert.equal(tidyOcrText("hello 世 界, 测 试"), "hello 世界, 测试");
  // A space beside something that is not ideographic survives: `:` is punctuation.
  assert.equal(tidyOcrText("正 则 : 0X800706F4"), "正则 : 0X800706F4");
});

test("a space at either end of the text is the user's", () => {
  assert.equal(tidyOcrText(" 发 票 "), " 发票 ");
});

test("line breaks carry the document structure and are left alone", () => {
  assert.equal(tidyOcrText("第 一行\n第 二 行"), "第一行\n第二行");
});

test("Japanese and Korean keep the spaces that mean something", () => {
  // Those spaces are orthography, not an artifact, so removing them would corrupt
  // the reading rather than tidy it.
  assert.equal(tidyOcrText("ひ ら が な テ ス ト"), "ひ ら が な テ ス ト");
  assert.equal(tidyOcrText("한 국 어 テ ス ト"), "한 국 어 テ ス ト");
});

test("a misread radical scores below readable text", () => {
  const readable = plausibility("服务器两倍高清放机报价咨询表");
  const misread = plausibility("囗宀灬讠丿亠00应00");
  assert.ok(readable > misread, `${readable} should beat ${misread}`);
});

test("nothing read scores nothing, rather than dividing by zero", () => {
  assert.equal(plausibility("   \n "), 0);
  assert.equal(plausibility(""), 0);
});
