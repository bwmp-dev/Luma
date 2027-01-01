import { create } from "zustand";
import { neededVariables, substituteVariables, type Snippet } from "../lib/snippets";
import { terminalManager } from "../features/terminal/terminalManager";
import { useSessionStore } from "./sessionStore";
import { useSnippetHostRunStore } from "./snippetHostRunStore";
import { useUiStore } from "./uiStore";
import { sameTarget, snippetTarget, type SnippetTarget } from "../features/snippets/snippetTarget";

/*
 * Coordinates snippet insertion. Both the snippets screen and the command
 * palette dispatch through here so variable prompting and terminal writes go
 * through one path — and always through terminalManager, never React state.
 */

export type SnippetMode = "insert" | "run" | "hosts";

export type PendingSnippet = {
  snippet: Snippet;
  mode: SnippetMode;
  variables: string[];
  target: SnippetTarget | null;
};

type SnippetRunState = {
  /** Set while awaiting variable values; drives the prompt dialog. */
  pending: PendingSnippet | null;
  notice: string | null;
  request: (snippet: Snippet, mode: SnippetMode) => void;
  submit: (values: Record<string, string>) => void;
  cancel: () => void;
  invalidate: (pending: PendingSnippet) => void;
};

function currentTarget(snippet: Snippet) {
  return snippetTarget(useSessionStore.getState(), snippet.hostId, terminalManager.getBackendId);
}

function write(target: SnippetTarget | null, command: string, mode: SnippetMode, name: string) {
  if (mode === "hosts") {
    useSnippetHostRunStore.getState().open(command, name);
    return;
  }
  if (!target) return;
  const ui = useUiStore.getState();
  ui.setTerminalSearchOpen(false);
  ui.showTerminal();
  if (mode === "run") {
    terminalManager.sendInput(target.sessionId, command.replace(/\r?\n/g, "\r") + "\r");
  } else {
    terminalManager.insertText(target.sessionId, command);
  }
}

export const useSnippetRunStore = create<SnippetRunState>((set, get) => ({
  pending: null,
  notice: null,

  request: (snippet, mode) => {
    const target = mode === "hosts" ? null : (currentTarget(snippet) ?? null);
    if (mode !== "hosts" && !target) {
      set({ pending: null, notice: "Choose a connected terminal for this snippet and try again." });
      return;
    }
    const variables = neededVariables(snippet);
    if (!variables.length) {
      if (get().pending || get().notice) set({ pending: null, notice: null });
      write(target, snippet.command, mode, snippet.name);
      return;
    }
    set({ pending: { snippet, mode, variables, target }, notice: null });
  },

  submit: (values) => {
    const pending = get().pending;
    if (!pending) return;
    // A shortcut can change panes or restart a session while the prompt is
    // open. Recheck here even if React hasn't rendered the change yet.
    if (pending.target && !sameTarget(pending.target, currentTarget(pending.snippet))) {
      get().invalidate(pending);
      return;
    }
    const command = substituteVariables(pending.snippet.command, values);
    write(pending.target, command, pending.mode, pending.snippet.name);
    set({ pending: null });
  },

  invalidate: (pending) => {
    if (get().pending !== pending) return;
    set({
      pending: null,
      notice:
        "The target terminal changed. No text was sent. Choose the snippet again to continue.",
    });
  },
  cancel: () => set({ pending: null, notice: null }),
}));
