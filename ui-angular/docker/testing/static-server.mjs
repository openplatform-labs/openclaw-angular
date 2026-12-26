// Serves a build as any static server would, at http://127.0.0.1:4200, which the gateway of
// ../openclaw.json accepts as an origin:
//   node docker/testing/static-server.mjs <build>    (.../browser)
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TYPES = {
  ".css": "text/css; charset=utf-8",
  ".flac": "audio/flac",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".mp3": "audio/mpeg",
  ".mp4": "video/mp4",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".wasm": "application/wasm",
  ".webmanifest": "application/manifest+json",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

export function serveStatic(build, port = 4200) {
  const root = path.resolve(build);
  // The addresses of a build without --base-href start with "./", for the gateway to complete.
  const page = fs
    .readFileSync(path.join(root, "index.html"), "utf8")
    .replace(/\b(src|href)="\.\//gu, '$1="/')
    .replaceAll('"./assets/', '"/assets/');
  const server = http.createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://127.0.0.1");
    const file = path.join(root, path.normalize(decodeURIComponent(pathname)));
    const type = TYPES[path.extname(file)];
    const found =
      file.startsWith(root + path.sep) && fs.statSync(file, { throwIfNoEntry: false })?.isFile();
    if (pathname === "/index.html") {
      response.setHeader("Content-Type", type);
      response.end(page);
    } else if (found) {
      response.setHeader("Content-Type", type ?? "application/octet-stream");
      fs.createReadStream(file).pipe(response);
    } else if (type) {
      response.writeHead(404).end();
    } else {
      response.setHeader("Content-Type", TYPES[".html"]);
      response.end(page);
    }
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => resolve(server));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await serveStatic(process.argv[2]);
  console.log("http://127.0.0.1:4200");
}
