import { useLayoutEffect, useMemo, useState, type RefObject } from "react";
import { commandOffsets, commandRange } from "./commandSelection";

/** Measure in the rendered list's units so zoom and font changes apply to
 * keyboard paging and scrolling together. */
export function useCommandWindow(
  list: RefObject<HTMLDivElement | null>,
  commands: readonly { group: string }[],
  active: number,
) {
  const offsets = useMemo(() => commandOffsets(commands), [commands]);
  const height = offsets[offsets.length - 1];
  const [window, setWindow] = useState({ first: 0, end: 24, page: 8 });

  useLayoutEffect(() => {
    const body = list.current;
    const content = body?.firstElementChild;
    if (!body || !content || !height) return;
    const measure = () => {
      const scale = content.getBoundingClientRect().height / height;
      if (!scale) return;
      const next = commandRange(offsets, body.scrollTop / scale, body.clientHeight / scale);
      setWindow((prev) =>
        prev.first === next.first && prev.end === next.end && prev.page === next.page ? prev : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    observer.observe(content);
    body.addEventListener("scroll", measure);
    return () => {
      observer.disconnect();
      body.removeEventListener("scroll", measure);
    };
  }, [list, offsets, height]);

  // aria-activedescendant must still point to a real option after a wheel
  // scroll or when the user jumps straight to the other end of the list.
  const indexes: number[] = [];
  if (active >= 0 && active < window.first) indexes.push(active);
  for (let i = window.first; i < Math.min(window.end, commands.length); i++) indexes.push(i);
  if (active >= window.end) indexes.push(active);
  return { offsets, height, indexes, page: window.page };
}
