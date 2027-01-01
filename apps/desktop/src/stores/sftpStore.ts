import { create } from "zustand";
import { parseLumaError } from "../lib/hosts";
import { queryClient } from "../lib/queryClient";
import { getAllSettings, setSetting } from "../lib/settings";
import { SETTING_KEYS } from "../types";
import { DEFAULT_VIEW_PREFS, parseViewPrefs, type ViewPrefs } from "../features/sftp/viewPrefs";
import {
  inferSeparator,
  joinPath,
  remoteJoin,
  sftpCancel,
  sftpConnect,
  sftpCopy,
  sftpDisconnect,
  sftpDownload,
  sftpForgetTransfers,
  sftpRetry,
  sftpUpload,
  type SftpEntry,
  type TransferAggregate,
  type TransferProgress,
  type TransferState,
} from "../lib/sftp";

/*
 * SFTP runtime state. Directory listings live in TanStack Query (keys
 * ["sftp-list", sessionId, path] and ["local-list", path]); this store only
 * holds session metadata, the two browser panes, and the transfer queue.
 *
 * Each pane points at an endpoint independently — this computer, a connected
 * host, or nothing yet — so files move local <-> host in either direction and
 * host -> host. Only one pane may be local at a time (there is no local-to-local
 * transfer), which also lets a single localPath serve whichever pane holds it.
 * Terminal sessions are entirely separate: transfers are backend tasks and
 * nothing here touches terminalManager.
 */

export type SftpSessionStatus = "connecting" | "connected" | "error";

export type SftpSession = {
  sftpSessionId: string;
  hostId: string;
  status: SftpSessionStatus;
  /** Current remote directory (canonical). */
  remotePath: string;
  errorCategory: string | null;
  errorMessage: string | null;
};

export type PaneSide = "left" | "right";

/** What a browser pane is pointed at. */
export type PaneEndpoint =
  | { kind: "none" }
  | { kind: "local" }
  | { kind: "remote"; sessionId: string };

/** An endpoint that can take part in a transfer (a pane that is not empty). */
export type TransferEndpoint = Exclude<PaneEndpoint, { kind: "none" }>;

export const OTHER_SIDE: Record<PaneSide, PaneSide> = {
  left: "right",
  right: "left",
};

export type TransferKind = "up" | "down" | "copy";

/** A per-entry outcome recorded from a directory job's "entry" events: a skipped
 * symlink or a failed individual file. `path` is relative to the transfer root. */
export type TransferEntryOutcome = {
  path: string;
  state: "skipped" | "failed";
  errorMessage: string | null;
};

/** Cap on the per-entry outcomes one directory job retains. A job over a tree
 * with many unreadable files would otherwise grow this list without bound, and
 * it is rendered in an expandable list — the count below it stays exact. */
const MAX_ENTRY_OUTCOMES = 500;
const MAX_FINISHED_TRANSFERS = 128;
const MAX_CONCURRENT_TRANSFERS = 4;

export type TransferRecord = {
  /** Local queue phase before a backend handle or first event arrives. */
  phase?: "queued" | "starting";
  cancelRequested?: boolean;
  transferId: string;
  kind: TransferKind;
  name: string;
  /** Source path, in the source endpoint's separator style. */
  sourcePath: string;
  /** Destination path, in the destination endpoint's separator style. */
  destPath: string;
  /** Session the bytes come from; null when the source is this computer. */
  sourceSessionId: string | null;
  /** Session the bytes go to; null when the destination is this computer. */
  destSessionId: string | null;
  /** True when this transfer's source is a directory (aggregate progress). */
  isDirectory: boolean;
  /** Destination directory whose listing to refresh when the transfer completes. */
  targetDir: string;
  transferred: number;
  total: number | null;
  state: TransferState;
  errorMessage: string | null;
  /** Whole-job snapshot for directory transfers (null for single files). */
  aggregate: TransferAggregate | null;
  /** Skipped / failed per-entry outcomes from a directory job's entry events,
   * capped at MAX_ENTRY_OUTCOMES; the counters below stay exact. */
  entries: TransferEntryOutcome[];
  skippedOutcomes: number;
  failedOutcomes: number;
  /** Byte offset a resumed transfer started at (from a `resumedFrom` progress
   * event), or null when it started from the beginning. Drives the "resumed" tag. */
  resumedFrom: number | null;
  startedAt: number;
  /** For a simple live speed readout (bytes/sec), updated on each event. */
  lastTickAt: number;
  lastTickBytes: number;
  rate: number;
};

/** Metadata for one queued transfer, known before the invoke resolves. */
type TransferMeta = {
  kind: TransferKind;
  name: string;
  sourcePath: string;
  destPath: string;
  sourceSessionId: string | null;
  destSessionId: string | null;
  targetDir: string;
  isDirectory: boolean;
};

/**
 * Files put on the SFTP clipboard by a "Copy" action, plus where they came
 * from. The endpoint is captured at copy time so a paste still knows its source
 * after the user has navigated elsewhere or switched the pane to another host.
 *
 * Entries are a snapshot, not a live reference: a file deleted between copy and
 * paste fails that one transfer with a backend error, which is the same outcome
 * as any other stale path and is reported on the transfer row.
 */
export type SftpClipboard = {
  source: TransferEndpoint;
  files: SftpEntry[];
  /** Directory the files were copied FROM, used to detect a paste back into the
   * same folder (which the backend rejects as identical source/dest). */
  sourceDir: string;
};

/** One transfer request covering every file dropped on / sent to a destination. */
export type TransferRequest = {
  source: TransferEndpoint;
  dest: TransferEndpoint;
  files: SftpEntry[];
  /** Destination directory the files land in. */
  destDir: string;
  /** Separator style of `destDir` (always "/" for a remote destination). */
  destSeparator: "/" | "\\";
};

type SideRecord<T> = Record<PaneSide, T>;

type SftpState = {
  sessions: Record<string, SftpSession>;
  /** What each pane is pointed at. */
  panes: SideRecord<PaneEndpoint>;
  /** In-flight connect per pane (hostId being connected). */
  connecting: SideRecord<string | null>;
  connectError: SideRecord<{ category: string; message: string } | null>;
  /** True once a screen has applied its default pane layout. */
  initialized: boolean;
  /** Which pane the single-pane mobile browser is showing. */
  mobileSide: PaneSide;

  /** Current local directory (canonical); null until the first listing. */
  localPath: string | null;

  /** Ordered transfer queue; running rows plus a bounded finished history. */
  transfers: TransferRecord[];

  /** Files held by the last "Copy", or null when nothing is on the clipboard.
   * Deliberately app-level rather than per-pane: copying in one pane and
   * pasting in the other is the point. */
  clipboard: SftpClipboard | null;

  /** Listing presentation (sort + hidden files). Loaded from settings once and
   * persisted on change; the browsers read it directly. */
  viewPrefs: ViewPrefs;
  /** True once the persisted prefs have been read (or failed to read), so a
   * browser mounting early does not save the defaults over a stored value. */
  viewPrefsLoaded: boolean;

  /** Apply the default pane layout once. Desktop has a local pane; mobile does
   * not (the local_* commands are not registered there). */
  initPanes: (options: { localAvailable: boolean }) => void;
  connect: (hostId: string, side?: PaneSide) => Promise<void>;
  setMobileSide: (side: PaneSide) => void;
  /** Point a pane at this computer (rejected when the other pane is local). */
  setPaneLocal: (side: PaneSide) => void;
  /** Disconnect / empty a pane, closing its session if the other pane is not
   * also using it. */
  clearPane: (side: PaneSide) => Promise<void>;
  reconnect: (sessionId: string) => Promise<void>;
  clearConnectError: (side: PaneSide) => void;

  setRemotePath: (sessionId: string, path: string) => void;
  setLocalPath: (path: string) => void;
  /** Mark a session errored after a backend-initiated failure (e.g. sftp-failed). */
  markSessionError: (sessionId: string, category: string, message: string) => void;

  /** Queue a transfer of the given files between two endpoints. */
  transfer: (request: TransferRequest) => void;

  /** Put files on the clipboard, replacing whatever was there. */
  copyToClipboard: (source: TransferEndpoint, files: SftpEntry[], sourceDir: string) => void;
  clearClipboard: () => void;
  /**
   * Paste the clipboard into a directory. Returns the names that would be
   * overwritten so the caller can confirm first (and re-call with
   * `force: true`), or null when the paste cannot run at all — nothing copied,
   * or the destination is the folder the files came from.
   */
  pasteInto: (
    dest: TransferEndpoint,
    destDir: string,
    destSeparator: "/" | "\\",
    options?: { force?: boolean },
  ) => string[] | null;

  /** Read persisted view preferences once at startup. */
  loadViewPrefs: () => Promise<void>;
  /** Update and persist view preferences. */
  setViewPrefs: (prefs: ViewPrefs) => void;

  cancelTransfer: (transferId: string) => void;
  retryTransfer: (transferId: string) => void;
  clearFinished: () => void;
};

function invalidateTarget(record: TransferRecord) {
  const key = record.destSessionId
    ? ["sftp-list", record.destSessionId, record.targetDir]
    : ["local-list", record.targetDir];
  void queryClient.invalidateQueries({ queryKey: key });
}

const isTerminal = (state: TransferState) => state !== "running";

/** Whole-job byte total for a record, preferring the aggregate snapshot so
 * directory rows show overall (not current-file) progress. */
function overallBytes(record: Pick<TransferRecord, "transferred" | "aggregate">): number {
  return record.aggregate ? record.aggregate.bytesDone : record.transferred;
}

/** True when the transfer reads from or writes to the given session. */
function touchesSession(record: TransferRecord, sessionId: string): boolean {
  return record.sourceSessionId === sessionId || record.destSessionId === sessionId;
}

/** The pane holding a session, if any. */
function sideForSession(panes: SideRecord<PaneEndpoint>, sessionId: string): PaneSide | null {
  if (panes.left.kind === "remote" && panes.left.sessionId === sessionId) {
    return "left";
  }
  if (panes.right.kind === "remote" && panes.right.sessionId === sessionId) {
    return "right";
  }
  return null;
}

export const useSftpStore = create<SftpState>((set, get) => {
  function forgetTransferRecords(records: TransferRecord[]) {
    const transferIds = records
      .map((record) => record.transferId)
      .filter((transferId) => !transferId.startsWith("pending-"));
    if (transferIds.length > 0) {
      void sftpForgetTransfers(transferIds).catch(() => {});
    }
  }

  function pruneFinishedHistory() {
    const finished = get().transfers.filter((transfer) => isTerminal(transfer.state));
    const removeCount = finished.length - MAX_FINISHED_TRANSFERS;
    if (removeCount <= 0) return;

    const removed = finished.slice(0, removeCount);
    const removedIds = new Set(removed.map((transfer) => transfer.transferId));
    set((state) => ({
      transfers: state.transfers.filter((transfer) => !removedIds.has(transfer.transferId)),
    }));
    forgetTransferRecords(removed);
  }

  /**
   * Apply a streamed progress event to the matching active record.
   *
   * Single-file jobs emit only the original five fields (progressKind absent)
   * and are handled exactly as before. Directory jobs additionally emit:
   *  - "file": current-file progress + an aggregate snapshot (drives the row).
   *  - "aggregate": overall progress (transferred=bytesDone, total=totalBytes).
   *  - "entry": a skipped symlink or failed entry — recorded in `entries`
   *    WITHOUT touching the row's running state or byte counters.
   */
  function applyProgress(progress: TransferProgress) {
    const current = get().transfers.find((row) => row.transferId === progress.transferId);
    if (!current || current.phase || isTerminal(current.state)) return;
    // Per-entry outcomes are collected into the row's detail list; they never
    // move the aggregate progress or flip the job's own state.
    if (progress.progressKind === "entry") {
      set((state) => ({
        transfers: state.transfers.map((record) =>
          record.transferId === progress.transferId
            ? {
                ...record,
                isDirectory: true,
                entries:
                  record.entries.length >= MAX_ENTRY_OUTCOMES
                    ? record.entries
                    : [
                        ...record.entries,
                        {
                          path: progress.filePath ?? "",
                          state: progress.state === "skipped" ? "skipped" : "failed",
                          errorMessage: progress.errorMessage,
                        },
                      ],
                skippedOutcomes: record.skippedOutcomes + (progress.state === "skipped" ? 1 : 0),
                failedOutcomes: record.failedOutcomes + (progress.state === "skipped" ? 0 : 1),
              }
            : record,
        ),
      }));
      return;
    }

    const isDirEvent = progress.progressKind !== undefined;

    set((state) => {
      const now = Date.now();

      const transfers = state.transfers.map((record) => {
        if (record.transferId !== progress.transferId) return record;

        // Directory rows track overall bytes (from the aggregate snapshot or an
        // "aggregate" event); single-file rows track the file's own bytes. An
        // "aggregate" event carries no snapshot object, so fold its byte totals
        // into the retained snapshot to keep the text line and bar in sync.
        let aggregate = progress.aggregate ?? record.aggregate;
        if (progress.progressKind === "aggregate" && aggregate) {
          aggregate = {
            ...aggregate,
            bytesDone: progress.transferred,
            totalBytes: progress.total ?? aggregate.totalBytes,
          };
        }
        const nextBytes =
          progress.progressKind === "aggregate"
            ? progress.transferred
            : aggregate
              ? aggregate.bytesDone
              : progress.transferred;
        const nextTotal =
          progress.progressKind === "aggregate"
            ? (progress.total ?? record.total)
            : aggregate
              ? aggregate.totalBytes
              : (progress.total ?? record.total);
        const prevBytes = overallBytes(record);
        if (progress.state === "running" && nextBytes < prevBytes) return record;
        const elapsed = (now - record.lastTickAt) / 1000;
        const delta = nextBytes - prevBytes;
        const rate = elapsed > 0 && delta > 0 ? delta / elapsed : record.rate;
        return {
          ...record,
          isDirectory: record.isDirectory || isDirEvent,
          transferred: nextBytes,
          total: nextTotal,
          state: progress.state,
          errorMessage: progress.errorMessage,
          aggregate,
          // A resumed transfer reports its starting offset once; keep it sticky.
          resumedFrom: progress.resumedFrom ?? record.resumedFrom,
          lastTickAt: now,
          lastTickBytes: nextBytes,
          rate,
        };
      });
      return { transfers };
    });
    if (isTerminal(progress.state)) {
      const record = get().transfers.find((t) => t.transferId === progress.transferId);
      if (record && record.targetDir) invalidateTarget(record);
      pruneFinishedHistory();
      pump();
    }
  }

  /** Dispatch to the invoke matching the endpoint pair. */
  function invokeTransfer(meta: TransferMeta, onProgress: (progress: TransferProgress) => void) {
    if (meta.kind === "up") {
      return sftpUpload(meta.destSessionId as string, meta.sourcePath, meta.destPath, onProgress);
    }
    if (meta.kind === "down") {
      return sftpDownload(
        meta.sourceSessionId as string,
        meta.sourcePath,
        meta.destPath,
        onProgress,
      );
    }
    return sftpCopy(
      meta.sourceSessionId as string,
      meta.sourcePath,
      meta.destSessionId as string,
      meta.destPath,
      onProgress,
    );
  }

  /** The metadata needed to re-run or retry an existing row. */
  function metaOf(record: TransferRecord): TransferMeta {
    return {
      kind: record.kind,
      name: record.name,
      sourcePath: record.sourcePath,
      destPath: record.destPath,
      sourceSessionId: record.sourceSessionId,
      destSessionId: record.destSessionId,
      targetDir: record.targetDir,
      isDirectory: record.isDirectory,
    };
  }

  function queued(
    meta: TransferMeta,
    transferId = "pending-" + crypto.randomUUID(),
  ): TransferRecord {
    return {
      ...meta,
      transferId,
      state: "running",
      phase: "queued",
      transferred: 0,
      total: null,
      errorMessage: null,
      aggregate: null,
      entries: [],
      skippedOutcomes: 0,
      failedOutcomes: 0,
      resumedFrom: null,
      startedAt: 0,
      lastTickAt: 0,
      lastTickBytes: 0,
      rate: 0,
    };
  }

  // Include queued destinations so a later batch cannot overwrite a file
  // another worker is still copying. Remote paths are scoped to a session.
  function reserve(rows: TransferRecord[]) {
    const key = (row: TransferRecord) => JSON.stringify([row.destSessionId, row.destPath]);
    const taken = new Set(
      get()
        .transfers.filter((row) => row.state === "running")
        .map(key),
    );
    for (const row of rows) {
      const dest = key(row);
      if (taken.has(dest)) {
        row.state = "failed";
        row.phase = undefined;
        row.errorMessage = "A transfer to this destination is already queued or running.";
      } else taken.add(dest);
    }
  }

  function updateRow(id: string, changes: Partial<TransferRecord>) {
    set((state) => ({
      transfers: state.transfers.map((row) =>
        row.transferId === id ? { ...row, ...changes } : row,
      ),
    }));
  }

  function requestCancel(id: string) {
    updateRow(id, { cancelRequested: true });
    void sftpCancel(id).catch(() => updateRow(id, { cancelRequested: false }));
  }

  // The channel can deliver progress before the invoke returns. Bind once,
  // including for an entry event, and never recreate a cleared or cancelled row.
  async function dispatch(row: TransferRecord) {
    const id = row.transferId;
    let bound: string | undefined;
    function bind(next: string) {
      if (bound) return bound === next;
      bound = next;
      const current = get().transfers.find((t) => t.transferId === id);
      if (!current || current.phase !== "starting") {
        void sftpCancel(next).catch(() => {});
        return false;
      }
      updateRow(id, { transferId: next, phase: undefined });
      if (current.cancelRequested) requestCancel(next);
      return true;
    }
    const progress = (event: TransferProgress) => {
      if (bind(event.transferId)) applyProgress(event);
    };
    try {
      const handle = await (id.startsWith("pending-")
        ? invokeTransfer(row, progress)
        : sftpRetry(id, progress));
      bind(handle.transferId);
    } catch (error) {
      if (bound || !get().transfers.some((t) => t.transferId === id && t.phase === "starting"))
        return;
      updateRow(id, {
        phase: undefined,
        state: "failed",
        errorMessage: parseLumaError(error).message,
      });
      pruneFinishedHistory();
      pump();
    }
  }

  // A resolved invoke only acknowledges dispatch. Keep the slot occupied
  // until the job actually finishes, fails or its session closes.
  function pump() {
    const rows = get().transfers;
    let slots = MAX_CONCURRENT_TRANSFERS;
    for (const row of rows) if (row.state === "running" && row.phase !== "queued") slots--;
    if (slots <= 0) return;
    const start: TransferRecord[] = [];
    const now = Date.now();
    const transfers = rows.map((row) => {
      if (row.phase !== "queued" || slots <= 0) return row;
      slots--;
      const next: TransferRecord = { ...row, phase: "starting", startedAt: now, lastTickAt: now };
      start.push(next);
      return next;
    });
    if (!start.length) return;
    set({ transfers });
    for (const row of start) void dispatch(row);
  }

  /** Detach a pane from its endpoint, returning the session that is now unused
   * and should be closed (null when the other pane still holds it). */
  function detachPane(side: PaneSide): string | null {
    const state = get();
    const endpoint = state.panes[side];
    set({ panes: { ...state.panes, [side]: { kind: "none" } } });
    if (endpoint.kind !== "remote") return null;
    const other = state.panes[OTHER_SIDE[side]];
    const stillUsed = other.kind === "remote" && other.sessionId === endpoint.sessionId;
    return stillUsed ? null : endpoint.sessionId;
  }

  /** Close a session and drop it from the store, cancelling its transfers. */
  async function closeSession(sessionId: string) {
    // Optimistically mark this session's running transfers cancelled — the
    // backend cancels them as it tears down the ssh child.
    set((state) => ({
      transfers: state.transfers.map((record) =>
        touchesSession(record, sessionId) && record.state === "running"
          ? { ...record, phase: undefined, state: "cancelled" as TransferState }
          : record,
      ),
      // Files copied from this session can no longer be read, so drop them
      // rather than leaving a Paste that would fail on every entry.
      clipboard:
        state.clipboard?.source.kind === "remote" && state.clipboard.source.sessionId === sessionId
          ? null
          : state.clipboard,
    }));
    pruneFinishedHistory();
    pump();
    await sftpDisconnect(sessionId).catch(() => {});
    set((state) => {
      const sessions = { ...state.sessions };
      delete sessions[sessionId];
      return { sessions };
    });
  }

  return {
    sessions: {},
    panes: { left: { kind: "none" }, right: { kind: "none" } },
    connecting: { left: null, right: null },
    connectError: { left: null, right: null },
    initialized: false,
    // Matches connect()'s default side, so a connection started elsewhere
    // (e.g. the command palette) lands on the pane mobile is showing.
    mobileSide: "right",
    localPath: null,
    transfers: [],
    clipboard: null,
    viewPrefs: DEFAULT_VIEW_PREFS,
    viewPrefsLoaded: false,

    initPanes: ({ localAvailable }) => {
      if (get().initialized) return;
      set((state) => ({
        initialized: true,
        panes: localAvailable ? { ...state.panes, left: { kind: "local" } } : state.panes,
      }));
    },

    connect: async (hostId, side = "right") => {
      set((state) => ({
        connecting: { ...state.connecting, [side]: hostId },
        connectError: { ...state.connectError, [side]: null },
      }));
      try {
        const { sftpSessionId, initialPath } = await sftpConnect(hostId);
        const released = detachPane(side);
        set((state) => ({
          connecting: { ...state.connecting, [side]: null },
          panes: {
            ...state.panes,
            [side]: { kind: "remote", sessionId: sftpSessionId },
          },
          sessions: {
            ...state.sessions,
            [sftpSessionId]: {
              sftpSessionId,
              hostId,
              status: "connected",
              remotePath: initialPath,
              errorCategory: null,
              errorMessage: null,
            },
          },
        }));
        if (released) await closeSession(released);
      } catch (error) {
        const parsed = parseLumaError(error);
        set((state) => ({
          connecting: { ...state.connecting, [side]: null },
          connectError: { ...state.connectError, [side]: parsed },
        }));
      }
    },

    setMobileSide: (side) => set({ mobileSide: side }),

    setPaneLocal: (side) => {
      // Only one pane may be local: there is no local-to-local transfer.
      if (get().panes[OTHER_SIDE[side]].kind === "local") return;
      const released = detachPane(side);
      set((state) => ({
        panes: { ...state.panes, [side]: { kind: "local" } },
        connectError: { ...state.connectError, [side]: null },
      }));
      if (released) void closeSession(released);
    },

    clearPane: async (side) => {
      const released = detachPane(side);
      set((state) => ({
        connectError: { ...state.connectError, [side]: null },
      }));
      if (released) await closeSession(released);
    },

    reconnect: async (sessionId) => {
      const session = get().sessions[sessionId];
      if (!session) return;
      const side = sideForSession(get().panes, sessionId) ?? "right";
      // Drop the dead session, then connect fresh to the same host in place.
      detachPane(side);
      await closeSession(sessionId);
      await get().connect(session.hostId, side);
    },

    clearConnectError: (side) =>
      set((state) => ({
        connectError: { ...state.connectError, [side]: null },
      })),

    setRemotePath: (sessionId, path) =>
      set((state) => {
        const session = state.sessions[sessionId];
        if (!session) return {};
        return {
          sessions: {
            ...state.sessions,
            [sessionId]: { ...session, remotePath: path },
          },
        };
      }),

    setLocalPath: (path) => set({ localPath: path }),

    markSessionError: (sessionId, category, message) =>
      set((state) => {
        const session = state.sessions[sessionId];
        if (!session) return {};
        return {
          sessions: {
            ...state.sessions,
            [sessionId]: {
              ...session,
              status: "error",
              errorCategory: category,
              errorMessage: message,
            },
          },
        };
      }),

    transfer: ({ source, dest, files, destDir, destSeparator }) => {
      // Local to local is not a transfer the backend performs, and the UI keeps
      // both panes from being local at once.
      if (source.kind === "local" && dest.kind === "local") return;
      const sourceSessionId = source.kind === "remote" ? source.sessionId : null;
      const destSessionId = dest.kind === "remote" ? dest.sessionId : null;
      const kind: TransferKind =
        source.kind === "local" ? "up" : dest.kind === "local" ? "down" : "copy";
      // Files AND directories are accepted; the backend recurses directories.
      const batch = files.map((file) =>
        queued({
          kind,
          name: file.name,
          sourcePath: file.path,
          destPath:
            dest.kind === "remote"
              ? remoteJoin(destDir, file.name)
              : joinPath(destDir, file.name, destSeparator),
          sourceSessionId,
          destSessionId,
          targetDir: destDir,
          isDirectory: file.kind === "dir",
        }),
      );
      reserve(batch);
      set((state) => ({ transfers: [...state.transfers, ...batch] }));
      pruneFinishedHistory();
      pump();
    },

    copyToClipboard: (source, files, sourceDir) => {
      if (files.length === 0) return;
      set({ clipboard: { source, files: [...files], sourceDir } });
    },

    clearClipboard: () => set({ clipboard: null }),

    pasteInto: (dest, destDir, destSeparator, options = {}) => {
      const clipboard = get().clipboard;
      if (!clipboard || !destDir) return null;
      // Local-to-local is not a transfer the backend performs; the UI already
      // keeps both panes from being local, and mobile has no local pane at all.
      if (clipboard.source.kind === "local" && dest.kind === "local") return null;
      // Pasting into the folder the files came from would ask the backend to
      // copy a path onto itself, which it rejects. Nothing sensible to do here
      // (there is no "copy 2" naming), so the action is simply unavailable.
      const sameEndpoint =
        clipboard.source.kind === dest.kind &&
        (clipboard.source.kind !== "remote" ||
          dest.kind !== "remote" ||
          clipboard.source.sessionId === dest.sessionId);
      if (sameEndpoint && clipboard.sourceDir === destDir) return null;

      if (!options.force) {
        // Overwrites happen without backend prompting, so surface collisions
        // from the destination's cached listing and let the caller confirm.
        const destKey =
          dest.kind === "remote" ? ["sftp-list", dest.sessionId, destDir] : ["local-list", destDir];
        const listing = queryClient.getQueryData<{ entries: SftpEntry[] }>(destKey);
        const existing = new Set((listing?.entries ?? []).map((e) => e.name));
        const collisions = clipboard.files
          .filter((file) => existing.has(file.name))
          .map((file) => file.name);
        if (collisions.length > 0) return collisions;
      }

      get().transfer({
        source: clipboard.source,
        dest,
        files: clipboard.files,
        destDir,
        destSeparator,
      });
      // The clipboard persists after a paste, matching a file manager: the same
      // copy can be dropped into several folders without re-copying.
      return [];
    },

    loadViewPrefs: async () => {
      if (get().viewPrefsLoaded) return;
      try {
        const settings = await getAllSettings();
        set({
          viewPrefs: parseViewPrefs(settings[SETTING_KEYS.sftpViewPrefs]),
          viewPrefsLoaded: true,
        });
      } catch {
        // First run or unreadable settings: the defaults already in state apply.
        set({ viewPrefsLoaded: true });
      }
    },

    setViewPrefs: (prefs) => {
      set({ viewPrefs: prefs, viewPrefsLoaded: true });
      void setSetting(SETTING_KEYS.sftpViewPrefs, prefs).catch(() => {
        // Persistence is best-effort; the in-memory preference still applies
        // for this run, matching the other preference stores.
      });
    },

    cancelTransfer: (transferId) => {
      const row = get().transfers.find((t) => t.transferId === transferId);
      if (!row) {
        void sftpCancel(transferId).catch(() => {});
        return;
      }
      if (row.state !== "running" || row.cancelRequested) return;
      if (row.phase === "queued") {
        updateRow(transferId, { phase: undefined, state: "cancelled" });
        pruneFinishedHistory();
      } else if (row.phase === "starting") updateRow(transferId, { cancelRequested: true });
      else requestCancel(transferId);
    },

    retryTransfer: (transferId) => {
      const record = get().transfers.find((t) => t.transferId === transferId);
      if (!record || (record.state !== "failed" && record.state !== "cancelled")) return;
      const replacement = queued(metaOf(record), transferId);
      reserve([replacement]);
      set((state) => ({
        transfers: [...state.transfers.filter((row) => row !== record), replacement],
      }));
      pump();
    },

    clearFinished: () => {
      const finished = get().transfers.filter((transfer) => isTerminal(transfer.state));
      forgetTransferRecords(finished);
      set((state) => ({
        transfers: state.transfers.filter((transfer) => !isTerminal(transfer.state)),
      }));
    },
  };
});

/** Count of transfers currently running (for the title-bar badge). */
export function selectActiveTransferCount(state: SftpState): number {
  return state.transfers.filter((t) => t.state === "running").length;
}

/** True when any transfer for the given session is still running. */
export function selectRunningForSession(transfers: TransferRecord[], sessionId: string): number {
  return transfers.filter((t) => touchesSession(t, sessionId) && t.state === "running").length;
}

/** The session a pane is showing, or null when it is empty or local. */
export function selectPaneSession(state: SftpState, side: PaneSide): SftpSession | null {
  const endpoint = state.panes[side];
  return endpoint.kind === "remote" ? (state.sessions[endpoint.sessionId] ?? null) : null;
}

/** Derive the local separator from the current local path (defaults to "/"). */
export function localSeparator(localPath: string | null): "/" | "\\" {
  return localPath ? inferSeparator(localPath) : "/";
}

/**
 * Whether a Paste into `destDir` of `dest` would do anything, so the action can
 * be hidden or disabled rather than failing silently. Mirrors pasteInto's own
 * guards: something copied, not local-to-local, and not the source folder.
 */
export function selectCanPaste(
  clipboard: SftpClipboard | null,
  dest: PaneEndpoint,
  destDir: string,
): boolean {
  if (!clipboard || dest.kind === "none" || !destDir) return false;
  if (clipboard.source.kind === "local" && dest.kind === "local") return false;
  const sameEndpoint =
    clipboard.source.kind === dest.kind &&
    (clipboard.source.kind !== "remote" ||
      dest.kind !== "remote" ||
      clipboard.source.sessionId === dest.sessionId);
  return !(sameEndpoint && clipboard.sourceDir === destDir);
}

/** Label for the paste action, naming what is on the clipboard ("Paste 3
 * items") so it is clear what a stale clipboard would drop. */
export function describeClipboard(clipboard: SftpClipboard | null): string {
  if (!clipboard) return "Paste";
  if (clipboard.files.length === 1) return `Paste “${clipboard.files[0].name}”`;
  return `Paste ${clipboard.files.length} items`;
}
