type Edges = Pick<DOMRect, "left" | "right">;

/** Reveal just the clipped edge, leaving the rest of the workspace in place. */
export function revealDistance(strip: Edges, tab: Edges): number {
  if (tab.left < strip.left || tab.right - tab.left > strip.right - strip.left) {
    return tab.left - strip.left;
  }
  return Math.max(0, tab.right - strip.right);
}

export function revealTab(strip: HTMLElement, button: HTMLElement) {
  // Include the close button and the gap between controls.
  const tab = button.parentElement;
  if (!tab) return;
  const delta = revealDistance(strip.getBoundingClientRect(), tab.getBoundingClientRect());
  if (delta) strip.scrollLeft += delta;
}

/** Width can change independently of the window when a session reports a title
 * or an active transfer adds a button to the title bar. */
export function watchTabStrip(strip: HTMLElement) {
  const selected = strip.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
  if (selected) revealTab(strip, selected);
  const observer = new ResizeObserver(() => {
    const target = strip.querySelector<HTMLElement>("button:focus") ?? selected;
    if (target) revealTab(strip, target);
  });
  observer.observe(strip);
  for (const child of strip.children) observer.observe(child);
  return () => observer.disconnect();
}

export function wheelDistance(
  event: Pick<
    WheelEvent,
    "deltaX" | "deltaY" | "deltaMode" | "ctrlKey" | "metaKey" | "shiftKey" | "altKey"
  >,
  page: number,
): number {
  // Leave horizontal trackpad input, Shift+wheel and browser zoom alone.
  if (event.deltaX || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return 0;
  const step = event.deltaMode === 2 ? page : event.deltaMode === 1 ? 16 : 1;
  return event.deltaY * step;
}
