const BASE_PATH_ATTRIBUTE = "data-openclaw-control-ui-base-path";

/**
 * ui/src reads the mount path from an attribute the gateway sets, and otherwise infers it from
 * the URL. A build made with --base-href knows it for certain, so record it when absent.
 */
export function adoptDocumentBasePath(target: Document): void {
  const root = target.documentElement;
  const mount = new URL(target.baseURI).pathname.replace(/\/+$/u, "");
  const declared = target.querySelector("base")?.getAttribute("href");
  if (declared && mount && !root.hasAttribute(BASE_PATH_ATTRIBUTE)) {
    root.setAttribute(BASE_PATH_ATTRIBUTE, mount);
  }
}
