import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";

// Match LauncherOption's h-11, including when the user's font size changes.
const rowRem = 2.75;
export function launcherRange(count: number, top: number, height: number, active: number) {
  const start = Math.max(0, Math.floor(top) - 6);
  const end = Math.min(count, Math.ceil(top + height) + 6);
  const rows: number[] = [];
  if (active >= 0 && active < count && active < start) rows.push(active);
  for (let i = start; i < end; i++) rows.push(i);
  if (active >= start && active >= end && active < count) rows.push(active);
  return rows;
}

export function LauncherRows<T extends { id: string }>({
  viewport,
  items,
  active,
  children,
}: {
  viewport: RefObject<HTMLDivElement | null>;
  items: T[];
  active: number;
  children: (item: T) => ReactNode;
}) {
  const list = useRef<HTMLDivElement>(null);
  const [range, setRange] = useState({ top: 0, height: 16 });
  const count = items.length;
  useLayoutEffect(() => {
    const body = viewport.current,
      area = list.current;
    if (!body || !area || !count) return;
    const measure = () => {
      const bounds = area.getBoundingClientRect();
      const row = bounds.height / count;
      if (!row) return;
      const top = Math.floor((body.getBoundingClientRect().top - bounds.top) / row);
      const height = Math.ceil(body.clientHeight / row) + 1;
      setRange((old) => (old.top === top && old.height === height ? old : { top, height }));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(area);
    observer.observe(body);
    if (body.firstElementChild) observer.observe(body.firstElementChild);
    body.addEventListener("scroll", measure);
    return () => {
      observer.disconnect();
      body.removeEventListener("scroll", measure);
    };
  }, [count, viewport]);
  // The keyboard's active descendant must stay mounted even when the user
  // scrolls away from it or jumps to the other end of the list.
  return (
    <div ref={list} className="relative" style={{ height: count * rowRem + "rem" }}>
      {launcherRange(count, range.top, range.height, active).map((index) => (
        <div
          key={items[index].id}
          className="absolute inset-x-0 h-11"
          style={{ top: index * rowRem + "rem" }}
        >
          {children(items[index])}
        </div>
      ))}
    </div>
  );
}
