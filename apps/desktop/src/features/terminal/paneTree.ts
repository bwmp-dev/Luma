import type { PaneNode, SplitDirection } from "../../types";

/*
 * Pure, immutable helpers for the split-pane tree. Every operation returns a new
 * tree (or null when a subtree becomes empty) so React can reconcile by node id.
 * Leaf ids are stable across restructuring, which keeps each pane's terminal
 * host element mounted whenever possible.
 */

function uid(): string {
  return crypto.randomUUID();
}

export function makeLeaf(sessionId: string): PaneNode {
  return { kind: "leaf", id: uid(), sessionId };
}

/** Depth-first list of leaf panes in visual order. */
export function collectLeaves(node: PaneNode): Array<{ id: string; sessionId: string }> {
  if (node.kind === "leaf") return [{ id: node.id, sessionId: node.sessionId }];
  return node.children.flatMap(collectLeaves);
}

export function findLeaf(node: PaneNode, paneId: string): { id: string; sessionId: string } | null {
  if (node.kind === "leaf") {
    return node.id === paneId ? { id: node.id, sessionId: node.sessionId } : null;
  }
  for (const child of node.children) {
    const found = findLeaf(child, paneId);
    if (found) return found;
  }
  return null;
}

export function findLeafBySession(
  node: PaneNode,
  sessionId: string,
): { id: string; sessionId: string } | null {
  return collectLeaves(node).find((leaf) => leaf.sessionId === sessionId) ?? null;
}

/**
 * Split the target leaf, placing `newLeaf` beside it in `direction`. When the
 * target already sits inside a split of the same direction the new pane is
 * inserted as a sibling (its neighbour's size is halved); otherwise the target
 * is wrapped in a fresh split.
 */
export function splitLeaf(
  node: PaneNode,
  targetId: string,
  direction: SplitDirection,
  newLeaf: PaneNode,
  placement: "before" | "after" = "after",
): PaneNode {
  if (node.kind === "leaf") {
    if (node.id !== targetId) return node;
    return {
      kind: "split",
      id: uid(),
      direction,
      children: placement === "before" ? [newLeaf, node] : [node, newLeaf],
      sizes: [50, 50],
    };
  }

  const idx = node.children.findIndex((child) => child.kind === "leaf" && child.id === targetId);

  if (idx >= 0 && node.direction === direction) {
    const half = node.sizes[idx] / 2;
    const children = [...node.children];
    const sizes = [...node.sizes];
    const insertionIndex = placement === "before" ? idx : idx + 1;
    children.splice(insertionIndex, 0, newLeaf);
    sizes.splice(idx, 1, half, half);
    return { ...node, children, sizes };
  }

  if (idx >= 0) {
    const children = [...node.children];
    children[idx] = {
      kind: "split",
      id: uid(),
      direction,
      children:
        placement === "before" ? [newLeaf, node.children[idx]] : [node.children[idx], newLeaf],
      sizes: [50, 50],
    };
    return { ...node, children };
  }

  return {
    ...node,
    children: node.children.map((child) =>
      splitLeaf(child, targetId, direction, newLeaf, placement),
    ),
  };
}

/** Keep all panes visible when reading old layouts with broken flex weights. */
export function normalizeSplitSizes(sizes: number[], count = sizes.length): number[] {
  if (sizes.length === count && sizes.every((size) => Number.isFinite(size) && size > 0)) {
    const total = sizes.reduce((a, b) => a + b, 0);
    const normalized = sizes.map((size) => (size / total) * 100);
    if (normalized.every((size) => size > 0)) return normalized;
  }
  return Array.from({ length: count }, () => 100 / count);
}

/**
 * Remove the target leaf. Returns the new tree, or null when the whole tree is
 * empty. Splits left with a single child collapse into that child; freed size
 * is redistributed proportionally among the remaining siblings.
 */
export function removeLeaf(node: PaneNode, targetId: string): PaneNode | null {
  if (node.kind === "leaf") return node.id === targetId ? null : node;

  const children: PaneNode[] = [];
  const sizes: number[] = [];
  node.children.forEach((child, i) => {
    const next = removeLeaf(child, targetId);
    if (next !== null) {
      children.push(next);
      sizes.push(node.sizes[i]);
    }
  });

  if (children.length === 0) return null;
  if (children.length === 1) return children[0];

  return { ...node, children, sizes: normalizeSplitSizes(sizes) };
}

/** The two neighboring panes own this much of the split together. Repeated
 * splits can leave them with less than 8% of the whole layout. */
export function dividerRange(sizes: number[], index: number) {
  const first = sizes[index];
  const second = sizes[index + 1];
  const pair = first + second;
  // Don't make a pane jump when a drag starts below the usual minimum.
  const min = Math.min(pair * 0.08, first, second);
  return { pair, min, max: pair - min };
}

export function resizePair(sizes: number[], index: number, first: number): number[] {
  if (index < 0 || index + 1 >= sizes.length || !Number.isFinite(first)) return sizes;
  const { pair, min, max } = dividerRange(sizes, index);
  const clamped = Math.min(max, Math.max(min, first));
  if (clamped === sizes[index]) return sizes;
  const next = [...sizes];
  next[index] = clamped;
  next[index + 1] = pair - clamped;
  return next;
}

/** Replace the sizes array of the split with the given id. */
export function setSplitSizes(node: PaneNode, splitId: string, sizes: number[]): PaneNode {
  if (node.kind === "leaf") return node;
  if (node.id === splitId) {
    // The tree might have changed while the pointer was captured.
    if (
      sizes.length !== node.children.length ||
      sizes.some((size) => !Number.isFinite(size) || size <= 0) ||
      sizes.every((size, i) => size === node.sizes[i])
    )
      return node;
    return { ...node, sizes };
  }
  const children = node.children.map((child) => setSplitSizes(child, splitId, sizes));
  return children.every((child, i) => child === node.children[i]) ? node : { ...node, children };
}

/** Reassign which session a leaf hosts (used when moving/swapping panes). */
export function setLeafSession(node: PaneNode, paneId: string, sessionId: string): PaneNode {
  if (node.kind === "leaf") {
    return node.id === paneId ? { ...node, sessionId } : node;
  }
  return {
    ...node,
    children: node.children.map((child) => setLeafSession(child, paneId, sessionId)),
  };
}

export type PaneDirection = "left" | "right" | "up" | "down";

type PaneRect = { id: string; left: number; top: number; right: number; bottom: number };

/** Each leaf's rectangle in a unit square, laid out from split directions and
 * size weights ("row" splits side by side, "column" stacks). */
function layoutLeaves(
  node: PaneNode,
  rect: Omit<PaneRect, "id"> = { left: 0, top: 0, right: 1, bottom: 1 },
): PaneRect[] {
  if (node.kind === "leaf") return [{ id: node.id, ...rect }];
  const total = node.sizes.reduce((sum, size) => sum + size, 0);
  const horizontal = node.direction === "row";
  const start = horizontal ? rect.left : rect.top;
  const span = horizontal ? rect.right - rect.left : rect.bottom - rect.top;
  let offset = start;
  return node.children.flatMap((child, i) => {
    const share = total > 0 ? node.sizes[i] / total : 1 / node.children.length;
    const from = offset;
    offset += share * span;
    const childRect = horizontal
      ? { ...rect, left: from, right: offset }
      : { ...rect, top: from, bottom: offset };
    return layoutLeaves(child, childRect);
  });
}

const EPSILON = 1e-6;

/**
 * The pane adjacent to `paneId` in `direction`, or null at the layout's edge.
 * Among panes beyond that edge whose span overlaps the current pane's, the
 * nearest wins; ties go to the larger overlap, then to the topmost/leftmost.
 */
export function findPaneInDirection(
  root: PaneNode,
  paneId: string,
  direction: PaneDirection,
): string | null {
  const rects = layoutLeaves(root);
  const current = rects.find((rect) => rect.id === paneId);
  if (!current) return null;
  const horizontal = direction === "left" || direction === "right";

  let best: { id: string; distance: number; overlap: number; position: number } | null = null;
  for (const rect of rects) {
    if (rect.id === paneId) continue;
    const distance =
      direction === "left"
        ? current.left - rect.right
        : direction === "right"
          ? rect.left - current.right
          : direction === "up"
            ? current.top - rect.bottom
            : rect.top - current.bottom;
    if (distance < -EPSILON) continue;
    const overlap = horizontal
      ? Math.min(current.bottom, rect.bottom) - Math.max(current.top, rect.top)
      : Math.min(current.right, rect.right) - Math.max(current.left, rect.left);
    if (overlap <= EPSILON) continue;
    const position = horizontal ? rect.top : rect.left;
    const better =
      !best ||
      distance < best.distance - EPSILON ||
      (Math.abs(distance - best.distance) <= EPSILON &&
        (overlap > best.overlap + EPSILON ||
          (Math.abs(overlap - best.overlap) <= EPSILON && position < best.position)));
    if (better) best = { id: rect.id, distance, overlap, position };
  }
  return best?.id ?? null;
}
