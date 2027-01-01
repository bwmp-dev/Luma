/**
 * Keep at most one settings write in flight. Changes while it runs are folded
 * into a fresh snapshot, so a close flush also waits for that last write.
 */
export function createSnapshotWriter(write: () => Promise<void>, debounceMs: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running: Promise<void> | undefined;
  let dirty = false;
  let retry = false;
  let disposed = false;

  function cancelTimer() {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  }

  /** False means the last settings write failed and may be retried. */
  async function flush(): Promise<boolean> {
    cancelTimer();
    if (retry) dirty = true;
    while (!disposed && (dirty || running)) {
      if (!running) {
        cancelTimer();
        dirty = false;
        retry = false;
        running = write()
          .catch(() => {
            // Best effort. Retry on the next change or flush, never in a tight loop.
            retry = true;
          })
          .finally(() => {
            running = undefined;
          });
      }
      await running;
    }
    return !retry;
  }

  return {
    schedule() {
      if (disposed) return;
      dirty = true;
      cancelTimer();
      timer = setTimeout(() => void flush(), debounceMs);
    },
    flush,
    dispose() {
      disposed = true;
      cancelTimer();
    },
  };
}
