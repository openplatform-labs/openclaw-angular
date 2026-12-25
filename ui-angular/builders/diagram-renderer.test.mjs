// Port of ui/src/components/markdown-mermaid.runtime.browser.test.ts and of the check of the policy
// in ui/src/e2e/chat-mermaid-load-errors.e2e.test.ts. Draws with the bundled renderer in Chromium,
// under the policy that the gateway sends. Skipped where there is no browser.
import assert from "node:assert/strict";
import http from "node:http";
import path from "node:path";
import { after, afterEach, before, beforeEach, suite, test } from "node:test";
import { build } from "esbuild";
import {
  buildControlUiCspHeader,
  computeInlineScriptHashes,
} from "../../src/gateway/control-ui-csp.ts";
import { launchChromium } from "../mock/chromium.mjs";
import { projectRoot, repoRoot } from "../scripts/import-graph.mjs";
import { createDiagramScripts } from "./diagram-scripts.mjs";
import { indexHtmlTransformer } from "./index-html.mjs";
import { repoSourcesPlugin } from "./repo-sources-plugin.mjs";

const RENDERER = path.join(repoRoot, "packages/mermaid-renderer/src/renderer.ts");
const FRAME = "iframe[sandbox='allow-scripts'][srcdoc]";
const THEME = {
  background: "#18181b",
  foreground: "#fafafa",
  muted: "#a1a1aa",
  border: "#52525b",
  accent: "#f97316",
  fontFamily: "Arial, sans-serif",
  darkMode: true,
};

const browser = await launchChromium().catch(() => undefined);

/** Runs in the page: what the tests need of the renderer. */
function installHelpers({ theme, frame }) {
  let renderer;
  const load = () => (renderer ??= import("/app.js"));
  window.violations = [];
  document.addEventListener("securitypolicyviolation", (event) =>
    window.violations.push(`${event.violatedDirective} ${event.blockedURI}`),
  );
  window.svgOf = async (source, changes) =>
    (await load()).renderMermaidSvg(source, { ...theme, ...changes });
  window.parse = (svg) => {
    const root = new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
    const active = "style,script,a,image,foreignObject,animate,set,[style],[href],[onload]";
    if (root.localName !== "svg" || root.querySelector(active)) {
      throw new Error(`The diagram is not passive: ${svg.slice(0, 500)}`);
    }
    return root;
  };
  window.draw = async (source, changes) =>
    document.body.appendChild(window.parse(await window.svgOf(source, changes)));
  /** The shape and the text of the node with this label. */
  window.boxesOf = (root, label) => {
    const text = [...root.querySelectorAll("text")].find((node) =>
      node.textContent.includes(label),
    );
    const shapes = "rect, circle, ellipse, polygon";
    let node = text?.parentElement;
    while (node && node !== root && ![...node.children].some((child) => child.matches(shapes))) {
      node = node.parentElement;
    }
    if (!node || node === root) throw new Error(`Missing diagram node: ${label}`);
    const box = (element) => {
      const { left, top, right, bottom, width, height } = element.getBoundingClientRect();
      return { left, top, right, bottom, width, height };
    };
    const shape = [...node.children].find((child) => child.matches(shapes));
    return { node: box(node), shape: box(shape), text: box(text) };
  };
  window.failureOf = async (source, changes) => {
    const { MermaidTransientError } = await load();
    try {
      await window.svgOf(source, changes);
      return undefined;
    } catch (error) {
      return { message: error.message, transient: error instanceof MermaidTransientError };
    }
  };
  window.frameState = () => {
    const element = document.querySelector(frame);
    return element && { readable: element.contentDocument !== null, srcdoc: element.srcdoc };
  };
}

suite("the diagram renderer in Chromium", { skip: !browser && "no browser was found" }, () => {
  let server;
  let origin;
  let files;
  let context;
  let page;
  let blocked;
  let frameRequests;

  before(async () => {
    const diagrams = createDiagramScripts();
    const { outputFiles } = await build({
      absWorkingDir: projectRoot,
      outdir: projectRoot,
      entryPoints: { app: RENDERER },
      bundle: true,
      format: "esm",
      write: false,
      metafile: true,
      logLevel: "silent",
      plugins: [repoSourcesPlugin({ entry: RENDERER, diagrams })],
    });
    files = new Map(outputFiles.map((file) => [`/${path.basename(file.path)}`, file.contents]));
    const html = await indexHtmlTransformer("/", { diagrams })(
      "<!doctype html><html><head></head><body></body></html>",
    );
    server = http.createServer((request, response) => {
      const script = files.get(request.url);
      if (script) {
        response.setHeader("Content-Type", "text/javascript");
        response.end(script);
        return;
      }
      response.setHeader(
        "Content-Security-Policy",
        buildControlUiCspHeader({ inlineScriptHashes: computeInlineScriptHashes(html) }),
      );
      response.setHeader("Content-Type", "text/html");
      response.end(html);
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    origin = `http://127.0.0.1:${server.address().port}`;
  });

  beforeEach(async () => {
    context = await browser.newContext();
    blocked = [];
    frameRequests = [];
    page = await context.newPage();
    page.on("console", (message) => {
      if (/content security policy/iu.test(message.text())) blocked.push(message.text());
    });
    page.on("request", (request) => {
      if (request.frame() !== page.mainFrame()) frameRequests.push(request.url());
    });
    await page.goto(origin);
    await page.evaluate(installHelpers, { theme: THEME, frame: FRAME });
  });

  afterEach(async () => {
    assert.deepEqual(await page.evaluate(() => window.violations), []);
    assert.deepEqual(blocked, []);
    assert.deepEqual(frameRequests, []);
    await context.close();
  });

  after(async () => {
    await browser?.close();
    server?.closeAllConnections();
    server?.close();
  });

  test("draws labels of several lines and both directions as a passive picture", async () => {
    const source = `flowchart LR
G["Gateway: channels, admission,<br/>approvals and lifecycle"]
W["Bounded warm executors:<br/>session loops and runtime processing"]
S["Canonical state owner:<br/>ordered, fenced commits"]
G <-->|Commands and compact events| W
W --> S
G --> S`;
    const drawn = await page.evaluate(async (text) => {
      const svg = await window.svgOf(text);
      const root = document.body.appendChild(window.parse(svg));
      const heads = [...root.querySelectorAll("g")]
        .map((group) => [...group.children].filter(({ localName }) => localName === "path"))
        .find((paths) => paths.length === 3)
        ?.filter((path) => path.getAttribute("fill") !== "none").length;
      const image = new Image();
      image.src = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
      await image.decode();
      const canvas = Object.assign(document.createElement("canvas"), { width: 200, height: 100 });
      const pixels = canvas.getContext("2d");
      pixels.drawImage(image, 0, 0, 200, 100);
      return {
        text: root.textContent,
        heads,
        gateway: window.boxesOf(root, "Gateway:"),
        size: [image.naturalWidth, image.naturalHeight],
        opaque: pixels
          .getImageData(1, 1, 198, 98)
          .data.every((value, index) => index % 4 !== 3 || value === 255),
      };
    }, source);
    for (const label of ["Gateway:", "lifecycle", "Commands"])
      assert.ok(drawn.text.includes(label));
    assert.equal(drawn.heads, 2);
    const { shape, text } = drawn.gateway;
    assert.ok(shape.height > 0);
    assert.ok(
      Math.abs(text.top + text.bottom - shape.top - shape.bottom) < shape.height * 0.2,
      "the label is centred",
    );
    assert.ok(drawn.size.every((length) => length > 0));
    assert.ok(drawn.opaque);
  });

  test("keeps the frame opaque, with its scripts inside and the same policy", async () => {
    await page.evaluate(() => window.draw("flowchart LR\nA --> B"));
    const { readable, srcdoc } = await page.evaluate(() => window.frameState());
    assert.equal(readable, false);
    assert.doesNotMatch(srcdoc, /<script\b[^>]*\bsrc=/iu);
    const hashes = srcdoc.match(/sha256-[A-Za-z0-9+/]{43}=/gu);
    const scripts = [...files.keys()].filter((name) => /^\/(?:frame|pele)-/u.test(name));
    assert.deepEqual(
      new Set(hashes),
      new Set(
        scripts.flatMap((name) =>
          computeInlineScriptHashes(`<script>${Buffer.from(files.get(name))}</script>`),
        ),
      ),
    );
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent("pagehide")));
    assert.equal(await page.evaluate(() => window.frameState()), null);
  });

  for (const [source, label] of [
    [
      "architecture-beta\nservice gateway(server)[Gateway]\nservice runtime(server)[Runtime]\ngateway:R -- L:runtime",
      "Gateway",
    ],
    ['pie title Requests\n"Approved" : 70\n"Rejected" : 30', "Approved"],
    ["erDiagram\nREQUEST ||--o{ RESULT : produces", "REQUEST"],
    ["stateDiagram-v2\n[*] --> Ready\nReady --> Running\nRunning --> [*]", "Running"],
  ]) {
    test(`keeps the content of ${source.split("\n", 1)[0]}`, async () => {
      const [text, shapes] = await page.evaluate(async (value) => {
        const root = await window.draw(value);
        return [root.textContent, root.querySelectorAll("path,rect,line,polygon").length];
      }, source);
      assert.ok(text.includes(label));
      assert.ok(shapes > 0);
    });
  }

  test("keeps wide labels of a proportional font inside their nodes", async () => {
    const label = "WWWWWWWWWWWWWWWWWWWW";
    const { shape, text } = await page.evaluate(
      async (value) => window.boxesOf(await window.draw(`flowchart LR\nA["${value}"]`), value),
      label,
    );
    assert.ok(text.width > 0);
    assert.ok(text.left >= shape.left && text.right <= shape.right);
    assert.ok(text.top >= shape.top && text.bottom <= shape.bottom);
  });

  test("keeps the font stack of the page in the picture", async () => {
    const fontFamily = '"Instrument Sans", Arial, Helvetica, "Segoe UI", Roboto, sans-serif';
    const font = await page.evaluate(async (family) => {
      const root = await window.draw("flowchart LR\nA[Quoted font] --> B[Ready]", {
        fontFamily: family,
      });
      const text = root.querySelector("text");
      return [text.getAttribute("font-family"), text.getAttribute("font-size")];
    }, fontFamily);
    assert.deepEqual(font, [fontFamily, "14px"]);
  });

  test("keeps the themes of diagrams drawn at the same time apart", async () => {
    const second = { background: "#ffffff", foreground: "#202020", darkMode: false };
    const fills = await page.evaluate(
      (theme) =>
        Promise.all(
          [{}, theme].map(async (changes, index) => {
            const root = window.parse(
              await window.svgOf(`flowchart LR\nA[Diagram ${index}] --> B`, changes),
            );
            return [...root.querySelectorAll("[fill]")].map((node) => node.getAttribute("fill"));
          }),
        ),
      second,
    );
    for (const [index, theme] of [THEME, second].entries()) {
      assert.ok(fills[index].includes(theme.background));
      assert.ok(fills[index].includes(theme.foreground));
    }
  });

  test("keeps the layouts of mind maps and swim lanes", async () => {
    const mindmap =
      "mindmap\n  root((OpenClaw))\n    Gateway\n      Admission\n    Runtime\n      Execution";
    const swimlane =
      "swimlane-beta LR\n  subgraph Gateway\n    Admit[Admit]\n  end\n  subgraph Runtime\n    Execute[Execute]\n  end\n  Admit --> Execute";
    const [map, lanes] = await page.evaluate(
      async ([first, second]) => {
        const boxes = async (source, labels) => {
          const root = await window.draw(source);
          return Object.fromEntries(
            labels.map((label) => [label, window.boxesOf(root, label).node]),
          );
        };
        return [
          await boxes(first, ["OpenClaw", "Gateway", "Runtime"]),
          await boxes(second, ["Gateway", "Runtime", "Admit", "Execute"]),
        ];
      },
      [mindmap, swimlane],
    );
    const center = (box) => [box.left + box.width / 2, box.top + box.height / 2];
    const origin = center(map.OpenClaw);
    const children = [center(map.Gateway), center(map.Runtime)];
    assert.ok(
      [0, 1].some(
        (axis) =>
          children.some((point) => point[axis] < origin[axis]) &&
          children.some((point) => point[axis] > origin[axis]),
      ),
      "the branches are on both sides",
    );
    assert.ok(lanes.Gateway.bottom <= lanes.Runtime.top);
    assert.ok(lanes.Admit.top >= lanes.Gateway.top && lanes.Admit.bottom <= lanes.Gateway.bottom);
    assert.ok(
      lanes.Execute.top >= lanes.Runtime.top && lanes.Execute.bottom <= lanes.Runtime.bottom,
    );
  });

  test("refuses what is too large or wrong, whatever the source asks for, and recovers", async () => {
    const edges = Array.from({ length: 201 }, (_, index) => `A${index} --> A${index + 1}`);
    const failures = await page.evaluate(
      async (sources) => {
        const found = [];
        for (const source of sources) found.push(await window.failureOf(source));
        return found;
      },
      [
        "x".repeat(20_001),
        "  \n",
        `%%{init: {"maxEdges": 1000}}%%\nflowchart LR\n${edges.join("\n")}`,
        "flowchart LR\nA -->",
      ],
    );
    assert.match(failures[0].message, /characters/u);
    assert.match(failures[1].message, /characters/u);
    assert.match(failures[2].message, /edge/iu);
    assert.ok(failures[3].message);
    assert.ok(failures.every(({ transient }) => !transient));
    const text = await page.evaluate(
      async () => (await window.draw("flowchart LR\nA[Recovered] --> B[Ready]")).textContent,
    );
    assert.ok(text.includes("Recovered"));
  });

  test("says that the renderer failed when a script cannot be loaded, and then tries again", async () => {
    const script = [...files.keys()].find((name) => name.startsWith("/pele-"));
    await page.route(`**${script}`, (route) => route.fulfill({ status: 403, body: "" }));
    const source = "flowchart LR\nA[Again] --> B";
    assert.equal((await page.evaluate((text) => window.failureOf(text), source)).transient, true);
    assert.equal(await page.evaluate(() => window.frameState()), null);
    await page.unroute(`**${script}`);
    assert.equal(await page.evaluate((text) => window.failureOf(text), source), undefined);
  });

  test("keeps pictures, links and styles of the source out of the result", async () => {
    const picture = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>',
    ).toString("base64");
    const config = {
      securityLevel: "loose",
      htmlLabels: true,
      themeCSS:
        '@import url("https://example.invalid/mermaid.css"); body { opacity: 0 !important; }',
      dompurifyConfig: { ADD_TAGS: ["script", "image"], ADD_ATTR: ["onload"] },
    };
    const sources = [
      `flowchart LR\nA@{ img: "data:image/svg+xml;base64,${picture}", label: "Image" }`,
      `%%{init: ${JSON.stringify(config)}}%%
flowchart LR
A[Styled] --> B[Link]
classDef default fill:#ffaa00,color:#112233;
click A "javascript:alert(1)"
click B "https://example.invalid/mermaid-link"`,
      "classDiagram\nclass Remote:::remote\nclassDef remote fill:url(https://example.invalid/mermaid-paint.svg#paint)",
    ];
    const [image, styled, remote] = await page.evaluate(async (texts) => {
      const drawn = [];
      for (const text of texts) {
        const svg = await window.svgOf(text);
        drawn.push({ svg, text: window.parse(svg).textContent });
      }
      return drawn;
    }, sources);
    assert.ok(image.text.includes("Image"));
    assert.ok(!image.svg.includes("data:image"));
    assert.ok(styled.text.includes("Styled"));
    assert.ok(styled.svg.includes('fill="#ffaa00"'));
    assert.doesNotMatch(styled.svg, /example\.invalid|javascript:/u);
    assert.ok(remote.text.includes("Remote"));
    assert.ok(!remote.svg.includes("example.invalid"));
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).opacity), "1");
  });
});
