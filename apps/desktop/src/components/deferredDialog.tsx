import type { ComponentType } from "react";
import { useDeferredComponent } from "../hooks/useDeferredComponent";
import { Modal } from "./Modal";

type DialogProps = { open: boolean; onOpenChange: (open: boolean) => void };

/** Defer both the form and its queries. Closing while loading cancels the
 * pending presentation, including when a different dialog opens next. */
export function deferredDialog<P extends DialogProps>(
  load: () => Promise<ComponentType<P>>,
  { title = "Host tools", keepMounted = false }: { title?: string; keepMounted?: boolean } = {},
) {
  return function DeferredDialog(props: P) {
    const { View, retry } = useDeferredComponent(load, props.open);
    if (View && View !== "failed" && (props.open || keepMounted)) return <View {...props} />;
    if (!props.open) return null;
    return (
      <Modal open onOpenChange={props.onOpenChange} title={title} size="sm">
        {View === "failed" ? (
          <div role="alert" className="flex items-center justify-between gap-3 text-sm">
            <p>Luma couldn’t load this dialog.</p>
            <button type="button" className="text-accent hover:underline" onClick={retry}>
              Retry
            </button>
          </div>
        ) : (
          <p role="status" className="text-sm text-muted">
            Opening…
          </p>
        )}
      </Modal>
    );
  };
}
