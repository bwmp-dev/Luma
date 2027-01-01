import type { ISearchResultChangeEvent, SearchAddon } from "@xterm/addon-search";
import type { IBufferRange, Terminal } from "@xterm/xterm";

// xterm stops counting at the decoration limit, but can still navigate past it.
export const highlightLimit = 1000;

export function matchLabel({ resultCount, resultIndex }: ISearchResultChangeEvent): string {
  if (resultCount === 0) return "No matches";
  const total = resultCount >= highlightLimit ? highlightLimit + "+" : String(resultCount);
  if (resultIndex < 0) return resultCount === 1 ? "1 match" : total + " matches";
  return resultIndex + 1 + " of " + total;
}

type SearchSession = {
  term: Pick<
    Terminal,
    | "getSelectionPosition"
    | "clearSelection"
    | "select"
    | "onResize"
    | "element"
    | "cols"
    | "rows"
    | "buffer"
  >;
  search: Pick<
    SearchAddon,
    "onDidChangeResults" | "clearDecorations" | "findNext" | "findPrevious"
  >;
  disposed: boolean;
};

export type SearchResult = {
  label: string;
  bounds?: Pick<DOMRect, "left" | "right" | "top" | "bottom">;
};

// Use the terminal's own viewport, which may occupy only one split pane.
function matchBounds(term: SearchSession["term"], match?: IBufferRange) {
  if (!match || !term.element) return;
  const { left, top, width, height } = term.element.getBoundingClientRect();
  const row = height / term.rows;
  const col = width / term.cols;
  const first = match.start.y - term.buffer.active.viewportY;
  const last = match.end.y - term.buffer.active.viewportY;
  return {
    top: top + first * row,
    bottom: top + (last + 1) * row,
    left: left + (first === last ? match.start.x * col : 0),
    right: left + (first === last ? match.end.x * col : width),
  };
}

const decorations = {
  matchBorder: "#0e91b8",
  matchOverviewRuler: "#0e91b8",
  activeMatchBorder: "#e49b24",
  activeMatchColorOverviewRuler: "#e49b24",
};

/** Scope the result listener and selection to the lifetime of one search bar. */
export function startSearch(session: SearchSession, onResult: (result: SearchResult) => void) {
  const { term, search } = session;
  let match: IBufferRange | undefined;
  let query = "";
  let caseSensitive = false;
  let wholeWord = false;
  const listener = search.onDidChangeResults((event) => {
    if (!query || session.disposed) return;
    match = term.getSelectionPosition();
    onResult({ label: matchLabel(event), bounds: matchBounds(term, match) });
  });

  function matchSelected() {
    const current = term.getSelectionPosition();
    return (
      match &&
      current &&
      match.start.x === current.start.x &&
      match.start.y === current.start.y &&
      match.end.x === current.end.x &&
      match.end.y === current.end.y
    );
  }

  // xterm drops the selection after firing its resize event. Keep the next
  // Enter relative to the current result if the text survived in the same
  // cells. Leave reflowed or replaced lines to the add-on's normal refresh.
  const resize = term.onResize(() => {
    if (!match || !matchSelected() || match.start.y !== match.end.y) return;
    const saved = match;
    queueMicrotask(() => {
      if (session.disposed || saved !== match || term.getSelectionPosition()) return;
      const { start, end } = saved;
      const line = term.buffer.active.getLine(start.y);
      const text = line?.translateToString(false, start.x, end.x);
      if (caseSensitive ? text === query : text?.toLowerCase() === query.toLowerCase()) {
        term.select(start.x, start.y, end.x - start.x);
      }
    });
  });

  function clear() {
    if (session.disposed) return;
    search.clearDecorations();
    // xterm leaves the active selection behind. That would turn the next Ctrl+C
    // into Copy. Preserve a different selection the user made while searching.
    if (matchSelected()) term.clearSelection();
    match = undefined;
  }

  function move(direction: "next" | "previous" | "incremental") {
    if (!query || session.disposed) return;
    const options = { caseSensitive, wholeWord, decorations };
    if (direction === "previous") search.findPrevious(query, options);
    else search.findNext(query, { ...options, incremental: direction === "incremental" });
  }

  return {
    update(value: string, matchCase: boolean, wordsOnly: boolean) {
      if (session.disposed) return;
      query = value;
      if (!query) {
        clear();
        onResult({ label: "" });
        return;
      }
      // The add-on caches highlights by query, including when only flags change.
      if (caseSensitive !== matchCase || wholeWord !== wordsOnly) search.clearDecorations();
      caseSensitive = matchCase;
      wholeWord = wordsOnly;
      move("incremental");
    },
    move,
    dispose() {
      listener.dispose();
      resize.dispose();
      clear();
    },
  };
}
