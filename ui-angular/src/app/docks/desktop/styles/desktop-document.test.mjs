import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { test } from "node:test";

// From desktop-document-styles.test.ts of ui/src.
test("a window uses fixed inset sizing without viewport height units", async () => {
  const folder = new URL("./", import.meta.url);
  const names = (await readdir(folder)).filter((name) => name.endsWith(".css"));
  const styles = await Promise.all(names.map((name) => readFile(new URL(name, folder), "utf8")));
  const all = styles.join("\n");
  const rule = /\.desktop-document\s*\{([^}]*)\}/u.exec(all)?.[1] ?? "";
  assert.match(rule, /position: fixed/u);
  assert.match(rule, /inset: 0/u);
  assert.doesNotMatch(all, /\d(?:dvh|svh|lvh|vh)\b/u);
});
