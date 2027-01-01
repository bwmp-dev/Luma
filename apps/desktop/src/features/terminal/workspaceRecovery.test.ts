import { assert, test } from "vitest";
import { createSnapshotWriter } from "./snapshotWriter";
import { parseSnapshot, serializeWorkspace } from "./sessionSnapshot";
import { makeLeaf, splitLeaf, resizePair, setSplitSizes } from "./paneTree";
import type { TerminalSession, WorkspaceTab } from "../../types/index";

function session(id: string): TerminalSession {
  return {
    id,
    title: "Temporary title",
    type: "local",
    status: "connected",
    activePaneId: id,
    restore: { kind: "local", ref: { kind: "profile", id: "profile-" + id } },
  };
}

const leaf = { kind: "leaf", restore: { kind: "local" } };
const split = (sizes: unknown[]) => ({
  kind: "split",
  direction: "row",
  children: [leaf, leaf],
  sizes,
});
const snapshot = (root: unknown) => ({ version: 1, tabs: [{ root }], activeTabIndex: 0 });

test("restores focus per tab after omitting unlaunchable panes and tabs", () => {
  const empty = makeLeaf("empty");
  const skipped = makeLeaf("skip");
  const [one, two, three] = ["one", "two", "three"].map(makeLeaf);
  const root = splitLeaf(splitLeaf(skipped, skipped.id, "row", one), one.id, "column", two);
  const tabs: WorkspaceTab[] = [
    { id: "empty", activePaneId: empty.id, root: empty },
    { id: "first", activePaneId: two.id, root },
    { id: "second", activePaneId: three.id, root: three },
  ];
  const saved = serializeWorkspace(tabs, ["one", "two", "three"].map(session), "second");
  assert.equal(saved.activeTabIndex, 1);
  assert.deepEqual(
    saved.tabs.map((tab) => tab.activePaneIndex),
    [1, 0],
  );
  assert.equal(saved.tabs[0].root.kind, "split");
  assert.notMatch(JSON.stringify(saved), /Temporary title|activePaneId|sessionId/);
  assert.deepEqual(parseSnapshot(JSON.parse(JSON.stringify(saved))), saved);
});

test("version 1 snapshots without focus still use the first pane", () => {
  const saved = parseSnapshot(snapshot(split([30, 70])));
  assert.equal(saved?.tabs[0].activePaneIndex ?? 0, 0);
  assert.equal(saved?.tabs[0].root.kind, "split");
  assert.equal(parseSnapshot({ ...snapshot(leaf), version: 2 }), null);
});

test("invalid weights can be repaired without losing the tabs", () => {
  for (const sizes of [
    [8, -1.75],
    [0, 0],
    [NaN, 8],
    ["two", 2],
    [Infinity, 4],
  ]) {
    const restored = parseSnapshot(snapshot(split(sizes)));
    const root = restored?.tabs[0].root;
    assert.ok(root?.kind === "split");
    assert.deepEqual(root.sizes, [50, 50]);
  }
});

test("invalid selection indices fall back to the first pane and tab", () => {
  for (const bad of [-3, 1.5, Infinity, NaN, 80]) {
    const saved = parseSnapshot({
      version: 1,
      activeTabIndex: bad,
      tabs: [{ root: split([1, 1]), activePaneIndex: bad }],
    });
    assert.equal(saved?.activeTabIndex, 0);
    assert.equal(saved?.tabs[0].activePaneIndex ?? 0, 0);
  }
});

test("narrow divider drags preserve total size and unrelated panes", () => {
  const sizes = [50, 25, 12.5, 6.25, 3.125, 3.125];
  for (let i = 0; i < sizes.length - 1; i++) {
    for (let n = -1000; n <= 1000; n++) {
      const next = resizePair(sizes, i, n / 5);
      assert.ok(next.every((v) => Number.isFinite(v) && v > 0));
      assert.ok(Math.abs(next[i] + next[i + 1] - sizes[i] - sizes[i + 1]) < 1e-12);
      assert.deepEqual(next.slice(0, i), sizes.slice(0, i));
      assert.deepEqual(next.slice(i + 2), sizes.slice(i + 2));
    }
  }
  assert.deepEqual(sizes, [50, 25, 12.5, 6.25, 3.125, 3.125]);
  assert.deepEqual(resizePair([1, 99], 0, 1), [1, 99]);
});

test("a late drag cannot rescale a split after a child closes", () => {
  const first = makeLeaf("one");
  const root = splitLeaf(first, first.id, "column", makeLeaf("two"));
  for (const sizes of [
    [10, 30, 60],
    [0, 100],
    [-1, 101],
    [NaN, 80],
    [50, 50],
  ]) {
    assert.equal(setSplitSizes(root, root.id, sizes), root);
  }
  assert.notEqual(setSplitSizes(root, root.id, [40, 60]), root);
});

test("closing waits for the latest layout without overlapping writes", async () => {
  let tabs = 1;
  const completed: number[] = [];
  const waiting: (() => void)[] = [];
  const writer = createSnapshotWriter(async () => {
    const value = tabs;
    await new Promise<void>((resolve) => waiting.push(resolve));
    completed.push(value);
  }, 1000);
  writer.schedule();
  const first = writer.flush();
  tabs = 2;
  writer.schedule();
  tabs = 3;
  writer.schedule();
  const second = writer.flush();
  assert.equal(waiting.length, 1);
  waiting.shift()!();
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(completed, [1]);
  assert.equal(waiting.length, 1);
  waiting.shift()!();
  await Promise.all([first, second]);
  assert.deepEqual(completed, [1, 3]);
  writer.dispose();
});

test("a failed write can retry without discarding a later change", async () => {
  let calls = 0;
  const writer = createSnapshotWriter(async () => {
    if (++calls === 1) throw new Error("temporarily unavailable");
  }, 1000);
  await writer.flush();
  assert.equal(calls, 0);
  writer.schedule();
  await writer.flush();
  assert.equal(calls, 1);
  await writer.flush();
  await writer.flush();
  assert.equal(calls, 2);
  writer.schedule();
  writer.dispose();
  await writer.flush();
  assert.equal(calls, 2);
});

test("restores only valid session descriptors and supports legacy snapshots", () => {
  const parse = (restore: unknown) => parseSnapshot(snapshot({ kind: "leaf", restore }));
  const serial = { kind: "serial", config: { path: "example", baudRate: 9600 } };
  for (const restore of [
    { kind: "local" },
    { kind: "local", ref: { kind: "shell", id: "default" } },
    { kind: "ssh", hostId: "original" },
    serial,
    {
      ...serial,
      config: { ...serial.config, dataBits: 7, parity: "even", stopBits: 2, flowControl: "none" },
    },
  ]) {
    {
      const actual: unknown = parse(restore)?.tabs[0].root;
      assert.deepEqual(actual, { kind: "leaf", restore });
    }
  }
  for (const ref of [
    null,
    "profile:shell",
    { kind: "profile" },
    { kind: "shell", id: "" },
    { kind: "other", id: "1" },
  ]) {
    assert.equal(parse({ kind: "local", ref }), null);
  }
  for (const invalid of [
    { path: " " },
    { baudRate: 0 },
    { baudRate: 9600.1 },
    { baudRate: Infinity },
    { baudRate: 4000001 },
    { dataBits: 2 },
    { parity: 1 },
    { stopBits: "2" },
    { flowControl: "auto" },
  ]) {
    assert.equal(parse({ ...serial, config: { ...serial.config, ...invalid } }), null);
  }
});

test("a close flush sees a failed in-flight save and can make one final attempt", async () => {
  let reject!: (error: Error) => void;
  let attempts = 0;
  const writer = createSnapshotWriter(async () => {
    if (++attempts === 1)
      await new Promise<void>((_, fail) => {
        reject = fail;
      });
  }, 1000);
  writer.schedule();
  const initial = writer.flush();
  const closing = writer.flush();
  reject(new Error("transient write error"));
  await initial;
  assert.equal(await closing, false);
  assert.equal(await writer.flush(), true);
  assert.equal(attempts, 2);
  writer.dispose();
});
