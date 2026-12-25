import {
  applyHtmlPreviewEdits,
  type HtmlPreviewEdit,
} from "@ui/pages/chat/components/chat-html-preview-source.ts";
import { defaultTreeAdapter, html, parse, type DefaultTreeAdapterTypes } from "parse5";

/**
 * Points in-page links at the sandboxed srcdoc document, where "#section" would otherwise resolve
 * against the parent's URL. Every other byte stays as written.
 */
export function prepareHtmlPreviewLinks(source: string, allowScripts: boolean): string {
  if (!source.includes("#") && !source.includes("&")) {
    return source;
  }
  const document = parse(source, { scriptingEnabled: allowScripts, sourceCodeLocationInfo: true });
  const links: DefaultTreeAdapterTypes.Element[] = [];
  const pending: DefaultTreeAdapterTypes.Node[] = document.childNodes.toReversed();
  let baseTarget: string | undefined;
  for (let node = pending.pop(); node; node = pending.pop()) {
    if (!defaultTreeAdapter.isElementNode(node)) {
      continue;
    }
    if (node.namespaceURI === html.NS.HTML) {
      if (node.tagName === "base") {
        if (attribute(node, "href") !== undefined) {
          return source;
        }
        baseTarget ??= attribute(node, "target");
      } else if (node.tagName === "a" || node.tagName === "area") {
        links.push(node);
      }
    }
    pending.push(...node.childNodes.toReversed());
  }
  return applyHtmlPreviewEdits(
    source,
    links.flatMap((link) => linkEdit(link, baseTarget) ?? []),
  );
}

function linkEdit(
  link: DefaultTreeAdapterTypes.Element,
  baseTarget: string | undefined,
): HtmlPreviewEdit | null {
  const authoredHref = attribute(link, "href") ?? "";
  let fragmentStart = 0;
  while (fragmentStart < authoredHref.length && authoredHref.charCodeAt(fragmentStart) <= 0x20) {
    fragmentStart += 1;
  }
  const href = authoredHref.slice(fragmentStart);
  const target = attribute(link, "target") ?? baseTarget;
  const location = link.sourceCodeLocation?.attrs?.["href"];
  if (
    !href.startsWith("#") ||
    !location ||
    (target && target.toLowerCase() !== "_self") ||
    attribute(link, "download") !== undefined
  ) {
    return null;
  }
  const escapedHref = href.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
  return {
    start: location.startOffset,
    end: location.endOffset,
    text: `href="about:srcdoc${escapedHref}"`,
  };
}

function attribute(element: DefaultTreeAdapterTypes.Element, name: string): string | undefined {
  return element.attrs.find((candidate) => candidate.name === name)?.value;
}
