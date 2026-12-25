import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createImportGraph, repoRoot } from "../../../../scripts/import-graph.mjs";

const LIMIT = /^export const SESSIONS_PATCH_MANY_MAX_TARGETS = (\d+);$/mu;
const original = path.join(repoRoot, "packages/gateway-protocol/src/schema/sessions-patch.ts");
const substitute = path.join(import.meta.dirname, "sessions-patch.ts");
const graph = createImportGraph();

test("the limit of sessions.patchMany is the one of the protocol", () => {
  const read = (file) => fs.readFileSync(file, "utf8").match(LIMIT)?.[1];
  assert.ok(read(original), "the original no longer declares the limit in this form");
  assert.equal(read(substitute), read(original));
});

test("ui/src gets the number alone, and the package its own schemas", () => {
  const user = path.join(repoRoot, "ui/src/lib/sessions/session-hidden-run-reads.ts");
  const specifier = "../../../../packages/gateway-protocol/src/schema/sessions-patch.js";
  assert.equal(graph.resolve(specifier, user), substitute);
  const neighbour = path.join(path.dirname(original), "sessions.ts");
  assert.equal(graph.resolve("./sessions-patch.js", neighbour), original);
});
