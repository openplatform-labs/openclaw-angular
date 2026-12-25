import type { IncomingMessage, ServerResponse } from "node:http";
import { serveBoardPage } from "./boards.ts";
import { avatarOf } from "./users.ts";

const portalPage = (port: string, path: string): string => `<!DOCTYPE html>
<html lang="en">
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width" />
  <title>Mock preview ${port}</title>
  <style>
    body { margin: 0; font: 16px/1.5 system-ui, sans-serif; color: #161616; background: #f4f4f4; }
    header { padding: 16px 24px; color: #fff; background: #0f62fe; }
    main { display: grid; gap: 16px; padding: 24px; }
    section { padding: 16px; background: #fff; }
  </style>
  <header>Preview of the application on port ${port}</header>
  <main>
    <section>This page comes from the mock gateway.</section>
    <section>Address: ${path}</section>
  </main>
</html>
`;

const escaped = (value: string): string =>
  value.replace(/[&<>"]/gu, (character) => `&#${character.codePointAt(0)};`);

const workspaceIcon =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
  '<rect width="32" height="32" rx="6" fill="#0f62fe"/>' +
  '<path d="M8 22V10h6l2 3h8v9z" fill="#fff"/></svg>';

/** The pages and pictures that the answers point to. */
export function serveAnswerPages(
  req: IncomingMessage,
  res: ServerResponse,
  next: () => void,
): void {
  const { pathname } = new URL(req.url ?? "/", "http://mock.invalid");
  const portal = /^\/mock-portal\/(\d+)(\/.*)?$/u.exec(pathname);
  if (portal?.[1]) {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(portalPage(portal[1], escaped(portal[2] ?? "/")));
    return;
  }
  if (serveBoardPage(req, res)) return;
  const user = /^\/api\/users\/([^/]+)\/avatar$/u.exec(pathname)?.[1];
  const picture = pathname.startsWith("/__openclaw__/workspace-icon/")
    ? workspaceIcon
    : user
      ? avatarOf(decodeURIComponent(user))
      : undefined;
  if (picture) {
    res.writeHead(200, { "content-type": "image/svg+xml", "cache-control": "no-store" });
    res.end(picture);
    return;
  }
  next();
}
