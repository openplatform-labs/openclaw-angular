import assert from "node:assert/strict";
import test from "node:test";
import { indexHtmlTransformer } from "./index-html.mjs";

const INDEX = `<html lang="en"><head>
<link id="icon" rel="icon" href="favicon.svg" />
<script type="module" src="https://cdn.test/a.js"></script>
<link rel="stylesheet" href="styles-1.css">
</head><body><a href="docs">Docs</a><script src="main-1.js" type="module"></script></body></html>`;
const FILES = ["favicon.svg", "styles-1.css", "main-1.js"];
const BUILD_INFO = { version: "1.2.3", buildId: "1.2.3-abc</script>" };

const withoutFrame = (html) =>
  html.replace(/\n<style id="openclaw-boot-frame">[\s\S]*?<\/style>/u, "");

/** INDEX with each of its own files at the start `./` or `/ui/`, and nothing else changed. */
const at = (start) => FILES.reduce((html, file) => html.replace(file, start + file), INDEX);

test("the files of index.html are found from every page", async () => {
  assert.equal(withoutFrame(await indexHtmlTransformer()(INDEX)), at("/"));
});

test("the gateway gets addresses that it can move below its base path", async () => {
  const transform = indexHtmlTransformer(undefined, { forGateway: true });
  assert.equal(withoutFrame(await transform(INDEX)), at("./"));
});

test("a build with --base-href says where it is mounted, without <base>", async () => {
  for (const forGateway of [false, true]) {
    const html = await indexHtmlTransformer("/ui/", { forGateway })(
      INDEX.replace("<head>\n", '<head>\n<base href="/ui/">'),
    );
    assert.equal(
      withoutFrame(html),
      at("/ui/").replace("<html ", '<html data-openclaw-control-ui-base-path="/ui" '),
    );
  }
});

test("the page knows its build before any other script runs", async () => {
  const html = await indexHtmlTransformer(undefined, { buildInfo: BUILD_INFO })(INDEX);
  const [, id, json] = html.match(
    /<script[^>]*\bid="([^"]+)">globalThis\.OPENCLAW_CONTROL_UI_BUILD_INFO=(.*?);<\/script>/u,
  );
  assert.equal(id, "openclaw-control-ui-build-info");
  assert.deepEqual(JSON.parse(json), BUILD_INFO);
  assert.ok(html.indexOf(id) < html.indexOf("a.js"));
});
