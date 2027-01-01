import { Channel, invoke } from "@tauri-apps/api/core";

/*
 * Typed invoke wrappers for the Phase 6 SFTP backend, mirroring the style of
 * src/lib/ssh.ts and src/lib/portForwards.ts. All types are camelCase; optional
 * fields arrive as `null`. The frontend has NO filesystem access of its own —
 * even "local" browsing goes through backend commands. Secrets are never
 * handled here.
 *
 * Transfers stream a Channel<TransferProgress>. After a transfer starts, runtime
 * errors arrive on that channel as the single terminal event (the invoke itself
 * resolves with the transferId). The backend forgets finished transfers, so the
 * store retains them for the visible queue.
 */

export type SftpKind = "file" | "dir" | "symlink" | "other";

export type SftpEntry = {
  name: string;
  /** Canonical absolute path, using the scope's separator style. */
  path: string;
  kind: SftpKind;
  size: number | null;
  /** Unix seconds, or null when the backend could not read it. */
  modifiedAt: number | null;
  /** Permission string (e.g. "rwxr-xr-x") on remote; often null locally. */
  permissions: string | null;
};

export type DirectoryListing = {
  /** Canonical path the backend resolved (may differ from the requested one). */
  path: string;
  entries: SftpEntry[];
};

export type TransferState =
  | "running"
  | "completed"
  | "failed"
  | "cancelled"
  /** Only used on per-entry ("entry") events for skipped symlinks. */
  | "skipped";

/**
 * Which facet of a directory transfer an event describes. Absent entirely for
 * single-file jobs, whose events carry only the original five fields (legacy).
 *  - "file": progress of the file currently being transferred, plus an
 *    aggregate snapshot of the whole job.
 *  - "aggregate": overall progress; `transferred`=bytesDone, `total`=totalBytes.
 *  - "entry": a per-entry outcome (skipped symlink or failed entry); `filePath`
 *    is the entry's path relative to the transfer root, always using "/".
 */
export type TransferProgressKind = "file" | "aggregate" | "entry";

/** Whole-job snapshot carried on directory "file" events. */
export type TransferAggregate = {
  totalBytes: number;
  bytesDone: number;
  totalFiles: number;
  filesDone: number;
  currentFilePath: string | null;
};

export type TransferProgress = {
  transferId: string;
  transferred: number;
  total: number | null;
  state: TransferState;
  errorMessage: string | null;
  /** Absent on single-file (legacy) events; set on every directory event. */
  progressKind?: TransferProgressKind;
  /** Relative "/"-separated path: current file on "file", entry on "entry". */
  filePath?: string;
  /** Whole-job snapshot; present on directory "file" events. */
  aggregate?: TransferAggregate;
  /** Byte offset a resumed file started at, present on the FIRST "file" (and
   * single-file running) event of a resumed transfer — `transferred` begins at
   * this offset. Absent for transfers that started from the beginning. */
  resumedFrom?: number;
};

export type SftpSessionInfo = { sftpSessionId: string; hostId: string };
export type SftpConnectResult = { sftpSessionId: string; initialPath: string };
export type TransferHandle = { transferId: string };

// Session lifecycle ----------------------------------------------------------

export function sftpConnect(hostId: string): Promise<SftpConnectResult> {
  return invoke<SftpConnectResult>("sftp_connect", { hostId });
}

export function sftpDisconnect(sftpSessionId: string): Promise<void> {
  return invoke<void>("sftp_disconnect", { sftpSessionId });
}

export function sftpSessions(): Promise<SftpSessionInfo[]> {
  return invoke<SftpSessionInfo[]>("sftp_sessions", {});
}

// Remote operations ----------------------------------------------------------

export function sftpList(sessionId: string, path: string): Promise<DirectoryListing> {
  return invoke<DirectoryListing>("sftp_list", { sessionId, path });
}

export function sftpMkdir(sessionId: string, path: string): Promise<void> {
  return invoke<void>("sftp_mkdir", { sessionId, path });
}

export function sftpRename(sessionId: string, from: string, to: string): Promise<void> {
  return invoke<void>("sftp_rename", { sessionId, from, to });
}

export function sftpDelete(sessionId: string, path: string, recursive: boolean): Promise<void> {
  return invoke<void>("sftp_delete", { sessionId, path, recursive });
}

// Local operations (backend-mediated; the frontend has no fs access) ---------

export function localList(path: string | null): Promise<DirectoryListing> {
  return invoke<DirectoryListing>("local_list", { path });
}

/** Drive roots (`C:\`) on Windows; empty everywhere else. */
export function localDrives(): Promise<string[]> {
  return invoke<string[]>("local_drives");
}

export function localMkdir(path: string): Promise<void> {
  return invoke<void>("local_mkdir", { path });
}

export function localRename(from: string, to: string): Promise<void> {
  return invoke<void>("local_rename", { from, to });
}

export function localDelete(path: string, recursive: boolean): Promise<void> {
  return invoke<void>("local_delete", { path, recursive });
}

/**
 * The directory mobile downloads land in. Mobile has no folder picker, so a
 * folder download goes to the app's own Documents directory, which is visible
 * in Files.app. Mobile only — the command is not registered on desktop.
 */
export function sftpMobileDownloadDir(): Promise<string> {
  return invoke<string>("sftp_mobile_download_dir");
}

/**
 * Discard the empty placeholder an iOS save dialog stages in Documents.
 * `saveFileDialog` has no way to ask iOS for a path, so it exports a throwaway
 * empty file and returns where the user put the real one; the placeholder is
 * left behind. No-op when nothing was staged. Mobile only.
 */
export function sftpDiscardSavePlaceholder(fileName: string, savedPath: string): Promise<void> {
  return invoke<void>("sftp_discard_save_placeholder", { fileName, savedPath });
}

// Transfers ------------------------------------------------------------------

export function sftpUpload(
  sessionId: string,
  localPath: string,
  remotePath: string,
  onProgress: (progress: TransferProgress) => void,
): Promise<TransferHandle> {
  const channel = new Channel<TransferProgress>();
  channel.onmessage = onProgress;
  return invoke<TransferHandle>("sftp_upload", {
    sessionId,
    localPath,
    remotePath,
    onProgress: channel,
  });
}

export function sftpDownload(
  sessionId: string,
  remotePath: string,
  localPath: string,
  onProgress: (progress: TransferProgress) => void,
): Promise<TransferHandle> {
  const channel = new Channel<TransferProgress>();
  channel.onmessage = onProgress;
  return invoke<TransferHandle>("sftp_download", {
    sessionId,
    remotePath,
    localPath,
    onProgress: channel,
  });
}

/**
 * Copy a file or directory directly between two connected hosts. The bytes
 * stream through the app; nothing is written to the local filesystem. The two
 * sessions may belong to the same host.
 */
export function sftpCopy(
  sourceSessionId: string,
  sourcePath: string,
  destSessionId: string,
  destPath: string,
  onProgress: (progress: TransferProgress) => void,
): Promise<TransferHandle> {
  const channel = new Channel<TransferProgress>();
  channel.onmessage = onProgress;
  return invoke<TransferHandle>("sftp_copy", {
    sourceSessionId,
    sourcePath,
    destSessionId,
    destPath,
    onProgress: channel,
  });
}

export type AttachUploadResult = { remotePath: string };

/**
 * Upload a local file to the host's private staging directory
 * (~/.luma/attachments) over a short-lived SFTP session, returning the
 * absolute remote path. Used by the terminal "Attach file" action; unlike
 * sftpUpload this resolves only after the transfer has fully completed.
 */
export function terminalAttachUpload(
  hostId: string,
  localPath: string,
  fileName?: string,
): Promise<AttachUploadResult> {
  return invoke<AttachUploadResult>("terminal_attach_upload", {
    hostId,
    localPath,
    fileName: fileName ?? null,
  });
}

export function sftpCancel(transferId: string): Promise<void> {
  return invoke<void>("sftp_cancel", { transferId });
}

export function sftpForgetTransfers(transferIds: string[]): Promise<void> {
  return invoke<void>("sftp_forget_transfers", { transferIds });
}

/**
 * Retry the failed / incomplete entries of a finished transfer. Returns a NEW
 * transferId that owns the retry — the caller must rebind its queue row to it
 * for any subsequent cancel or progress handling. Rejects with invalid-input
 * "unknown transfer", "transfer is still running", or "transfer has no failed
 * or incomplete entries to retry".
 */
export function sftpRetry(
  transferId: string,
  onProgress: (progress: TransferProgress) => void,
): Promise<TransferHandle> {
  const channel = new Channel<TransferProgress>();
  channel.onmessage = onProgress;
  return invoke<TransferHandle>("sftp_retry", {
    transferId,
    onProgress: channel,
  });
}

// Formatting + path helpers --------------------------------------------------

const BYTE_UNITS = ["KiB", "MiB", "GiB", "TiB", "PiB"];

/** Human-readable byte size. Defensive against null / negative / non-finite. */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 100 ? 0 : 1)} ${BYTE_UNITS[unit]}`;
}

/** Format a transfer rate in bytes/second. */
export function formatRate(bytesPerSecond: number): string {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return "";
  return `${formatBytes(bytesPerSecond)}/s`;
}

/** Format a unix-seconds timestamp defensively (null / bogus -> em dash). */
export function formatModified(unixSeconds: number | null | undefined): string {
  if (unixSeconds == null || !Number.isFinite(unixSeconds) || unixSeconds <= 0) {
    return "—";
  }
  const date = new Date(unixSeconds * 1000);
  if (Number.isNaN(date.getTime())) return "—";
  const now = Date.now();
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleString(undefined, {
    year: sameYear ? undefined : "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Passthrough for the backend permission string (null -> em dash). */
export function formatPermissions(permissions: string | null | undefined): string {
  return permissions && permissions.length > 0 ? permissions : "—";
}

type Separator = "/" | "\\";

/** Canonical Unix names can contain backslashes. Only Windows drive and
 * share prefixes determine the local separator. Remote paths always use /. */
export function inferSeparator(path: string): Separator {
  return path.startsWith("\\\\") || /^[a-z]:\\/i.test(path) ? "\\" : "/";
}

/** A name must identify exactly one child under the destination's rules.
 * Keep Unix names literal, including leading spaces and backslashes. */
export function childNameError(name: string, separator: Separator): string | null {
  if (!name || name === "." || name === ".." || name.includes("/") || name.includes("\0")) {
    return "Enter one file or folder name, without a path.";
  }
  if (separator === "\\") {
    if (
      /[\\:*?"<>|]/.test(name) ||
      Array.from(name).some((c) => c.charCodeAt(0) < 32) ||
      /[. ]$/.test(name)
    ) {
      return 'Windows names cannot contain \\ / : * ? " < > | or end in a space or period.';
    }
    if (/^(?:con|prn|aux|nul|(?:com|lpt)[1-9¹²³]) *(?:\.|$)/i.test(name)) {
      return "This name is reserved by Windows.";
    }
  }
  return null;
}

/** Join a directory and a child name using the given separator. */
export function joinPath(base: string, name: string, separator: "/" | "\\"): string {
  if (base.endsWith(separator)) return `${base}${name}`;
  return `${base}${separator}${name}`;
}

/** Join within the remote scope (always "/"). */
export function remoteJoin(base: string, name: string): string {
  return joinPath(base, name, "/");
}

const VERBATIM_UNC_ROOT = /^\\\\\?\\UNC\\([^\\]+)\\([^\\]+)(?:\\|$)/i;
const DRIVE_ROOT = /^(\\\\\?\\)?([A-Za-z]:)(?:\\|$)/;
const UNC_ROOT = /^\\\\([^\\?][^\\]*)\\([^\\]+)(?:\\|$)/;

/**
 * The root of a Windows path, with its trailing separator, and the label shown
 * for it. Covers drives ("C:\"), shares ("\\server\share\") and the verbatim
 * forms of both ("\\?\C:\", "\\?\UNC\server\share\"), which the backend returns
 * for shares and over-long paths. The verbatim prefix stays on `root` so every
 * path derived from it remains valid.
 */
function windowsRoot(path: string): { root: string; label: string } | null {
  const verbatimUnc = VERBATIM_UNC_ROOT.exec(path);
  if (verbatimUnc) {
    const [, server, share] = verbatimUnc;
    return {
      root: verbatimUnc[0].endsWith("\\") ? verbatimUnc[0] : verbatimUnc[0] + "\\",
      label: `\\\\${server}\\${share}`,
    };
  }
  const drive = DRIVE_ROOT.exec(path);
  if (drive) {
    const [, verbatim = "", letter] = drive;
    return { root: `${verbatim}${letter}\\`, label: letter };
  }
  const volume = /^\\\\\?\\(Volume\{[^\\}]+\})(?:\\|$)/i.exec(path);
  if (volume) return { root: path.slice(0, 4) + volume[1] + "\\", label: volume[1] };
  const unc = UNC_ROOT.exec(path);
  if (unc) {
    const [, server, share] = unc;
    return { root: `\\\\${server}\\${share}\\`, label: `\\\\${server}\\${share}` };
  }
  return null;
}

/**
 * Parent of a canonical path, or null when already at a root. Derived purely by
 * string operations on the canonical path so it works for both "/" (remote /
 * unix) and "\" (Windows) styles, including drive and share roots.
 */
export function parentPath(path: string, separator: "/" | "\\"): string | null {
  const trimmed = separator === "/" ? path.replace(/\/+$/, "") : path.replace(/[/\\]+$/, "");
  const index = trimmed.lastIndexOf(separator);
  if (separator === "/") {
    if (index < 0) return null;
    return index === 0 ? "/" : trimmed.slice(0, index);
  }
  const root = windowsRoot(path);
  if (!root) return index > 0 ? trimmed.slice(0, index) : null;
  if (trimmed.length < root.root.length) return null;
  return index < root.root.length ? root.root : trimmed.slice(0, index);
}

/**
 * Split a canonical path into clickable breadcrumb segments. Each segment
 * carries the absolute path to navigate to when clicked.
 */
export function breadcrumbSegments(
  path: string,
  separator: "/" | "\\",
): { label: string; path: string }[] {
  const segments: { label: string; path: string }[] = [];
  if (separator === "/") {
    segments.push({ label: "/", path: "/" });
    const parts = path.split("/").filter(Boolean);
    let acc = "";
    for (const part of parts) {
      acc = `${acc}/${part}`;
      segments.push({ label: part, path: acc });
    }
    return segments;
  }
  const root = windowsRoot(path);
  if (!root) return [{ label: path, path }];
  segments.push({ label: root.label, path: root.root });
  let acc = root.root;
  for (const part of path.slice(root.root.length).split("\\").filter(Boolean)) {
    acc = acc.endsWith("\\") ? `${acc}${part}` : `${acc}\\${part}`;
    segments.push({ label: part, path: acc });
  }
  return segments;
}
