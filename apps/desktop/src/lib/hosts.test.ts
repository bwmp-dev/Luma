import { describe, expect, it } from "vitest";
import { setInvoke } from "../test/tauriMock";
import { saveHost, type HostInput } from "./hosts";

const input: HostInput = {
  vaultId: "vault-1",
  name: "server",
  hostname: "server.example",
  port: 22,
  username: "alice",
  groupId: null,
  authenticationType: "password",
  keyId: null,
  identityId: null,
  proxyJumpHostId: null,
  startupCommand: null,
  workingDirectory: null,
  environment: null,
  tags: [],
  favorite: false,
  tabColor: null,
  transport: "ssh",
  moshServerPath: null,
  moshPortRange: null,
};

function recordInvokes(failOn?: string) {
  const calls: { cmd: string; args: Record<string, unknown> }[] = [];
  setInvoke((cmd, args) => {
    calls.push({ cmd, args });
    if (cmd === failOn) throw { category: "invalid-input", message: "rejected" };
    return { id: cmd === "identity_create" ? "identity-1" : "host-1" };
  });
  return calls;
}

describe("saveHost", () => {
  it("writes only the host when no password was typed", async () => {
    const calls = recordInvokes();
    await saveHost(null, input, "");
    expect(calls).toEqual([{ cmd: "host_create", args: { input } }]);
  });

  it("seals the password in an identity and never sends it with the host", async () => {
    const calls = recordInvokes();
    await saveHost("host-1", input, "s3cret");
    expect(calls.map((call) => call.cmd)).toEqual(["identity_create", "host_update"]);
    expect(calls[0].args.input).toMatchObject({
      vaultId: "vault-1",
      username: "alice",
      password: "s3cret",
    });
    expect(calls[1].args.input).toMatchObject({ identityId: "identity-1", username: null });
    expect(JSON.stringify(calls[1].args)).not.toContain("s3cret");
  });

  it("removes the new identity when the host cannot be saved", async () => {
    const calls = recordInvokes("host_create");
    await expect(saveHost(null, input, "s3cret")).rejects.toMatchObject({ message: "rejected" });
    expect(calls[calls.length - 1]).toEqual({ cmd: "identity_delete", args: { id: "identity-1" } });
  });
});
