/*
 * Maps SSH failure categories (from ssh_spawn exit payloads and pre-spawn
 * command rejections) to readable, actionable messages. host-key-changed is
 * treated specially by the UI (a blocking warning), so it is only used as a
 * short label here.
 */

const MESSAGES: Record<string, string> = {
  "host-key-changed":
    "The host key changed since you last connected. This can mean the server was reinstalled — or that the connection is being intercepted. Verify the server before reconnecting.",
  "host-key-rejected":
    "The host key was rejected, so the server could not be verified. Confirm the fingerprint out-of-band before trusting it.",
  "auth-failed": "Authentication failed. Check the username, key reference, or password.",
  "credentials-required":
    "No password is saved for this host, and this connection can't ask for one. Edit the host to save its password, then try again.",
  "connection-lost":
    "The connection to the server was lost. This is usually a network drop or the remote closing the session.",
  "dns-failed":
    "The hostname could not be resolved (DNS lookup failed). Check the address for typos and your network.",
  "host-unreachable":
    "The host is unreachable. Check the address, port, and your network connection.",
  timeout: "The connection timed out before it could be established.",
  "ssh-error": "The SSH session ended with an error. See the terminal output above for details.",
  "key-unavailable":
    "The private key file is missing. Update the key reference to point to a valid key file.",
  "key-passphrase-invalid":
    "The saved passphrase could not decrypt the configured private key. Re-enter the passphrase or import the matching key again.",
  // Reached when a restored session's key or identity password lives in the
  // keystore and it is still locked — common right after launch.
  "keystore-locked":
    "This host's credentials are in the encrypted keystore, which is locked. Unlock it from the Keys screen, then reconnect.",
  "host-key-scan-failed":
    "Luma could not scan the server's host key. Check the address, port, jump-host credentials, and network, then try again.",
  "host-key-file-invalid":
    "Luma's managed known_hosts file could not be read. It may be corrupted or contain an invalid entry. Fix or remove it, then try again.",
  "host-key-scan-required":
    "The scanned host key expired before it was accepted (or the host or port changed). Luma re-scanned the server — verify the newly shown fingerprints before trusting them.",
  "host-key-scan-requires-auth":
    "Luma must authenticate to the trusted jump host before it can verify the next server. Save credentials for the jump host, then try again.",
  "mosh-client-missing":
    "Mosh is not installed on this machine (mosh-client was not found). Install mosh locally to use the Mosh transport.",
  "mosh-server-missing":
    "mosh-server was not found on the remote host. Install mosh on the server, or set a custom mosh-server path in the host settings.",
  "mosh-bootstrap-failed":
    "The remote mosh-server did not report a session. Mosh needs direct UDP reachability — a stalled connection usually means UDP is blocked, and proxy-jump hosts only tunnel the SSH bootstrap.",
};

/** A short human label for a category (used in tabs / compact spots). */
export function sshCategoryLabel(category: string): string {
  switch (category) {
    case "host-key-changed":
      return "Host key changed";
    case "host-key-rejected":
      return "Host key rejected";
    case "auth-failed":
      return "Authentication failed";
    case "credentials-required":
      return "Password needed";
    case "connection-lost":
      return "Connection lost";
    case "dns-failed":
      return "DNS lookup failed";
    case "host-unreachable":
      return "Host unreachable";
    case "timeout":
      return "Connection timed out";
    case "key-unavailable":
      return "Key unavailable";
    case "key-passphrase-invalid":
      return "Passphrase rejected";
    case "keystore-locked":
      return "Keystore locked";
    case "host-key-scan-failed":
      return "Host key scan failed";
    case "host-key-file-invalid":
      return "Host key file invalid";
    case "host-key-scan-required":
      return "Host key rescan required";
    case "host-key-scan-requires-auth":
      return "Jump host authentication required";
    case "mosh-client-missing":
      return "Mosh not installed locally";
    case "mosh-server-missing":
      return "mosh-server missing on host";
    case "mosh-bootstrap-failed":
      return "Mosh bootstrap failed";
    default:
      return "Connection failed";
  }
}

/** A full readable message for an SSH failure. Falls back to the backend's own
 * message (e.g. for invalid-input) when the category is not one we describe. */
export function describeSshError(
  category: string | null | undefined,
  fallback?: string | null,
): string {
  if (category && MESSAGES[category]) return MESSAGES[category];
  return fallback ?? "The SSH connection failed.";
}
