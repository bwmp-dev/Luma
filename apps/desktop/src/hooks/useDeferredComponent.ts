import { useEffect, useState, type ComponentType } from "react";

/** Load on demand and let the caller retry a missing local asset. Keep the
 * loader stable for the lifetime of the screen or dialog. */
export function useDeferredComponent<P extends object>(
  load: () => Promise<ComponentType<P>>,
  enabled = true,
) {
  const [View, setView] = useState<ComponentType<P> | "failed" | null>(null);
  const pending = enabled && View === null;
  useEffect(() => {
    if (!pending) return;
    let active = true;
    void load().then(
      (loaded) => {
        if (active) setView(() => loaded);
      },
      () => {
        if (active) setView("failed");
      },
    );
    return () => {
      active = false;
    };
  }, [load, pending]);
  return { View, retry: () => setView(null) };
}
