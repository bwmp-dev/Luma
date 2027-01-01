import { assert, test } from "vitest";
import { revealDistance, wheelDistance } from "./tabStrip";

test("the tab strip moves only enough to expose the full selected tab and close button", () => {
  const strip = { left: 150, right: 393 };
  assert.equal(revealDistance(strip, { left: 1206, right: 1334 }), 941);
  assert.equal(revealDistance(strip, { left: 266, right: 394 }), 1);
  assert.equal(revealDistance(strip, { left: 108, right: 236 }), -42);
  assert.equal(revealDistance(strip, { left: 150, right: 278 }), 0);
  assert.equal(revealDistance(strip, { left: 265, right: 393 }), 0);
  assert.equal(revealDistance(strip, { left: 254, right: 518 }), 104);
  assert.equal(revealDistance(strip, { left: 150, right: 414 }), 0);
});

test("vertical wheels support pixels, lines and pages without overriding trackpads or zoom", () => {
  const event = {
    deltaX: 0,
    deltaY: 2,
    deltaMode: 0,
    shiftKey: false,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
  };
  assert.equal(wheelDistance(event, 243), 2);
  assert.equal(wheelDistance({ ...event, deltaMode: 1 }, 243), 32);
  assert.equal(wheelDistance({ ...event, deltaMode: 2, deltaY: -1 }, 243), -243);
  assert.equal(wheelDistance({ ...event, deltaX: 1 }, 243), 0);
  for (const key of ["ctrlKey", "metaKey", "shiftKey", "altKey"]) {
    assert.equal(wheelDistance({ ...event, [key]: true }, 243), 0);
  }
});
