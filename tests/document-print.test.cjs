const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../src/components/print/documentPrint.ts"), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021 },
}).outputText;
const exportsForTest = {};
vm.runInNewContext(compiled, { exports: exportsForTest });
const { calculatePrintLayout, DEFAULT_PRINT_SETTINGS, findPageBreaks, PX_PER_MM } = exportsForTest;

test("complete content fits A4 in either orientation with adjustable margins and size", () => {
  for (const orientation of ["portrait", "landscape"]) {
    for (const margin of [0, 5, 8, 40]) {
      for (const scalePercent of [10, 50, 100]) {
        for (const height of [400, 1202, 10000, 10000000]) {
          const settings = { ...DEFAULT_PRINT_SETTINGS, orientation, scalePercent, margins: { top: margin, right: margin, bottom: margin, left: margin } };
          const layout = calculatePrintLayout(850, height, settings);
          assert.equal(layout.pages, 1);
          assert.ok(850 * layout.scale <= layout.contentWidth + 0.0001);
          assert.ok(height * layout.scale <= layout.contentHeight + 0.0001);
          assert.ok(Math.abs(layout.contentWidth + 2 * margin * PX_PER_MM - layout.pageWidth) < 0.0001);
          assert.ok(Math.abs(layout.contentHeight + 2 * margin * PX_PER_MM - layout.pageHeight) < 0.0001);
        }
      }
    }
  }
});

test("multi-page output keeps width and covers every part of a long document", () => {
  const layout = calculatePrintLayout(850, 4500, { ...DEFAULT_PRINT_SETTINGS, mode: "flow" });
  assert.ok(layout.pages > 1);
  const lines = Array.from({ length: 100 }, (_, index) => ({ top: index * 40, bottom: index * 40 + 20 }));
  const cuts = findPageBreaks(4500, layout.contentHeight / layout.scale, lines);
  assert.equal(cuts[0], 0);
  assert.equal(cuts[cuts.length - 1], 4500);
  for (let index = 1; index < cuts.length; index++) {
    assert.ok(cuts[index] > cuts[index - 1]);
    assert.ok(cuts[index] - cuts[index - 1] <= layout.contentHeight / layout.scale + 0.0001);
  }
  for (const cut of cuts.slice(1, -1)) assert.ok(!lines.some((line) => line.top < cut && line.bottom > cut));
});

test("overlapping lines from multiple columns are never cut in half", () => {
  const lines = Array.from({ length: 99 }, (_, index) => ({ top: index * 10, bottom: index * 10 + 20 }));
  assert.throws(() => findPageBreaks(1000, 300, lines), /Textblock/);
  const cuts = findPageBreaks(1100, 1002, lines);
  for (const cut of cuts.slice(1, -1)) assert.ok(!lines.some((line) => line.top < cut && line.bottom > cut));
});

test("a page cut moves into whitespace instead of clipping a signature line", () => {
  const lines = [{ top: 280, bottom: 310 }, { top: 590, bottom: 610 }];
  const cuts = findPageBreaks(800, 300, lines);
  assert.equal(cuts[1], 280);
  for (const cut of cuts.slice(1, -1)) assert.ok(!lines.some((line) => line.top < cut && line.bottom > cut));
});
