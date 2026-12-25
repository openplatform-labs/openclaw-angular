import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";

/** Playwright is not a dependency of this package. Takes the newest copy that is already here. */
function playwrightFolder() {
  const npx = path.join(os.homedir(), ".npm/_npx");
  const [newest] = (fs.existsSync(npx) ? fs.readdirSync(npx) : [])
    .map((name) => path.join(npx, name, "node_modules/playwright"))
    .filter((folder) => fs.existsSync(path.join(folder, "package.json")))
    .map((folder) => ({
      folder,
      version: JSON.parse(fs.readFileSync(path.join(folder, "package.json"), "utf8")).version,
    }))
    .toSorted((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }));
  if (!newest) throw new Error("playwright was not found.");
  return newest.folder;
}
export const playwright = createRequire(path.join(playwrightFolder(), "package.json"));

/** The newest headless browser on this computer; Playwright would insist on its own version. */
export function chromiumPath() {
  const folder =
    process.env.PLAYWRIGHT_BROWSERS_PATH ??
    path.join(
      os.homedir(),
      process.platform === "darwin" ? "Library/Caches/ms-playwright" : ".cache/ms-playwright",
    );
  const [newest] = fs
    .globSync("chromium_headless_shell-*/*/{chrome-headless-shell,headless_shell}", { cwd: folder })
    .toSorted((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  if (!newest) throw new Error("No headless Chromium was found.");
  return path.join(folder, newest);
}
