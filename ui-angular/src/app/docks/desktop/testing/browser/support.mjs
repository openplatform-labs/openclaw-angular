// Support for desktop.mjs and focus.mjs: the answers of the gateway for a remote machine, and a look
// at the picture that the built app has drawn.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startMachine } from "./rfb-server.mjs";

export const WORKER = {
  id: "worker-desktop-1",
  type: "worker",
  label: "Cloud worker",
  status: "available",
  platform: "linux",
  desktop: true,
  worker: {
    providerId: "crabbox",
    state: "attached",
    ageMs: 5_400_000,
    attachedSessionIds: [],
    tunnelStatus: "connected",
  },
};

/** The computer of the gateway, where the sessions of the mock run. */
export const HOST = {
  id: "gateway",
  type: "local",
  label: "Studio Mac",
  status: "available",
  platform: "linux",
  desktop: true,
};

export const wait = (time) => new Promise((resolve) => setTimeout(resolve, time));

/** Waits until `read` gives a value for which `test` holds. */
export async function until(what, read, test = Boolean, limit = 8000) {
  const end = Date.now() + limit;
  let value;
  do {
    value = await read();
    if (test(value)) return value;
    await wait(40);
  } while (Date.now() < end);
  assert.fail(`${what}: ${JSON.stringify(value)?.slice(0, 400)}`);
}

export async function untilEqual(what, read, expected, limit) {
  const wanted = JSON.stringify(expected);
  await until(what, read, (value) => JSON.stringify(value) === wanted, limit);
}

export const keyPresses = (keysyms) =>
  [...keysyms].flatMap((keysym) => [
    { down: true, keysym },
    { down: false, keysym },
  ]);
export const codesOf = (text) => [...text].map((character) => character.charCodeAt(0));

/** The colours in the middle of each quarter. Of three points one is on no line. */
export const quartersOf = (canvas) =>
  canvas.evaluate((element) => {
    const { width, height } = element;
    const context = element.getContext("2d");
    const middles = [
      [0.26, 0.31],
      [0.76, 0.31],
      [0.76, 0.81],
      [0.26, 0.81],
    ];
    return middles.map(([x, y]) => {
      const [left, top] = [Math.floor(width * x), Math.floor(height * y)];
      const colors = [0, 5, 10].map((by) => [
        ...context.getImageData(left + by, top + by, 1, 1).data.slice(0, 3),
      ]);
      const light = ([red, green, blue]) => red + green + blue;
      return colors.sort((a, b) => light(b) - light(a))[0];
    });
  });

/** The size of the picture, and where it is on the page. */
export const screenOf = (canvas) =>
  canvas.evaluate((element) => {
    const { width, height } = element;
    const place = (part) => {
      const box = part.getBoundingClientRect();
      return { x: box.x, y: box.y, width: box.width, height: box.height };
    };
    const stage = element.closest(".desktop-stage");
    return { width, height, box: place(element), stage: place(stage) };
  });

/** Where the moving square begins, in points of the picture. */
export const squareOf = (canvas) =>
  canvas.evaluate((element) => {
    const { width } = element;
    const row = element.getContext("2d").getImageData(0, 60, width, 1).data;
    for (let x = 0; x < width; x += 1) {
      if (row[x * 4] === 240 && row[x * 4 + 2] === 60) return x;
    }
    return -1;
  });

export const isApple = (page) => page.evaluate(() => /mac|iphone|ipad/iu.test(navigator.platform));

/**
 * A gateway with one machine. `observe` has what the next answers of desktop.observe add, and may
 * be an answer of its own with `error`.
 */
export async function connectMachine({ gateway }, settings) {
  const machine = await startMachine(settings);
  const setup = { machine, observe: {}, environments: [WORKER] };
  gateway.answer("environments.list", () => ({ result: { environments: setup.environments } }));
  gateway.answer("environments.status", ({ environmentId }) => {
    const environment = setup.environments.find(({ id }) => id === environmentId);
    return environment
      ? { result: environment }
      : { error: { code: "INVALID_REQUEST", message: "unknown environmentId" } };
  });
  gateway.answer("desktop.observe", ({ control }) =>
    setup.observe.error
      ? { error: setup.observe.error }
      : {
          result: {
            transport: "rfb",
            wsPath: machine.url,
            expiresAtMs: Date.now() + 60_000,
            control: control === true,
            canResize: control === true && machine.settings.resizable,
            ...setup.observe,
          },
        },
  );
  gateway.answer("desktop.release", () => ({ result: { released: true } }));
  // The mock has an approval, whose dialog would lie above the page.
  for (const kind of ["exec", "plugin", "openclaw"])
    gateway.answer(`${kind}.approval.list`, () => ({ result: [] }));
  return setup;
}

export const observations = (gateway) =>
  gateway.requests
    .filter(({ method }) => method === "desktop.observe")
    .map(({ params }) => params.control);

/** The addresses of the chunks that have the package, among those the page has loaded. */
export function watchPackage(page) {
  const found = [];
  page.on("response", async (response) => {
    if (!/\.js$/u.test(new URL(response.url()).pathname)) return;
    const text = await response.text().catch(() => "");
    if (text.includes("_negotiateStdVNCAuth")) found.push(response.url());
  });
  return found;
}

/** A small window for a page needs the whole browser. screens.mjs starts one without windows. */
export async function launchWithWindows(browser) {
  const folder =
    process.env.PLAYWRIGHT_BROWSERS_PATH ??
    path.join(
      os.homedir(),
      process.platform === "darwin" ? "Library/Caches/ms-playwright" : ".cache/ms-playwright",
    );
  const [executablePath] = fs
    .globSync(
      [
        "chromium-*/*/*.app/Contents/MacOS/Google Chrome for Testing",
        "chromium-*/*/*.app/Contents/MacOS/Chromium",
        "chromium-*/*/chrome",
      ],
      { cwd: folder },
    )
    .toSorted((a, b) => b.localeCompare(a, undefined, { numeric: true }))
    .map((name) => path.join(folder, name));
  assert.ok(executablePath, "Chromium with windows is not installed.");
  return browser.browserType().launch({ executablePath, args: ["--headless=new"] });
}
