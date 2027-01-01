import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CaseSensitive, ChevronDown, ChevronUp, WholeWord, X } from "lucide-react";
import type { SearchResult } from "./terminalSearch";
import { terminalManager } from "./terminalManager";
import { useUiStore } from "../../stores/uiStore";

export function SearchBar({ request }: { request: { sessionId: string } }) {
  const { sessionId } = request;
  const [query, setQuery] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [result, setResult] = useState<SearchResult>({ label: "" });
  const [below, setBelow] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const search = useRef<ReturnType<typeof terminalManager.startSearch>>(undefined);
  const closeSearch = useUiStore((s) => s.closeTerminalSearch);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [request]);

  useEffect(() => {
    const current = terminalManager.startSearch(sessionId, setResult);
    search.current = current;
    return () => current?.dispose();
  }, [sessionId]);

  useEffect(() => {
    search.current?.update(query, matchCase, wholeWord);
  }, [sessionId, query, matchCase, wholeWord]);

  // Avoid covering a match without resizing the PTY or reflowing scrollback.
  useLayoutEffect(() => {
    const match = result.bounds;
    const bar = barRef.current?.getBoundingClientRect();
    const area = barRef.current?.parentElement?.getBoundingClientRect();
    if (!match || !bar || !area) return;
    if (
      match.right <= bar.left ||
      match.left >= bar.right ||
      match.bottom <= bar.top ||
      match.top >= bar.bottom
    )
      return;
    setBelow(match.top + match.bottom < area.top + area.bottom);
  }, [result]);

  const close = () => {
    closeSearch();
    terminalManager.focus(sessionId);
  };

  return (
    <div
      ref={barRef}
      role="search"
      aria-label="Terminal"
      className={`absolute right-3 ${below ? "bottom-2" : "top-2"} z-10 flex max-w-[calc(100%_-_1.5rem)] flex-wrap items-center justify-end gap-1 rounded-lg border border-border bg-raised px-2 py-1.5 shadow-overlay focus-within:border-accent`}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !e.nativeEvent.isComposing) close();
      }}
    >
      <input
        ref={inputRef}
        aria-label="Search terminal"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.nativeEvent.isComposing) {
            e.preventDefault();
            search.current?.move(e.shiftKey ? "previous" : "next");
          }
        }}
        placeholder="Search terminal…"
        className="min-w-28 flex-1 basis-40 bg-transparent text-sm outline-none placeholder:text-muted"
      />
      <span role="status" className="whitespace-nowrap px-1 text-xs text-muted tabular-nums">
        {result.label}
      </span>
      <div className="flex items-center gap-1">
        <IconButton label="Match case" pressed={matchCase} onClick={() => setMatchCase(!matchCase)}>
          <CaseSensitive size={16} />
        </IconButton>
        <IconButton
          label="Whole words"
          pressed={wholeWord}
          onClick={() => setWholeWord(!wholeWord)}
        >
          <WholeWord size={16} />
        </IconButton>
        <IconButton
          label="Previous match"
          disabled={!query}
          onClick={() => search.current?.move("previous")}
        >
          <ChevronUp size={14} />
        </IconButton>
        <IconButton
          label="Next match"
          disabled={!query}
          onClick={() => search.current?.move("next")}
        >
          <ChevronDown size={14} />
        </IconButton>
        <IconButton label="Close search" onClick={close}>
          <X size={14} />
        </IconButton>
      </div>
    </div>
  );
}

function IconButton({
  label,
  onClick,
  pressed,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  pressed?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      title={label}
      onClick={onClick}
      className="rounded p-1 text-muted hover:bg-surface hover:text-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground disabled:opacity-40"
    >
      {children}
    </button>
  );
}
