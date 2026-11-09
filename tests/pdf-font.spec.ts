import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import fontkit from "@pdf-lib/fontkit";
import { compactPdfFont } from "../src/pdf-font";

for (const family of ["NotoSansSC", "NotoSerifSC"]) {
  for (const weight of ["Regular", "Bold"]) {
    test(`${family}-${weight} 压缩保留字形轮廓、编号与度量`, () => {
      const bytes = readFileSync(`public/fonts/${family}-${weight}.ttf`);
      const buffer = new Uint8Array(bytes).buffer;
      // 覆盖中文、生僻字、数字、标点及含复合轮廓的拉丁字符。
      const text =
        "你的姓名 相关技术：项目描述：主要工作：龘鑫喆 2026（武汉）铜奖 hello@example.com café Å é ñ ü";
      const compact = compactPdfFont(buffer, text);
      expect(compact.length).toBeLessThan(bytes.length * 0.2);
      const originalFont = fontkit.create(new Uint8Array(buffer));
      const compactFont = fontkit.create(compact);
      for (const char of new Set(text)) {
        const original = originalFont.layout(char, {
          tnum: false,
          liga: false,
        }).glyphs;
        const actual = compactFont.layout(char, {
          tnum: false,
          liga: false,
        }).glyphs;
        expect(actual.map((g) => g.id)).toEqual(original.map((g) => g.id));
        actual.forEach((glyph, i) => {
          expect(glyph.advanceWidth).toBe(original[i].advanceWidth);
          expect(glyph.path.toSVG()).toBe(original[i].path.toSVG());
        });
      }
    });
  }
}
