import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { repoRoot } from "../../../../../scripts/import-graph.mjs";

const read = (file) => fs.readFileSync(file, "utf8");
const original = read(
  path.join(repoRoot, "ui/src/components/terminal/terminal-panel-session-boot.ts"),
);
const substitute = read(path.join(import.meta.dirname, "terminal-panel-session-boot.ts"));

/** Without the imports, and without the lines that create the emulator. */
function body(text) {
  const start = text.indexOf("type TerminalSink =");
  const from = text.search(/^ {2}const (?:\{ createTerminalDefaultColor|renderer = )/mu);
  const to = text.indexOf("  if (!params.isCurrent()) {\n    disposeTerminalController");
  assert.ok(0 < start && start < from && from < to);
  return { shared: text.slice(start, from) + text.slice(to), emulator: text.slice(from, to) };
}

const terminalOptions = (text) =>
  /\{\n +parent,[\s\S]+?params\.shouldFocusOnOpen[^;]+/u.exec(text)[0];

test("the substitute differs from ui/src only in where the emulator comes from", () => {
  const [source, ours] = [body(original), body(substitute)];
  assert.equal(ours.shared, source.shared);
  assert.equal(terminalOptions(ours.emulator), terminalOptions(source.emulator));
});
