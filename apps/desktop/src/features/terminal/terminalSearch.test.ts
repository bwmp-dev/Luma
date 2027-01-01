import { assert, afterEach, test } from "vitest";
import { useUiStore } from "../../stores/uiStore";
import { highlightLimit, matchLabel, startSearch, type SearchResult } from "./terminalSearch";

const ui = useUiStore.getState;
afterEach(() => useUiStore.setState(useUiStore.getInitialState(), true));

test("search brings its terminal forward from another view or the launcher", () => {
  for (const navigate of [ui().openSettings, ui().openKeychain, ui().openNewTab]) {
    navigate();
    ui().openTerminalSearch("first");
    assert.equal(ui().mainView, "terminal");
    assert.equal(ui().activePageTabId, null);
    assert.deepEqual(ui().terminalSearch, { sessionId: "first" });
  }
});

test("a repeated search command requests focus again without changing sessions", () => {
  ui().openTerminalSearch("first");
  const initial = ui().terminalSearch;
  ui().openTerminalSearch("first");
  assert.notEqual(ui().terminalSearch, initial);
  assert.equal(ui().terminalSearch?.sessionId, "first");
  ui().closeTerminalSearch();
  assert.equal(ui().terminalSearch, null);
  assert.equal(ui().mainView, "terminal");
});

test("navigation dismisses search so returning to the workspace can focus a terminal", () => {
  for (const navigate of [
    ui().openNewTab,
    ui().openSettings,
    ui().openKeychain,
    () => ui().selectSection("logs"),
    () => ui().openSection("hosts"),
  ]) {
    ui().openTerminalSearch("first");
    navigate();
    assert.equal(ui().terminalSearch, null);
  }
});

test("reports no matches, one-based counts and the capped xterm result set", () => {
  assert.equal(matchLabel({ resultIndex: -1, resultCount: 0 }), "No matches");
  assert.equal(matchLabel({ resultIndex: 2, resultCount: 9 }), "3 of 9");
  assert.equal(matchLabel({ resultIndex: 3, resultCount: highlightLimit }), "4 of 1000+");
  assert.equal(matchLabel({ resultIndex: -1, resultCount: highlightLimit }), "1000+ matches");
});

function fixture() {
  const found = { start: { x: 2, y: 42 }, end: { x: 7, y: 42 } };
  let selection: typeof found | undefined = found;
  let onResize: (() => void) | undefined;
  let text = "ALPHA";
  const results: SearchResult[] = [];
  const calls: string[] = [];
  let notify: ((event: { resultIndex: number; resultCount: number }) => void) | undefined;
  const session = {
    disposed: false,
    term: {
      getSelectionPosition: () => selection,
      clearSelection: () => calls.push("clear selection"),
      cols: 80,
      rows: 20,
      buffer: { active: { viewportY: 40, getLine: () => ({ translateToString: () => text }) } },
      onResize(fn: () => void) {
        onResize = fn;
        return {
          dispose: () => {
            onResize = undefined;
          },
        };
      },
      select: (x: number, y: number, size: number) =>
        calls.push("select " + [x, y, size].join(" ")),
      element: { getBoundingClientRect: () => ({ left: 100, top: 70, width: 640, height: 300 }) },
    },
    search: {
      onDidChangeResults(fn: typeof notify) {
        notify = fn;
        return {
          dispose: () => {
            notify = undefined;
          },
        };
      },
      clearDecorations: () => calls.push("clear highlights"),
      findNext(
        value: string,
        options: { caseSensitive: boolean; wholeWord: boolean; incremental: boolean },
      ) {
        calls.push(
          [value, options.caseSensitive, options.wholeWord, options.incremental].join(" "),
        );
        notify?.({ resultIndex: 0, resultCount: 2 });
        return true;
      },
      findPrevious(value: string) {
        calls.push("back " + value);
        notify?.({ resultIndex: 1, resultCount: 2 });
        return true;
      },
    },
  };
  const search = startSearch(session as unknown as Parameters<typeof startSearch>[0], (result) =>
    results.push(result),
  );
  return {
    session,
    calls,
    results,
    search,
    changeSelection: () => {
      selection = { start: { x: 1, y: 0 }, end: { x: 2, y: 1 } };
    },
    write: () => notify?.({ resultIndex: 2, resultCount: 3 }),
    resize(value: string) {
      text = value;
      onResize?.();
      selection = undefined;
    },
  };
}

test("clears cached highlights on option changes and updates counts after output", () => {
  const { search, calls, results, write } = fixture();
  search.update("alpha", false, false);
  assert.deepEqual(results[0], {
    label: "1 of 2",
    bounds: { left: 116, right: 156, top: 100, bottom: 115 },
  });
  search.update("alpha", true, true);
  search.move("next");
  search.move("previous");
  write();
  assert.deepEqual(calls, [
    "alpha false false true",
    "clear highlights",
    "alpha true true true",
    "alpha true true false",
    "back alpha",
  ]);
  assert.equal(results[results.length - 1]?.label, "3 of 3");
  search.update("", true, true);
  write();
  assert.equal(results[results.length - 1]?.label, "");
  assert.deepEqual(calls.slice(-2), ["clear highlights", "clear selection"]);
});

test("dismissal releases search selection but preserves a manual selection", () => {
  for (const manual of [true, false]) {
    const { search, calls, results, write, changeSelection } = fixture();
    search.update("alpha", false, false);
    if (manual) changeSelection();
    search.dispose();
    write();
    assert.equal(results.length, 1);
    assert.equal(calls.includes("clear selection"), !manual);
  }
});

test("closing the tab before its search bar releases the listener without touching xterm", () => {
  const { search, session, calls, results, write } = fixture();
  search.update("alpha", false, false);
  session.disposed = true;
  write();
  search.move("next");
  search.dispose();
  assert.equal(calls.length, 1);
  assert.equal(results.length, 1);
});

test("resize restores an unchanged search match without selecting replacement text", async () => {
  for (const text of ["ALPHA", "other"]) {
    const { search, calls, resize } = fixture();
    search.update("alpha", false, false);
    resize(text);
    await Promise.resolve();
    assert.equal(calls.includes("select 2 42 5"), text === "ALPHA");
  }
});

test("closing search during a resize cancels the pending selection", async () => {
  const { search, calls, resize } = fixture();
  search.update("alpha", true, false);
  resize("alpha");
  search.dispose();
  await Promise.resolve();
  assert.ok(!calls.includes("select 2 42 5"));
});
