import { assert, test } from "vitest";
import { commandIndex, commandOffsets, commandRange, moveCommand } from "./commandSelection";

const commands = (...ids: string[]) => ids.map((id) => ({ id }));

test("late shells and profiles cannot move the selection to another command", () => {
  const first = commands("new", "serial", "settings");
  const initial = first[commandIndex(first, null)].id;
  const chosen = first[moveCommand("ArrowDown", 0, first.length)!].id;
  assert.equal(chosen, "serial");
  const loaded = commands("shell", "new", "profile", "serial", "settings");
  assert.equal(commandIndex(loaded, initial), 1);
  assert.equal(commandIndex(loaded, chosen), 3);
  assert.equal(commandIndex(loaded, null), 0);
});

test("removing the highlighted command leaves no command to run until a new choice", () => {
  const remaining = commands("new", "serial", "settings");
  const index = commandIndex(remaining, "split-right");
  assert.equal(index, -1);
  assert.equal(remaining[index], undefined);
  assert.equal(moveCommand("Enter", index, remaining.length), undefined);
  assert.equal(moveCommand("ArrowDown", index, remaining.length), 0);
  assert.equal(moveCommand("ArrowUp", index, remaining.length), 2);
});

test("navigating an empty result does not prevent selection of late matches", () => {
  assert.equal(commandIndex([], null), -1);
  for (const key of ["ArrowDown", "ArrowUp", "Home", "End"]) {
    assert.equal(moveCommand(key, -1, 0), undefined);
  }
  assert.equal(commandIndex(commands("profile"), null), 0);
  assert.equal(moveCommand("Home", 1, 3), 0);
  assert.equal(moveCommand("End", 1, 3), 2);
  assert.equal(moveCommand("ArrowDown", 2, 3), 2);
  assert.equal(moveCommand("ArrowUp", 0, 3), 0);
});

test("sections take up space only at group boundaries", () => {
  const offsets = commandOffsets(["A", "B", "B", "B", "A"].map((group) => ({ group })));
  assert.deepEqual(offsets, [0, 4, 8, 10.25, 12.5, 16.5]);
  assert.deepEqual(commandRange(commandOffsets([]), 0, 12), { first: 0, end: 0, page: 4 });
});

test("windowed command ranges cover every visible option at any scroll position", () => {
  const commands = Array.from({ length: 5_003 }, (_, i) => ({
    group: "group" + Math.floor(i / 47),
  }));
  const offsets = commandOffsets(commands);
  const height = 23.5;
  for (let top = -5; top < offsets[offsets.length - 1]! + 10; top += 3.75) {
    const { first, end, page } = commandRange(offsets, top, height);
    assert(first >= 0 && first < end && end <= commands.length);
    assert(first === 0 || offsets[first] <= top);
    assert(end === commands.length || offsets[end] >= top + height);
    assert(end - first <= 24);
    assert.equal(page, 9);
  }
});

test("paging selects an available command and stops at the ends", () => {
  assert.equal(moveCommand("PageUp", 2, 40, 8), 0);
  assert.equal(moveCommand("PageDown", 34, 40, 8), 39);
  assert.equal(moveCommand("PageUp", 25, 40, 8), 17);
  assert.equal(moveCommand("PageDown", 17, 40, 8), 25);
  assert.equal(moveCommand("PageUp", -1, 40, 8), 39);
  assert.equal(moveCommand("PageDown", -1, 40, 8), 0);
  assert.equal(moveCommand("PageDown", -1, 0, 8), undefined);
});
