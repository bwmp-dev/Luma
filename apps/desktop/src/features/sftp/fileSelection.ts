/** Paths stay stable when a refresh inserts or reorders rows. */
export type FileSelection = {
  paths: ReadonlySet<string>;
  anchor: string | null;
};

export const emptySelection: FileSelection = { paths: new Set(), anchor: null };

/** Forget hidden selections permanently. A later row with the same name
 * should never become selected just because the filter or directory changed. */
export function visibleSelection(
  selection: FileSelection,
  visible: ReadonlySet<string>,
): FileSelection {
  const { paths, anchor } = selection;
  if (paths.size === 0 && anchor === null) return selection;
  const kept = [...paths].filter((path) => visible.has(path));
  const nextAnchor = anchor !== null && visible.has(anchor) ? anchor : null;
  if (kept.length === paths.size && nextAnchor === anchor) return selection;
  return { paths: new Set(kept), anchor: nextAnchor };
}

export function selectFile(
  current: FileSelection,
  rows: readonly string[],
  index: number,
  options: { extend?: boolean; toggle?: boolean; from?: number } = {},
): FileSelection {
  const target = rows[index];
  if (target === undefined) return current;
  if (options.extend) {
    const anchor = current.anchor ?? rows[options.from ?? index];
    const position = rows.indexOf(anchor);
    if (position >= 0) {
      const first = Math.min(position, index);
      const last = Math.max(position, index);
      return { paths: new Set(rows.slice(first, last + 1)), anchor };
    }
  }
  const paths = new Set(options.toggle ? current.paths : []);
  if (paths.has(target)) paths.delete(target);
  else paths.add(target);
  return { paths, anchor: target };
}

export function moveFocus(key: string, index: number, length: number, pageSize = 1): number | null {
  if (length < 1) return null;
  switch (key) {
    case "Home":
      return 0;
    case "End":
      return length - 1;
    case "PageUp":
      return Math.max(0, index - pageSize);
    case "PageDown":
      return Math.min(length - 1, index + pageSize);
    case "ArrowUp":
      return Math.max(0, index - 1);
    case "ArrowDown":
      return Math.min(length - 1, index + 1);
    default:
      return null;
  }
}
