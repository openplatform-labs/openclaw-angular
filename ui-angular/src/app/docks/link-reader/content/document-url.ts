import { Directive } from "@angular/core";

/**
 * The address that a link of a fetched document leads to. The document is untrusted: only pages
 * and mail, and never with a name or password in the address.
 */
export function documentUrl(value: string, base: string): URL | null {
  if (!value.trim()) {
    return null;
  }
  const url = URL.parse(value, base);
  return url &&
    ["https:", "http:", "mailto:"].includes(url.protocol) &&
    !url.username &&
    !url.password
    ? url
    : null;
}

/** A link of the document. It opens in a new tab, which learns nothing about this page. */
@Directive({
  selector: "a[appReaderLink]",
  host: { target: "_blank", rel: "noopener noreferrer", referrerpolicy: "no-referrer" },
})
export class ReaderLink {}
