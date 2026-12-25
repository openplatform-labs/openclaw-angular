import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { JSDOM } from "jsdom";
import { compile } from "sass";
import { projectRoot } from "../scripts/import-graph.mjs";
import { cascade, parseRules, resolveColor } from "../src/styles/theme-colors.mjs";
import { BOOT_COLORS, insertBootDocument, readBootDocument } from "./boot-document.mjs";
import { indexHtmlTransformer } from "./index-html.mjs";
import { loadOriginalBuild } from "./original-build.mjs";

const INDEX = fs.readFileSync(path.join(projectRoot, "src/index.html"), "utf8");
const { inlineControlUiStatusSidebar } = await loadOriginalBuild();
const parts = readBootDocument(inlineControlUiStatusSidebar);
const { document } = new JSDOM(await indexHtmlTransformer()(INDEX)).window;

const carbon = path.dirname(createRequire(import.meta.url).resolve("@carbon/styles/package.json"));
const styles = parseRules(
  compile(path.join(projectRoot, "src/styles.scss"), {
    loadPaths: [path.join(projectRoot, "node_modules"), path.resolve(carbon, "../..")],
    quietDeps: true,
  }).css,
);
const themes = ["dark", "light"].map((mode) => [
  mode,
  cascade([styles], { "data-theme": mode, "data-theme-mode": mode }),
]);

test("the frame has the colours that the app then has", () => {
  for (const [mode, tokens] of themes) {
    const boot = new Map(Object.entries(BOOT_COLORS[mode]));
    for (const name of boot.keys()) {
      const [frame, app] = [boot, tokens].map((from) => resolveColor(`var(${name})`, from));
      const difference = Math.max(...frame.map((part, index) => Math.abs(part - app[index])));
      assert.ok(difference < 0.5, `${name}, ${mode}: ${frame} instead of ${app}`);
      assert.ok(Math.abs(frame[3] - app[3]) < 0.005, `${name}, ${mode}: ${frame[3]}`);
    }
  }
});

test("the browser colours its own bars like the page", () => {
  for (const [mode, tokens] of themes) {
    const content = document.getElementById(`openclaw-theme-color-${mode}`).content;
    assert.deepEqual(resolveColor(content, tokens), resolveColor("var(--bg)", tokens), mode);
  }
});

test("the frame is inside the element that the app takes over", () => {
  const root = document.querySelector("app-root");
  assert.ok(root.querySelector(".connect-splash--skeleton .connect-splash__main"));
  assert.ok(root.querySelector("textarea#openclaw-boot-composer"));
  assert.equal(document.querySelectorAll("app-root").length, 1);
  // The picture of the sidebar and the page for an app that does not start stay beside it.
  assert.equal(document.getElementById("openclaw-mount-fallback").closest("app-root"), null);
  assert.ok(document.getElementById("openclaw-mount-fallback").hidden);
});

test("nothing of the original start is left over", () => {
  for (const text of Object.values(parts)) {
    assert.doesNotMatch(text, /openclaw-app\b(?!-)/u);
    assert.doesNotMatch(text, /src="[^"]*main\.[jt]s"/u);
  }
  // The theme comes before the styles, so that the first paint has its colours.
  const theme = document.querySelector("head > script");
  assert.match(theme.textContent, /data-theme-mode|themeMode/u);
  const frame = document.getElementById("openclaw-boot-frame");
  assert.ok(theme.compareDocumentPosition(frame) & 4);
});

test("a page without the marks, the gallery, only gets the styles", () => {
  const html = insertBootDocument("<html><head><title>A</title></head><body></body></html>", parts);
  assert.equal(
    html.replace(parts.styles, ""),
    "<html><head>\n<title>A</title></head><body></body></html>",
  );
  assert.throws(
    () => insertBootDocument("<head><!-- openclaw-boot-head --></head>", parts),
    /needs <!-- openclaw-boot-body --> once/u,
  );
});
