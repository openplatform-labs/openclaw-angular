/**
 * The file that a clicked relative link names, seen from `path`. Stops the browser from following
 * the link then. Null for other clicks and for addresses with a scheme or host.
 */
export function templateDocumentLink(event: MouseEvent, path: string): string | null {
  const anchor =
    event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
  const href = anchor?.getAttribute("href");
  if (!href || /^[a-z][a-z0-9+.-]*:|^\/\//iu.test(href)) {
    return null;
  }
  event.preventDefault();
  const target = new URL(href, new URL(path, "https://skill.invalid/"));
  try {
    return decodeURIComponent(target.pathname.slice(1));
  } catch {
    return null;
  }
}
