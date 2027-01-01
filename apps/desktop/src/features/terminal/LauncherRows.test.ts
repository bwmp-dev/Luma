import { it, expect } from "vitest";
import { launcherRange } from "./LauncherRows";

it("keeps keyboard jumps mounted without expanding a large host list", () => {
  const rows = launcherRange(12000, 420, 12, 11999);
  expect(rows.length).toBeLessThan(30);
  expect(rows).toContain(420);
  expect(rows).toContain(11999);
  expect(launcherRange(12000, 11994, 15, 0)[0]).toBe(0);
});

it("never duplicates options and handles a list shrinking while scrolled", () => {
  expect(launcherRange(3, -2, 7, 1)).toEqual([0, 1, 2]);
  expect(launcherRange(1, 100, 10, 0)).toEqual([0]);
  expect(launcherRange(0, 100, 10, 0)).toEqual([]);
  expect(launcherRange(6, -100, 10, 4)).toEqual([4]);
});
