import { assert, test } from "vitest";
import { initialPorts, selectedPort, updatePorts } from "./serialPorts";

const ports = (...paths: string[]) => paths.map((path) => ({ path, kind: "unknown" as const }));

function refresh(list: typeof initialPorts, ...paths: string[]) {
  const request = Symbol();
  return updatePorts(updatePorts(list, { type: "refresh", request }), {
    type: "loaded",
    request,
    ports: ports(...paths),
  });
}

test("default to the first port once, then follow the selected path across reordering", () => {
  let list = refresh(initialPorts);
  assert.equal(selectedPort(list), "");
  list = refresh(list, "A", "B");
  assert.equal(selectedPort(list), "A");
  list = updatePorts(list, { type: "select", path: "B" });
  assert.equal(selectedPort(refresh(list, "B", "A")), "B");
  assert.equal(selectedPort(updatePorts(list, { type: "select", path: "unknown" })), "B");
});

test("a port that disappears cannot silently be replaced by a different one", () => {
  const selected = refresh(initialPorts, "B", "A");
  const removed = refresh(selected, "A", "C");
  assert.equal(selectedPort(removed), "");
  assert.equal(selectedPort(refresh(removed, "C", "A")), "");
  assert.equal(selectedPort(refresh(removed, "A", "B")), "B");
  const changed = updatePorts(removed, { type: "select", path: "C" });
  assert.equal(selectedPort(refresh(changed, "A", "B", "C")), "C");
});

test("loading, failure and close invalidate the active path until a successful refresh", () => {
  const request = Symbol();
  const selected = refresh(initialPorts, "A");
  const loading = updatePorts(selected, { type: "refresh", request });
  assert.equal(selectedPort(loading), "");
  const failed = updatePorts(loading, { type: "failed", request, message: "Offline" });
  assert.equal(selectedPort(failed), "");
  assert.equal(failed.error, "Offline");
  const closed = updatePorts(failed, { type: "close" });
  assert.equal(selectedPort(closed), "");
  assert.equal(closed.error, null);
  const fresh = refresh(closed, "B", "A");
  assert.equal(selectedPort(fresh), "A");
  assert.equal(fresh.error, null);
});

test("a late response from a previous dialog cannot override a newer result or selection", () => {
  const request = Symbol();
  const loading = updatePorts(initialPorts, { type: "refresh", request });
  const closed = updatePorts(loading, { type: "close" });
  const pending = updatePorts(closed, { type: "refresh", request: Symbol() });
  const newer = refresh(pending, "A", "B");
  const selected = updatePorts(newer, { type: "select", path: "B" });
  for (const current of [closed, pending, selected]) {
    assert.equal(updatePorts(current, { type: "loaded", request, ports: ports("old") }), current);
    assert.equal(updatePorts(current, { type: "failed", request, message: "old" }), current);
  }
});
