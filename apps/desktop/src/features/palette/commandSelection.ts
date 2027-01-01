/**
 * Late shell, host and snippet results can insert rows above the selection.
 * A missing selection stays empty until the user navigates or edits the query.
 */
export function commandIndex(commands: readonly { id: string }[], selected: string | null) {
  if (selected === null) return commands.length ? 0 : -1;
  return commands.findIndex((command) => command.id === selected);
}

export function moveCommand(
  key: string,
  index: number,
  count: number,
  page = 1,
): number | undefined {
  if (!count) return;
  switch (key) {
    case "ArrowDown":
      return Math.min(index + 1, count - 1);
    case "ArrowUp":
      return index < 0 ? count - 1 : Math.max(0, index - 1);
    case "PageDown":
      return index < 0 ? 0 : Math.min(index + page, count - 1);
    case "PageUp":
      return index < 0 ? count - 1 : Math.max(0, index - page);
    case "Home":
      return 0;
    case "End":
      return count - 1;
  }
}

// Offsets are in rem. Each h-9 command may be preceded by an h-7 heading.
const ROW_HEIGHT = 2.25;
const HEADING_HEIGHT = 1.75;

export function commandOffsets(commands: readonly { group: string }[]): number[] {
  const offsets = [0];
  for (let i = 0; i < commands.length; i++) {
    const heading = commands[i - 1]?.group !== commands[i].group;
    offsets.push(offsets[i] + ROW_HEIGHT + (heading ? HEADING_HEIGHT : 0));
  }
  return offsets;
}

export function commandRange(offsets: readonly number[], top: number, height: number) {
  const count = offsets.length - 1;
  function at(position: number) {
    let first = 0;
    let end = count;
    while (first + 1 < end) {
      const mid = Math.floor((first + end) / 2);
      if (offsets[mid] <= position) first = mid;
      else end = mid;
    }
    return first;
  }
  return {
    first: Math.max(0, at(top) - 5),
    end: Math.min(count, at(top + height) + 6),
    page: Math.max(1, Math.floor(height / ROW_HEIGHT) - 1),
  };
}
