// Support for terminal.mjs: a gateway side with shells that the check writes to, and a look at the
// emulator that the built app has made.
import assert from "node:assert/strict";

const MAKER = "async function createIsolatedGhosttyTerminal(";
const RECORDER = `${MAKER}...given) {
  const controller = await originalGhosttyTerminal(...given);
  window.terminals.set(given[0].parent, controller);
  return controller;
}
window.createTerminal = createIsolatedGhosttyTerminal;
async function originalGhosttyTerminal(`;

/** Waits until `read` gives a value for which `test` holds. */
export async function until(what, read, test = Boolean, limit = 8000) {
  const end = Date.now() + limit;
  let value;
  do {
    value = await read();
    if (test(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 40));
  } while (Date.now() < end);
  assert.fail(`${what}: ${JSON.stringify(value)?.slice(0, 400)}`);
}

/**
 * Records every emulator of the app under its element in `window.terminals`, as
 * terminal-controller.test-support.ts of ui/src does. It changes the chunk of the development build
 * that has terminal-runtime.ts. `emulator.block` lets this chunk fail; `emulator.url` is its address.
 */
export async function observeEmulators(context, origin) {
  const emulator = { block: false, url: undefined, requests: [] };
  await context.addInitScript(() => {
    Object.defineProperty(window, "terminals", { value: new Map() });
  });
  let patched;
  const others = new Set();
  await context.route(`${origin}/**/*.js`, async (route) => {
    const url = route.request().url();
    emulator.requests.push(url);
    if (emulator.block && url === emulator.url) return route.abort();
    if (others.has(url)) return route.continue();
    if (url !== emulator.url) {
      const source = await (await route.fetch({ maxRetries: 3 })).text();
      if (!source.includes(MAKER)) {
        others.add(url);
        return route.fulfill({ contentType: "text/javascript", body: source });
      }
      emulator.url = url;
      patched = source.replace(MAKER, RECORDER);
    }
    return route.fulfill({ contentType: "text/javascript", body: patched });
  });
  return emulator;
}

/** What the emulator in this .tp-host shows and has drawn. */
export const stateOf = (host) =>
  host.evaluate(async (element) => {
    // The emulator is recorded a moment after its element is there.
    for (let n = 0; n < 100 && !window.terminals.has(element); n += 1)
      await new Promise((resolve) => setTimeout(resolve, 50));
    const controller = window.terminals.get(element);
    const { terminal } = controller;
    const canvas = element.querySelector("canvas");
    const lines = Array.from({ length: terminal.rows }, (_, row) =>
      (terminal.wasmTerm.getLine(row) ?? [])
        .map((cell) => String.fromCodePoint(cell.codepoint || 32))
        .join("")
        .trimEnd(),
    );
    const context = canvas.getContext("2d");
    const [red, green, blue] = context.getImageData(canvas.width - 4, 4, 1, 1).data;
    return {
      cols: terminal.cols,
      rows: terminal.rows,
      lines,
      text: lines.join("\n"),
      viewportY: terminal.viewportY,
      family: terminal.options.fontFamily,
      cellWidth: terminal.renderer.charWidth,
      cellHeight: terminal.renderer.charHeight,
      width: canvas.width,
      cssWidth: Number.parseFloat(canvas.style.width),
      ratio: devicePixelRatio,
      background: [red, green, blue],
      cursor: element.style.cursor,
      selection: terminal.getSelection(),
    };
  });

export const pixelsOf = (host) =>
  host.evaluate((element) => element.querySelector("canvas").toDataURL());

/** A theme colour of the page as [red, green, blue]. */
export const themeColor = (page, name) =>
  page.evaluate((property) => {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    context.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(property);
    context.fillRect(0, 0, 1, 1);
    return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)];
  }, name);

/** Answers the terminal methods for shells whose output the check decides. */
export function createShells(gateway) {
  const shells = new Map();
  const add = (id = `shell-${shells.size + 1}`, more = {}) => {
    const shell = {
      info: { sessionId: id, agentId: "main", shell: "/bin/bash", cwd: "/workspace", ...more },
      buffer: "",
      attached: false,
      write(data) {
        shell.buffer += data;
        const payload = { sessionId: id, seq: shell.buffer.length, data };
        gateway.emit("terminal.data", payload);
      },
      exit(exitCode) {
        const reason = "process_exit";
        gateway.emit("terminal.exit", { sessionId: id, reason, exitCode, signal: null });
      },
      input: () =>
        gateway.requests
          .filter(({ method, params }) => method === "terminal.input" && params.sessionId === id)
          .map(({ params }) => params.data)
          .join(""),
    };
    shells.set(id, shell);
    return shell;
  };
  const known = (params) => shells.get(params.sessionId);
  const gone = { error: { code: "INVALID_REQUEST", message: "unknown terminal session" } };
  gateway.answer("terminal.open", () => {
    const shell = add();
    shell.attached = true;
    return { result: { ...shell.info, confined: false } };
  });
  gateway.answer("terminal.attach", (params) => {
    const shell = known(params);
    if (!shell) return gone;
    shell.attached = true;
    const { info, buffer } = shell;
    return { result: { ...info, confined: false, buffer, seq: buffer.length } };
  });
  gateway.answer("terminal.list", () => ({
    result: {
      sessions: [...shells.values()].map(({ info, attached }, index) => ({
        ...info,
        confined: false,
        attached,
        createdAtMs: index + 1,
      })),
    },
  }));
  gateway.answer("terminal.input", (params) => ({ result: { ok: shells.has(params.sessionId) } }));
  gateway.answer("terminal.resize", (params) => ({ result: { ok: shells.has(params.sessionId) } }));
  gateway.answer("terminal.close", (params) => ({
    result: { ok: shells.delete(params.sessionId) },
  }));
  return { add, get: (id) => shells.get(id), all: shells };
}

export const requestsOf = (gateway, method) =>
  gateway.requests.filter((request) => request.method === method).map(({ params }) => params);

/** Drags over the cells of a row, from its start up to `cells`. */
export async function selectCells(page, host, row, cells) {
  const { cellWidth, cellHeight } = await stateOf(host);
  const box = await host.locator("canvas").boundingBox();
  const y = box.y + cellHeight * (row + 0.5);
  await page.mouse.move(box.x + 1, y);
  await page.mouse.down();
  await page.mouse.move(box.x + cellWidth * (cells - 0.5), y, { steps: 5 });
  await page.mouse.up();
}
