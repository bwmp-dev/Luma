import type { TerminalSession } from "../../types";

type Workspace = { sessions: TerminalSession[]; activeSessionId: string | null };

/** The snippets list, palette and final submission share the same eligibility rules. */
export function selectSnippetSession({ sessions, activeSessionId }: Workspace) {
  const session = sessions.find((s) => s.id === activeSessionId);
  if (
    session?.status !== "connected" ||
    session.connectionPrompt ||
    session.connectionState === "reconnecting"
  )
    return undefined;
  return session;
}

export function acceptsSnippet(session: TerminalSession | undefined, hostId: string | null) {
  return !!session && (hostId === null || (session.type === "ssh" && session.hostId === hostId));
}

export type SnippetTarget = { sessionId: string; run: string; title: string };

export function snippetTarget(
  workspace: Workspace,
  hostId: string | null,
  currentRun: (sessionId: string) => string | null,
): SnippetTarget | undefined {
  const session = selectSnippetSession(workspace);
  if (!session || !acceptsSnippet(session, hostId)) return undefined;
  const run = currentRun(session.id);
  if (run) return { sessionId: session.id, run, title: session.title };
}

export function sameTarget(requested: SnippetTarget, current: SnippetTarget | undefined) {
  return current?.sessionId === requested.sessionId && current.run === requested.run;
}
