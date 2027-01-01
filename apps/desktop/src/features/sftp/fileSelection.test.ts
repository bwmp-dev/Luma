import { assert, test } from "vitest";
import { emptySelection, moveFocus, selectFile, visibleSelection } from "./fileSelection";

const rows = ["a", "b", "c", "d"];

test("Shift selection follows the original file across changed sort positions", () => {
  const first = selectFile(emptySelection, rows, 1);
  for (const order of [["new", ...rows], [...rows].reverse(), ["d", "a", "b", "c"]]) {
    const b = order.indexOf("b");
    const d = order.indexOf("d");
    const next = selectFile(first, order, d, { extend: true });
    assert.deepEqual([...next.paths], order.slice(Math.min(b, d), Math.max(b, d) + 1));
    assert.equal(next.anchor, "b");
    const back = selectFile(next, order, b, { extend: true });
    assert.deepEqual([...back.paths], ["b"]);
  }
});

test("a removed selection cannot come back when an entry is recreated", () => {
  const first = selectFile(emptySelection, rows, 0);
  const second = selectFile(first, rows, 3, { toggle: true });
  const kept = visibleSelection(second, new Set(["a", "c"]));
  assert.deepEqual([...first.paths], ["a"]);
  assert.deepEqual([...second.paths], ["a", "d"]);
  assert.deepEqual([...kept.paths], ["a"]);
  assert.equal(kept.anchor, null);
  assert.equal(visibleSelection(kept, new Set(rows)), kept);
  const next = selectFile(kept, rows, 1, { extend: true });
  assert.deepEqual([...next.paths], ["b"]);
});

test("filtering keeps only matching paths even in large directories", () => {
  const all = Array.from({ length: 1003 }, (_, i) => "item-" + i);
  const selection = { paths: new Set(all), anchor: "item-1001" };
  assert.equal(visibleSelection(selection, new Set(all)), selection);
  const first = visibleSelection(selection, new Set(all.slice(0, 1000)));
  assert.equal(first.paths.size, 1000);
  assert.equal(first.anchor, null);
  assert.equal(first.paths.has("item-1001"), false);
  assert.equal(visibleSelection(first, new Set(all.slice(1000))).paths.size, 0);
});

test("keyboard Shift can start on a focused unselected row", () => {
  const range = selectFile(emptySelection, rows, 0, { extend: true, from: 2 });
  assert.equal(range.anchor, "c");
  assert.deepEqual([...range.paths], ["a", "b", "c"]);
  const toggled = selectFile(range, rows, 1, { toggle: true });
  assert.deepEqual([...toggled.paths], ["a", "c"]);
  assert.equal(selectFile(toggled, rows, 8), toggled);
});

test("focus movement stays within the current rows and leaves unrelated keys alone", () => {
  for (const n of [1, 2, 3, 1000]) {
    for (let i = 0; i < n; i++) {
      assert.equal(moveFocus("ArrowUp", i, n), Math.max(0, i - 1));
      assert.equal(moveFocus("ArrowDown", i, n), Math.min(i + 1, n - 1));
      assert.equal(moveFocus("PageUp", i, n, 16), Math.max(0, i - 16));
      assert.equal(moveFocus("PageDown", i, n, 16), Math.min(n - 1, i + 16));
      assert.equal(moveFocus("Home", i, n), 0);
      assert.equal(moveFocus("End", i, n), n - 1);
    }
  }
  assert.equal(moveFocus("ArrowUp", 0, 0), null);
  assert.equal(moveFocus("Tab", 0, 1000), null);
});
