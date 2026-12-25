import type { RouteLocation } from "@openclaw/uirouter";

export type { RouteLocation } from "@openclaw/uirouter";

export function parseLocation(url: string): RouteLocation {
  const hashIndex = url.indexOf("#");
  const beforeHash = hashIndex < 0 ? url : url.slice(0, hashIndex);
  const searchIndex = beforeHash.indexOf("?");
  const pathname = searchIndex < 0 ? beforeHash : beforeHash.slice(0, searchIndex);
  const search = searchIndex < 0 ? "" : beforeHash.slice(searchIndex);
  const hash = hashIndex < 0 ? "" : url.slice(hashIndex);
  return {
    pathname: pathname.startsWith("/") ? pathname : `/${pathname}`,
    search: search === "?" ? "" : search,
    hash: hash === "#" ? "" : hash,
  };
}

export function formatLocation({ pathname, search, hash }: RouteLocation): string {
  return `${pathname}${search}${hash}`;
}

/** Router URLs carry no base path; ui/src helpers may add one. */
export function stripBasePath(pathname: string, basePath: string): string {
  if (!basePath || (pathname !== basePath && !pathname.startsWith(`${basePath}/`))) {
    return pathname;
  }
  return pathname.slice(basePath.length) || "/";
}
