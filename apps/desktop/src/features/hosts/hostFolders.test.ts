import { assert, test } from "vitest";
import type { Host, HostGroup } from "../../lib/hosts";
import { hostFolderView, parentChoices } from "./hostFolders";

const group = (id: string, parentId: string | null = null): HostGroup => ({
  vaultId: "personal",
  id,
  parentId,
  name: id,
  sortOrder: 0,
});

const host = (groupId: string | null, index: number): Host => ({
  vaultId: "personal",
  osId: null,
  osPrettyName: null,
  tabColor: null,
  transport: "ssh",
  moshServerPath: null,
  moshPortRange: null,
  isEphemeral: false,
  id: String(index),
  name: "Storage " + index,
  hostname: "example.invalid",
  port: 22,
  groupId,
  username: null,
  authenticationType: "key",
  tags: [],
  favorite: false,
  keyId: null,
  identityId: null,
  proxyJumpHostId: null,
  startupCommand: null,
  workingDirectory: null,
  environment: null,
});

const groups = [
  group("east", "work"),
  group("notes"),
  group("lab", "east"),
  group("west", "work"),
  group("work"),
  group("extra", "lab"),
];
const hosts = ["work", "lab", null, "notes", "west", "extra", "lab"].map(host);

test("folder counts include nested hosts but report only direct subfolders", () => {
  const { folders, visibleHosts } = hostFolderView(hosts, groups, null);
  assert.deepEqual(
    folders.map((f) => [f.id, f.subgroups, f.containedHosts]),
    [
      ["notes", 0, 1],
      ["work", 2, 5],
    ],
  );
  assert.deepEqual(visibleHosts, hosts);
  const work = hostFolderView(hosts, groups, "work");
  assert.deepEqual(
    work.folders.map((f) => [f.id, f.subgroups, f.containedHosts]),
    [
      ["east", 1, 3],
      ["west", 0, 1],
    ],
  );
  assert.deepEqual(work.visibleHosts, [hosts[0], hosts[1], hosts[4], hosts[5], hosts[6]]);
  const lab = hostFolderView(hosts, groups, "lab");
  assert.deepEqual(
    lab.breadcrumbs.map((g) => g.id),
    ["work", "east", "lab"],
  );
  assert.deepEqual(lab.visibleHosts, [hosts[1], hosts[5], hosts[6]]);
});

test("a removed current folder returns to the root and cannot be used for new hosts", () => {
  assert.deepEqual(hostFolderView(hosts, groups, "removed"), hostFolderView(hosts, groups, null));
});

test("parent choices exclude the branch being moved, in any listing order", () => {
  assert.deepEqual(
    parentChoices(groups, "east").map((g) => g.id),
    ["notes", "west", "work"],
  );
  assert.deepEqual(
    parentChoices(groups, "work").map((g) => g.id),
    ["notes"],
  );
  assert.deepEqual(parentChoices(groups, undefined), groups);
});

test("deep trees do not require recursive walks or one host scan per folder", () => {
  const depth = 12_000;
  const tree = Array.from({ length: depth }, (_, i) => group(String(i), i ? String(i - 1) : null));
  const entries = tree.map(({ id }, index) => host(id, index));
  const root = hostFolderView(entries, tree, null);
  assert.equal(root.folders[0].containedHosts, depth);
  const last = hostFolderView(entries, tree, String(depth - 1));
  assert.equal(last.breadcrumbs.length, depth);
  assert.deepEqual(last.visibleHosts, [entries[entries.length - 1]]);
  assert.deepEqual(parentChoices(tree, "0"), []);
});
