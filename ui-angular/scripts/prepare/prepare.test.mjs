import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { createImportGraph, mirrorOf, projectRoot, repoRoot } from "../import-graph.mjs";
import { listManifests } from "./declarations.mjs";
import { withLock } from "./lock.mjs";
import { replaceDirectory } from "./replace-directory.mjs";
import { generateValidators, listProtocolSources } from "./validators.mjs";

function temporaryDirectory(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "prepare-ui-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}

function writeFiles(root, files) {
  for (const [name, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
}

test("replaceDirectory adds, updates and removes files and leaves equal ones untouched", (t) => {
  const root = temporaryDirectory(t);
  const [staged, target] = [path.join(root, "staged"), path.join(root, "target")];
  writeFiles(target, { "a/same": "1", "a/old": "1", changed: "1", kept: "1" });
  writeFiles(staged, { "a/same": "1", changed: "2", "b/new": "3" });
  const before = fs.statSync(path.join(target, "a/same")).ino;

  assert.deepEqual(replaceDirectory(staged, target, { keep: ["kept"] }), {
    changed: 2,
    removed: 1,
  });

  assert.equal(fs.statSync(path.join(target, "a/same")).ino, before);
  assert.equal(fs.readFileSync(path.join(target, "changed"), "utf8"), "2");
  assert.equal(fs.readFileSync(path.join(target, "b/new"), "utf8"), "3");
  assert.ok(fs.existsSync(path.join(target, "kept")));
  assert.ok(!fs.existsSync(path.join(target, "a/old")));
});

test("withLock runs one holder at a time and releases after a failure", async (t) => {
  const file = path.join(temporaryDirectory(t), "nested/lock");
  t.mock.method(console, "log", () => {});
  const order = [];
  const first = withLock(file, async () => {
    order.push("first starts");
    await new Promise((resolve) => setTimeout(resolve, 50));
    order.push("first ends");
    throw new Error("failed");
  });
  const second = withLock(file, async () => order.push("second"));
  await assert.rejects(first, /failed/u);
  await second;
  assert.deepEqual(order, ["first starts", "first ends", "second"]);
  assert.ok(!fs.existsSync(file));
});

test("withLock takes over the lock of a process that is gone", async (t) => {
  const file = path.join(temporaryDirectory(t), "lock");
  const { pid } = spawnSync(process.execPath, ["-e", ""]);
  fs.writeFileSync(file, String(pid));
  assert.equal(await withLock(file, async () => "ran"), "ran");
});

test("the gateway protocol gets every check that its modules import, and they work", async (t) => {
  // Inside ui-angular, because the bundled generators import packages of its node_modules.
  fs.mkdirSync(path.join(projectRoot, "tmp"), { recursive: true });
  const output = fs.mkdtempSync(path.join(projectRoot, "tmp/validators-test-"));
  t.after(() => fs.rmSync(output, { recursive: true, force: true }));
  t.mock.method(console, "log", () => {});
  const directory = "packages/gateway-protocol/src/compiled/protocol.generated";
  const inRepo = fs.existsSync(path.join(repoRoot, directory));
  await generateValidators(output);
  assert.equal(fs.existsSync(path.join(repoRoot, directory)), inRepo);

  const graph = createImportGraph({ substitute: false, generated: output });
  const checks = listProtocolSources().flatMap((file) =>
    graph.edges(file).filter(({ specifier }) => specifier.includes("/protocol.generated/")),
  );
  assert.ok(checks.length > 20);
  assert.deepEqual(
    checks.filter(({ target }) => !target).map(({ specifier }) => specifier),
    [],
  );

  const { isPresenceQueryParams } = await import(
    pathToFileURL(path.join(mirrorOf(output), directory, "schema-presence.js")).href
  );
  assert.equal(isPresenceQueryParams({ action: "list" }), true);
  assert.equal(isPresenceQueryParams({ action: "unknown" }), false);
});

test("the channels page knows every channel detail manifest", () => {
  const spec = fs.readFileSync(
    path.join(projectRoot, "src/app/pages/channels/state/detail-presentation.spec.ts"),
    "utf8",
  );
  const manifests = listManifests()
    .filter((file) => path.basename(file) === "control-ui.channel-detail.json")
    .map((file) => path.relative(repoRoot, file));
  assert.ok(manifests.length > 0);
  assert.deepEqual(
    manifests.filter((file) => !spec.includes(file)),
    [],
  );
});
