import { Injectable } from "@angular/core";
import {
  PRIMARY_OUTLET,
  UrlSegment,
  UrlSegmentGroup,
  UrlTree,
  type Params,
  type UrlSerializer,
} from "@angular/router";
import { formatLocation, parseLocation } from "./route-location";

/**
 * Keeps path segments exactly as encoded in the address bar. The ui/src path helpers encode
 * ids themselves (`%2E`, `%2F`), and Angular's default serializer would rewrite those and give
 * `(`, `)` and `;` a meaning. UrlSegment.path is therefore the raw segment, and the fragment is
 * the raw hash. Only characters that a browser would encode are encoded.
 */
@Injectable()
export class RawUrlSerializer implements UrlSerializer {
  parse(url: string): UrlTree {
    const { pathname, search, hash } = parseLocation(url);
    const segments = pathname
      .split("/")
      .filter(Boolean)
      .map((segment) => new UrlSegment(segment, {}));
    const root = new UrlSegmentGroup(
      [],
      segments.length ? { [PRIMARY_OUTLET]: new UrlSegmentGroup(segments, {}) } : {},
    );
    return new UrlTree(root, parseQuery(search), hash ? hash.slice(1) : null);
  }

  serialize(tree: UrlTree): string {
    const segments = tree.root.children[PRIMARY_OUTLET]?.segments ?? tree.root.segments;
    return formatLocation({
      pathname: `/${segments.map((segment) => segment.path).join("/")}`,
      search: formatQuery(tree.queryParams),
      hash: tree.fragment ? new URL(`#${tree.fragment}`, "http://localhost").hash : "",
    });
  }
}

function parseQuery(search: string): Params {
  const params: Params = {};
  const query = new URLSearchParams(search);
  for (const key of new Set(query.keys())) {
    const values = query.getAll(key);
    params[key] = values.length > 1 ? values : values[0];
  }
  return params;
}

function formatQuery(params: Params): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    for (const entry of Array.isArray(value) ? value : [value]) {
      if (entry !== null && entry !== undefined) {
        query.append(key, String(entry));
      }
    }
  }
  return query.size ? `?${query}` : "";
}
