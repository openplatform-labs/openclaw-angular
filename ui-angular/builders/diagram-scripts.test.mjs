import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { context } from "esbuild";
import {
  buildControlUiCspHeader,
  computeInlineScriptHashes,
} from "../../src/gateway/control-ui-csp.ts";
import { projectRoot, repoRoot } from "../scripts/import-graph.mjs";
import { createDiagramScripts } from "./diagram-scripts.mjs";
import { indexHtmlTransformer } from "./index-html.mjs";
import { repoSourcesPlugin } from "./repo-sources-plugin.mjs";

const renderer = path.join(repoRoot, "packages/mermaid-renderer");
const INDEX = '<!doctype html><html lang="en"><head></head><body></body></html>';

async function bundle(t, entry, diagrams) {
  const build = await context({
    absWorkingDir: projectRoot,
    outdir: projectRoot,
    entryPoints: { app: entry },
    bundle: true,
    format: "esm",
    splitting: true,
    write: false,
    metafile: true,
    logLevel: "silent",
    plugins: [repoSourcesPlugin({ entry, diagrams })],
  });
  t.after(() => build.dispose());
  return build;
}

const named = ({ outputFiles }, pattern) =>
  outputFiles.filter((file) => pattern.test(path.basename(file.path)));

test("the scripts of the diagram frame are files of their own, on every rebuild", async (t) => {
  const build = await bundle(t, path.join(renderer, "src/renderer.ts"), createDiagramScripts());
  const first = await build.rebuild();
  const second = await build.rebuild();
  const names = ({ outputFiles }) => outputFiles.map((file) => path.basename(file.path)).toSorted();
  assert.deepEqual(names(second), names(first));
  assert.equal(second.outputFiles.length, 4);

  const [app] = named(second, /^app\.js$/u);
  const [frame] = named(second, /^frame-[A-Z0-9]{8}\.js$/u);
  const [pele] = named(second, /^pele-[A-Z0-9]{8}\.js$/u);
  for (const script of [frame, pele]) {
    assert.ok(app.text.includes(`new URL("./${path.basename(script.path)}", import.meta.url)`));
    assert.ok(second.metafile.outputs[path.basename(script.path)]);
  }
  assert.ok(app.text.length < pele.text.length / 5, "the engine is not in the bundle");
  assert.equal(frame.text, await fs.readFile(path.join(renderer, "src/frame.js"), "utf8"));
  assert.doesNotMatch(pele.text, /^\s*(?:import|export)\b|\bimport\.meta\b/mu);
  const realm = vm.createContext({});
  vm.runInContext(pele.text, realm);
  assert.equal(vm.runInContext("typeof pele.render", realm), "function");

  const [notice] = named(second, /^diagram-NOTICE\.txt$/u);
  assert.equal(notice.text, await fs.readFile(path.join(renderer, "native/NOTICE.txt"), "utf8"));
});

test("the gateway allows exactly the scripts that index.html declares", async (t) => {
  const diagrams = createDiagramScripts();
  const build = await bundle(t, path.join(renderer, "src/renderer.ts"), diagrams);
  const result = await build.rebuild();
  const html = await indexHtmlTransformer("/ui/", { diagrams })(INDEX);
  const hashes = computeInlineScriptHashes(html);
  assert.equal(hashes.length, 2);
  for (const script of named(result, /^(?:frame|pele)-/u)) {
    const [hash] = computeInlineScriptHashes(`<script>${script.text}</script>`);
    assert.ok(hashes.includes(hash), script.path);
  }
  const policy = buildControlUiCspHeader({ inlineScriptHashes: hashes });
  assert.ok(policy.includes(`script-src 'self' '${hashes[0]}' '${hashes[1]}';`));
});

test("index.html declares nothing when the app has no diagrams", async (t) => {
  const diagrams = createDiagramScripts();
  const build = await bundle(t, path.join(repoRoot, "ui/src/lib/uuid.ts"), diagrams);
  const { outputFiles } = await build.rebuild();
  assert.equal(outputFiles.length, 1);
  const withDiagrams = await indexHtmlTransformer("/", { diagrams })(INDEX);
  assert.equal(withDiagrams, await indexHtmlTransformer("/")(INDEX));
  assert.equal(diagrams.declareHashes(INDEX), INDEX);

  // The first build of the development server may have had some.
  const script = { path: "/pele-AAAAAAAA.js", contents: Buffer.from("1") };
  diagrams.publish("another build", [script]);
  assert.throws(() => diagrams.declareHashes(INDEX), /Expected two scripts/u);
  diagrams.publish("another build", []);
  assert.equal(diagrams.declareHashes(INDEX), INDEX);
});

test("the development server sends the scripts unchanged", () => {
  const diagrams = createDiagramScripts();
  const contents = Buffer.from("globalThis.pele = {};");
  diagrams.publish("build", [{ path: "/work/pele-AAAAAAAA.js", contents }]);
  const ask = (url) => {
    const answer = { headers: {}, passedOn: false };
    diagrams.serve(
      { url },
      {
        setHeader: (name, value) => (answer.headers[name] = value),
        end: (body) => (answer.body = body),
      },
      () => (answer.passedOn = true),
    );
    return answer;
  };
  for (const url of ["/pele-AAAAAAAA.js", "/ui/pele-AAAAAAAA.js?v=1"]) {
    const answer = ask(url);
    assert.equal(answer.body, contents);
    assert.match(answer.headers["Content-Type"], /^text\/javascript/u);
  }
  for (const url of ["/", "/main.js", "/pele-BBBBBBBB.js", undefined]) {
    assert.deepEqual(ask(url), { headers: {}, passedOn: true });
  }
});
