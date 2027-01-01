import { expect, it, vi } from "vitest";
import { invoke } from "../../test/tauriMock";
import { createdTerminals } from "../../test/xtermMock";
import { SPAWN_ABANDONED, terminalManager } from "./terminalManager";

// Keep this in its own module so a previous session cannot warm the runtime.
it("abandons a tab closed while its terminal runtime is loading", async () => {
  const opening = terminalManager.createSession(
    "cold-close",
    { kind: "local", ref: undefined },
    {
      onTitle: vi.fn(),
      onExit: vi.fn(),
      onSearchRequested: vi.fn(),
      onSshAuthenticated: vi.fn(),
      onSshPrompt: vi.fn(),
      onSshProgress: vi.fn(),
      onRemoteOs: vi.fn(),
    },
  );
  terminalManager.dispose("cold-close");

  await expect(opening).rejects.toThrow(SPAWN_ABANDONED);
  expect(createdTerminals).toHaveLength(0);
  expect(invoke).not.toHaveBeenCalled();
});
