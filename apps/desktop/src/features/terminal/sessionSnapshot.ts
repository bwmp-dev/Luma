import { SERIAL_BAUD_MIN, SERIAL_BAUD_MAX } from "../../lib/serial";
import { createSnapshotWriter } from "./snapshotWriter";
import { normalizeSplitSizes } from "./paneTree";
import type {
  PaneNode,
  RestoreDescriptor,
  SplitDirection,
  TerminalSession,
  WorkspaceTab,
} from "../../types";
import { SETTING_KEYS } from "../../types";
import { setSetting } from "../../lib/settings";
import { useSessionStore } from "../../stores/sessionStore";
import { getCurrentWindow } from "@tauri-apps/api/window";

/*
 * Versioned, metadata-only snapshot of the workspace: every tab, its split-pane
 * layout (structure + sizes), and each pane's RestoreDescriptor (how to
 * re-spawn it). Terminal bytes and scrollback are NEVER captured — restore
 * re-runs the descriptor from scratch. Because the snapshot is written
 * continuously (debounced), an unexpected crash simply leaves the latest
 * snapshot on disk, which is restored on the next launch (that is the crash
 * recovery).
 */

/** A pane-tree leaf carries its RestoreDescriptor instead of a live sessionId. */
export type SnapshotPaneNode =
  | { kind: "leaf"; restore: RestoreDescriptor }
  | {
      kind: "split";
      direction: SplitDirection;
      children: SnapshotPaneNode[];
      sizes: number[];
    };

export type SnapshotTab = { root: SnapshotPaneNode; activePaneIndex?: number };

export type WorkspaceSnapshot = {
  version: 1;
  tabs: SnapshotTab[];
  activeTabIndex: number;
};

const SNAPSHOT_VERSION = 1 as const;
const DEBOUNCE_MS = 500;

export function serializeNode(
  node: PaneNode,
  sessions: TerminalSession[],
): SnapshotPaneNode | null {
  const descriptors = new Map(sessions.map((session) => [session.id, session.restore]));
  return serializeTree(node, (leaf) => descriptors.get(leaf.sessionId));
}

/**
 * Convert a live pane tree into its snapshot form. Leaves whose session has no
 * restore descriptor are dropped and their splits collapse (mirrors removeLeaf
 * so the remaining layout stays valid). Returns null when the whole subtree has
 * nothing restorable.
 */
function serializeTree(
  node: PaneNode,
  describe: (leaf: Extract<PaneNode, { kind: "leaf" }>) => RestoreDescriptor | undefined,
): SnapshotPaneNode | null {
  if (node.kind === "leaf") {
    const restore = describe(node);
    return restore ? { kind: "leaf", restore } : null;
  }

  const children: SnapshotPaneNode[] = [];
  const sizes: number[] = [];
  node.children.forEach((child, i) => {
    const serialized = serializeTree(child, describe);
    if (serialized) {
      children.push(serialized);
      sizes.push(node.sizes[i]);
    }
  });

  if (children.length === 0) return null;
  if (children.length === 1) return children[0];

  return {
    kind: "split",
    direction: node.direction,
    children,
    sizes: normalizeSplitSizes(sizes),
  };
}

/** Serialize the workspace (tabs + active tab + each pane's restore descriptor)
 * into a versioned snapshot. Reads only the slices that matter, so writing it
 * back can never rewrite terminal content. */
export function serializeWorkspace(
  tabs: WorkspaceTab[],
  sessions: TerminalSession[],
  activeTabId: string | null,
): WorkspaceSnapshot {
  const descriptors = new Map(sessions.map((session) => [session.id, session.restore]));
  const snapTabs: SnapshotTab[] = [];
  let activeTabIndex = 0;
  for (const tab of tabs) {
    let savedPanes = 0;
    let activePaneIndex = 0;
    const root = serializeTree(tab.root, (leaf) => {
      const restore = descriptors.get(leaf.sessionId);
      if (restore) {
        if (leaf.id === tab.activePaneId) activePaneIndex = savedPanes;
        savedPanes++;
      }
      return restore;
    });
    if (!root) continue;
    if (tab.id === activeTabId) activeTabIndex = snapTabs.length;
    snapTabs.push({ root, activePaneIndex });
  }
  return { version: SNAPSHOT_VERSION, tabs: snapTabs, activeTabIndex };
}

// --- Validation (first-run / corrupt snapshots must fail closed) ---

/** A persisted workspace attach. The name is re-validated by the backend on
 * every spawn; this only rejects structurally wrong snapshots. */
function isMultiplexerAttach(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const attach = value as {
    multiplexer?: unknown;
    sessionName?: unknown;
    create?: unknown;
  };
  if (attach.multiplexer !== "tmux" && attach.multiplexer !== "zellij") return false;
  if (typeof attach.sessionName !== "string" || attach.sessionName.length === 0) {
    return false;
  }
  return attach.create === undefined || typeof attach.create === "boolean";
}

function isRestoreDescriptor(value: unknown): value is RestoreDescriptor {
  if (!value || typeof value !== "object") return false;
  const kind = (value as { kind?: unknown }).kind;
  if (kind === "local") {
    const ref = (value as { ref?: unknown }).ref;
    if (ref === undefined) return true;
    if (!ref || typeof ref !== "object") return false;
    const shell = ref as Record<string, unknown>;
    return (
      (shell.kind === "shell" || shell.kind === "profile") &&
      typeof shell.id === "string" &&
      shell.id.trim() !== ""
    );
  }
  if (kind === "ssh") {
    // hostId is required; the display strings are optional so pre-existing
    // snapshots (hostId only) still validate. When present they must be strings.
    const ssh = value as {
      hostId?: unknown;
      title?: unknown;
      connectionTarget?: unknown;
      tabColor?: unknown;
      multiplexer?: unknown;
    };
    if (typeof ssh.hostId !== "string") return false;
    if (ssh.title !== undefined && typeof ssh.title !== "string") return false;
    if (ssh.connectionTarget !== undefined && typeof ssh.connectionTarget !== "string") {
      return false;
    }
    // tabColor is optional; when present it must be a string or null.
    if (ssh.tabColor !== undefined && ssh.tabColor !== null && typeof ssh.tabColor !== "string") {
      return false;
    }
    // The workspace attach is optional, but a malformed one must fail closed:
    // it is replayed into a spawn on restore.
    if (ssh.multiplexer !== undefined && !isMultiplexerAttach(ssh.multiplexer)) {
      return false;
    }
    return true;
  }
  if (kind === "serial") {
    const config = (value as { config?: unknown }).config;
    if (!config || typeof config !== "object") return false;
    const { path, baudRate, dataBits, parity, stopBits, flowControl } = config as Record<
      string,
      unknown
    >;
    return (
      typeof path === "string" &&
      path.trim() !== "" &&
      typeof baudRate === "number" &&
      Number.isInteger(baudRate) &&
      baudRate >= SERIAL_BAUD_MIN &&
      baudRate <= SERIAL_BAUD_MAX &&
      (dataBits === undefined ||
        dataBits === 5 ||
        dataBits === 6 ||
        dataBits === 7 ||
        dataBits === 8) &&
      (parity === undefined || parity === "none" || parity === "odd" || parity === "even") &&
      (stopBits === undefined || stopBits === 1 || stopBits === 2) &&
      (flowControl === undefined ||
        flowControl === "none" ||
        flowControl === "software" ||
        flowControl === "hardware")
    );
  }
  return false;
}

export function isSnapshotNode(value: unknown): value is SnapshotPaneNode {
  if (!value || typeof value !== "object") return false;
  const kind = (value as { kind?: unknown }).kind;
  if (kind === "leaf") {
    return isRestoreDescriptor((value as { restore?: unknown }).restore);
  }
  if (kind === "split") {
    const children = (value as { children?: unknown }).children;
    const sizes = (value as { sizes?: unknown }).sizes;
    const direction = (value as { direction?: unknown }).direction;
    return (
      (direction === "row" || direction === "column") &&
      Array.isArray(children) &&
      children.length > 0 &&
      children.every(isSnapshotNode) &&
      Array.isArray(sizes) &&
      sizes.length === children.length
    );
  }
  return false;
}

function normalizedNode(node: SnapshotPaneNode): SnapshotPaneNode {
  if (node.kind === "leaf") return node;
  return {
    ...node,
    sizes: normalizeSplitSizes(node.sizes),
    children: node.children.map(normalizedNode),
  };
}

function paneCount(node: SnapshotPaneNode): number {
  return node.kind === "leaf" ? 1 : node.children.reduce((sum, child) => sum + paneCount(child), 0);
}

function selectedIndex(value: unknown, length: number): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < length
    ? value
    : 0;
}

/** Parse a raw settings value into a validated snapshot, or null when it is
 * absent, the wrong version, or malformed. Never throws. */
export function parseSnapshot(raw: unknown): WorkspaceSnapshot | null {
  if (!raw || typeof raw !== "object") return null;
  const record = raw as {
    version?: unknown;
    tabs?: unknown;
    activeTabIndex?: unknown;
  };
  if (record.version !== SNAPSHOT_VERSION || !Array.isArray(record.tabs)) {
    return null;
  }
  const tabs: SnapshotTab[] = [];
  for (const tab of record.tabs) {
    if (!isSnapshotNode(tab?.root)) return null;
    const root = normalizedNode(tab.root);
    tabs.push({ root, activePaneIndex: selectedIndex(tab.activePaneIndex, paneCount(root)) });
  }
  const activeTabIndex = selectedIndex(record.activeTabIndex, tabs.length);
  return { version: SNAPSHOT_VERSION, tabs, activeTabIndex };
}

// --- Persistence controller (debounced writes + flush on close) ---

function currentSnapshot(): WorkspaceSnapshot {
  const { tabs, sessions, activeTabId } = useSessionStore.getState();
  return serializeWorkspace(tabs, sessions, activeTabId);
}

async function writeSnapshot(): Promise<void> {
  await setSetting(SETTING_KEYS.workspaceSnapshot, currentSnapshot());
}

/**
 * Subscribe to workspace changes and persist the snapshot to the device-local
 * `workspace.snapshot` setting: debounced during normal use and flushed
 * immediately when the window is closing. Writes go straight through
 * `setSetting` (not React Query) so continuous snapshots never invalidate the
 * settings cache — and because the write touches no session state, it cannot
 * feed back into a persistence loop. Returns a cleanup function.
 */
export function startSnapshotPersistence(): () => void {
  let disposed = false;
  const writer = createSnapshotWriter(writeSnapshot, DEBOUNCE_MS);
  const { schedule } = writer;

  // Only the tabs / active tab / sessions slices affect the snapshot; ignore
  // any other store churn to avoid needless writes.
  let prevTabs = useSessionStore.getState().tabs;
  let prevActive = useSessionStore.getState().activeTabId;
  let prevSessions = useSessionStore.getState().sessions;
  const unsubscribe = useSessionStore.subscribe((state) => {
    if (
      state.tabs === prevTabs &&
      state.activeTabId === prevActive &&
      state.sessions === prevSessions
    ) {
      return;
    }
    prevTabs = state.tabs;
    prevActive = state.activeTabId;
    prevSessions = state.sessions;
    schedule();
  });

  // Persist the current state right away — including an empty snapshot when
  // there are zero tabs, so closing everything then quitting clears stale tabs.
  schedule();

  // Flush the latest snapshot before the window closes, then let the close go
  // through. Two Windows constraints shape this sequence, and satisfying only
  // one of them leaves the close button inert:
  //   1. The real close must be *deferred* (setTimeout) so it runs after this
  //      prevented close-request returns — a recursive close issued from inside
  //      the active native callback is dropped.
  //   2. The close-requested listener must be *removed* before that real close.
  //      Re-issuing the close while the listener is still registered means the
  //      request is intercepted again and silently ignored on Windows, so the
  //      window never actually closes.
  let closing = false;
  let unlistenClose: (() => void) | undefined;
  const win = getCurrentWindow();
  void win
    .onCloseRequested(async (event) => {
      event.preventDefault();
      if (closing) return;
      closing = true;
      try {
        await writer.flush();
        window.setTimeout(() => {
          // Detach before the final close so the re-issued request isn't
          // swallowed by this still-active listener (see note 2 above).
          unlistenClose?.();
          unlistenClose = undefined;
          void win.close().catch(() => {
            closing = false;
          });
        }, 0);
      } catch {
        // Keep shutdown retryable if either persistence or the window API
        // fails instead of leaving the close button permanently inert.
        closing = false;
      }
    })
    .then((unlisten) => {
      if (disposed) unlisten();
      else unlistenClose = unlisten;
    })
    .catch(() => {
      // onCloseRequested may be unavailable in non-Tauri contexts (tests).
    });

  // Last-ditch best-effort flush for hard reloads/navigations.
  const onBeforeUnload = () => {
    void writer.flush();
  };
  window.addEventListener("beforeunload", onBeforeUnload);

  return () => {
    disposed = true;
    writer.dispose();
    unsubscribe();
    unlistenClose?.();
    window.removeEventListener("beforeunload", onBeforeUnload);
  };
}
