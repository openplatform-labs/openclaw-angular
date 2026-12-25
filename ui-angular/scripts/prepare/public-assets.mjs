import fs from "node:fs";
import path from "node:path";
import { repoRoot } from "../import-graph.mjs";

const PUBLIC = path.join(repoRoot, "ui/public");
/** Requested by URL, see ControlUiPublicAsset in ui/src/app/public-assets.ts. */
const FOLDERS = [
  "app-art",
  "cloud-provider-icons",
  "community-art",
  "file-icons",
  "fonts",
  "provider-icons",
  "themes",
];
/**
 * Named by index.html, by manifest.webmanifest and by the PDF preview. The gateway asks for the
 * other two: the icon at the root and the film of a shared link.
 */
const FILES = [
  "apple-touch-icon.png",
  "favicon-32.png",
  "favicon.ico",
  "favicon-still.svg",
  "favicon.svg",
  "manifest.webmanifest",
  "pdf-preview-worker.js",
  "social-preview-v1.mp4",
];
const TALK = path.join(repoRoot, "ui/src/pages/chat/talk");

/** Source file to the address below the base path. */
function publicAssets() {
  const folders = FOLDERS.flatMap((folder) =>
    fs
      .readdirSync(path.join(PUBLIC, folder), { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => path.join(entry.parentPath, entry.name)),
  ).map((file) => [file, path.relative(PUBLIC, file)]);
  const files = FILES.map((file) => [path.join(PUBLIC, file), file]);
  const chimes = fs
    .readdirSync(TALK)
    .filter((file) => file.endsWith(".flac"))
    .map((file) => [path.join(TALK, file), path.join("talk-chimes", file)]);
  return [...folders, ...files, ...chimes];
}

export function listPublicAssets() {
  return publicAssets().map(([file]) => file);
}

/** Angular serves assets only from inside its workspace. */
export function copyPublicAssets(output) {
  for (const [file, address] of publicAssets()) {
    const target = path.join(output, "public", address);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(file, target);
  }
}
