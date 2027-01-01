import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

type Props<T> = {
  viewport?: RefObject<HTMLDivElement | null>;
  items: T[];
  label: string;
  className: string;
  children: (item: T) => ReactNode;
};

const BUFFER = 4;
const initial = { columns: 1, stride: 0, gap: 0, first: 0, end: 24, page: 1 };

/** A responsive grid of uniformly sized cards in a shared scroll area.
 * Keep whole rows so CSS still lays out the columns at each breakpoint. */
export function HostGrid<T extends { id: string }>({
  items,
  viewport,
  label,
  className,
  children,
}: Props<T>) {
  const grid = useRef<HTMLUListElement>(null);
  const [layout, setLayout] = useState(initial);
  const [pinned, pin] = useState<string | null>(null);
  const pending = useRef<number | null>(null);
  const count = items.length;
  const firstId = items[0]?.id;

  // Cached hosts can mount with their parent. The viewport ref is attached
  // after child layout effects, so subscribe once the parent has committed.
  useEffect(() => {
    const body = viewport?.current;
    const list = grid.current;
    const card = list?.firstElementChild;
    if (!body || !list || !card) return;
    const measure = () => {
      const height = card.getBoundingClientRect().height;
      if (!height) return;
      const style = getComputedStyle(list);
      const columns = style.gridTemplateColumns.split(" ").length;
      const gap = parseFloat(style.rowGap) || 0;
      const stride = height + gap;
      const top = body.getBoundingClientRect().top - list.getBoundingClientRect().top;
      const total = Math.ceil(count / columns);
      const first =
        count <= 48 ? 0 : Math.min(total, Math.max(0, Math.floor(top / stride) - BUFFER));
      const end =
        count <= 48
          ? total
          : Math.max(0, Math.min(total, Math.ceil((top + body.clientHeight) / stride) + BUFFER));
      const page = Math.max(1, Math.floor(body.clientHeight / stride));
      setLayout((prev) =>
        prev.first === first &&
        prev.end === end &&
        prev.columns === columns &&
        prev.stride === stride &&
        prev.gap === gap &&
        prev.page === page
          ? prev
          : { columns, stride, gap, first, end, page },
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    if (body.firstElementChild) observer.observe(body.firstElementChild);
    observer.observe(list);
    observer.observe(card);
    body.addEventListener("scroll", measure);
    return () => {
      observer.disconnect();
      body.removeEventListener("scroll", measure);
    };
  }, [count, firstId, viewport]);

  const { columns, first, end, page, stride, gap } = layout;
  const total = Math.ceil(count / columns);
  // Tab can enter from either end. Preserve a distant drag source, focused
  // button or menu trigger even when the pointer scrolls the viewport away.
  const rows = new Set([0, total - 1]);
  if (!viewport) for (let row = 0; row < total; row++) rows.add(row);
  if (pinned) {
    const index = items.findIndex((item) => item.id === pinned);
    if (index >= 0) rows.add(Math.floor(index / columns));
  }
  for (let row = first; row < end; row++) rows.add(row);

  useLayoutEffect(() => {
    if (pending.current === null) return;
    const target = grid.current?.querySelector<HTMLButtonElement>(
      `[aria-posinset="${pending.current + 1}"] button`,
    );
    pending.current = null;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [pinned]);

  function navigate(event: React.KeyboardEvent, index: number) {
    if (
      !grid.current ||
      event.defaultPrevented ||
      event.altKey ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.target !== event.currentTarget.querySelector("button")
    )
      return;
    // The user can move again before ResizeObserver delivers a breakpoint change.
    const columns = getComputedStyle(grid.current).gridTemplateColumns.split(" ").length;
    let next: number;
    switch (event.key) {
      case "Home":
        next = 0;
        break;
      case "End":
        next = count - 1;
        break;
      case "ArrowUp":
        next = index - columns;
        break;
      case "ArrowDown":
        next = index + columns;
        break;
      case "ArrowLeft":
        next = index - 1;
        break;
      case "ArrowRight":
        next = index + 1;
        break;
      case "PageUp":
        next = index - columns * page;
        break;
      case "PageDown":
        next = index + columns * page;
        break;
      default:
        return;
    }
    if (next < 0 && event.key === "ArrowUp") return;
    event.preventDefault();
    next = Math.max(0, Math.min(count - 1, next));
    if (index === next) return;
    pending.current = next;
    pin(items[next].id);
  }

  const cards: ReactNode[] = [];
  let cursor = 0;
  for (const row of [...rows].sort((a, b) => a - b)) {
    if (row < 0 || row >= total) continue;
    if (stride && row > cursor) {
      // The grid supplies the two gaps outside this placeholder.
      cards.push(
        <li
          key={"gap-" + row}
          aria-hidden="true"
          className="col-span-full"
          style={{ height: (row - cursor) * stride - gap }}
        />,
      );
    }
    for (let i = row * columns; i < Math.min(count, (row + 1) * columns); i++) {
      const item = items[i];
      const keep = () => pin(item.id);
      cards.push(
        <li
          key={"card-" + item.id}
          className="grid min-w-0 grid-cols-1"
          aria-posinset={i + 1}
          aria-setsize={count}
          onKeyDown={(event) => navigate(event, i)}
          onFocusCapture={keep}
          onContextMenuCapture={keep}
          onDragStartCapture={keep}
        >
          {children(item)}
        </li>,
      );
    }
    cursor = row + 1;
  }

  return (
    <ul ref={grid} aria-label={label} className={"grid grid-cols-1 " + className}>
      {cards}
    </ul>
  );
}
