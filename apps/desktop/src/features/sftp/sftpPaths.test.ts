import { assert, test } from "vitest";
import {
  breadcrumbSegments,
  childNameError,
  inferSeparator,
  joinPath,
  parentPath,
  remoteJoin,
} from "../../lib/sftp";

test("a backslash in a Unix name never changes the directory separator", () => {
  const dir = "/data/projects\\archive";
  assert.equal(inferSeparator(dir), "/");
  assert.equal(joinPath(dir, "name.txt", inferSeparator(dir)), dir + "/name.txt");
  assert.equal(remoteJoin(dir, "name.txt"), dir + "/name.txt");
  assert.equal(parentPath("/data/\\", "/"), "/data");
  assert.deepEqual(
    breadcrumbSegments("/data/\\", "/").map((p) => p.label),
    ["/", "data", "\\"],
  );
});

test("ordinary root and drive breadcrumbs have no parents above the root", () => {
  for (const [root, separator] of [
    ["/", "/"],
    ["C:\\", "\\"],
    ["m:\\", "\\"],
  ] as const) {
    assert.equal(parentPath(root, separator), null);
    assert.equal(parentPath(joinPath(root, "projects", separator), separator), root);
    assert.equal(inferSeparator(root), separator);
    assert.equal(breadcrumbSegments(root, separator)[0].path, root);
  }
});

test("a network share is one root with its server, share and both leading slashes", () => {
  const root = "\\\\workstation\\public\\";
  const folder = root + "documents";
  const path = folder + "\\notes";
  assert.deepEqual(
    breadcrumbSegments(path, "\\").map((p) => p.path),
    [root, folder, path],
  );
  assert.equal(parentPath(path, "\\"), folder);
  assert.equal(parentPath(folder, "\\"), root);
  assert.equal(parentPath(root, "\\"), null);
  assert.equal(parentPath(root.slice(0, -1), "\\"), null);
});

test("Windows canonical drive and share prefixes survive navigation", () => {
  for (const [root, label] of [
    ["\\\\?\\C:\\", "C:"],
    ["\\\\?\\UNC\\workstation\\public\\", "\\\\workstation\\public"],
    ["\\\\?\\unc\\srv\\📁\\", "\\\\srv\\📁"],
    ["\\\\?\\Volume{abc}\\", "Volume{abc}"],
  ]) {
    const child = root + "résumé";
    assert.equal(parentPath(root, "\\"), null);
    assert.equal(parentPath(child, "\\"), root);
    assert.deepEqual(breadcrumbSegments(child, "\\"), [
      { path: root, label },
      { path: child, label: "résumé" },
    ]);
  }
});

test("every crumb and Up button round-trip to the same absolute path", () => {
  for (const base of [
    "/",
    "D:\\",
    "\\\\?\\D:\\",
    "\\\\server\\Share\\",
    "\\\\?\\UNC\\srv\\team\\",
  ]) {
    const sep = inferSeparator(base);
    let path = base;
    const expected = [base];
    for (const name of ["hello world", "猫", "documents", "a.b.c", "notes"]) {
      path = joinPath(path, name, sep);
      expected.push(path);
    }
    assert.deepEqual(
      breadcrumbSegments(path + sep, sep).map((p) => p.path),
      expected,
    );
    for (const item of expected.reverse()) {
      assert.equal(path, item);
      path = parentPath(path, sep) ?? "";
    }
    assert.equal(path, "");
  }
});

test("child names cannot point beyond the displayed folder", () => {
  for (const separator of ["/", "\\"] as const) {
    for (const name of ["", ".", "..", "../outside", "/root", "sub/file", "a\0b"]) {
      assert.ok(childNameError(name, separator), JSON.stringify(name));
    }
    for (const name of [".hidden", "zero", " 📁", "a...b", "..old"]) {
      assert.equal(childNameError(name, separator), null);
    }
  }
  for (const name of ["..\\outside", "x:stream", "trailing ", "a*b", "my report.", "NUL.txt"]) {
    assert.ok(childNameError(name, "\\"));
    assert.equal(childNameError(name, "/"), null);
  }
});
