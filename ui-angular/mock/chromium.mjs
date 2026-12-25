import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const INSTALLED = {
  chromium: "chromium_headless_shell-*/*/{chrome-headless-shell,headless_shell}",
  firefox: "firefox-*/*/{firefox,Nightly.app/Contents/MacOS/firefox}",
  webkit: "webkit-*/pw_run.sh",
};

export const launchChromium = () => launchBrowser("chromium");

/** Playwright is not a dependency of this package. Uses a copy and a browser that are already here. */
export async function launchBrowser(name) {
  const npx = path.join(os.homedir(), ".npm/_npx");
  const copies = [
    path.join(projectRoot, "node_modules/playwright-core"),
    ...(fs.existsSync(npx) ? fs.readdirSync(npx) : []).map((folder) =>
      path.join(npx, folder, "node_modules/playwright-core"),
    ),
  ].filter((folder) => fs.existsSync(path.join(folder, "index.mjs")));
  if (copies.length === 0) throw new Error("playwright-core was not found.");

  const browsers =
    process.env.PLAYWRIGHT_BROWSERS_PATH ??
    path.join(
      os.homedir(),
      process.platform === "darwin" ? "Library/Caches/ms-playwright" : ".cache/ms-playwright",
    );
  const [executablePath] = fs.existsSync(browsers)
    ? fs
        .globSync(INSTALLED[name], { cwd: browsers })
        .toSorted((a, b) => b.localeCompare(a, undefined, { numeric: true }))
        .map((file) => path.join(browsers, file))
    : [];
  if (!executablePath && name !== "chromium") throw new Error(`Playwright has no ${name} here.`);
  const playwright = await import(pathToFileURL(path.join(copies[0], "index.mjs")).href);
  return playwright[name].launch({ ...(executablePath && { executablePath }) });
}
