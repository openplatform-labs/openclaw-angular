/** After ui/src/components/link-reader-markdown.tsx. Fetched pages are untrusted. */
import { parseCanonicalIpAddress } from "@openclaw/net-policy/ip";
import { escapeHtml } from "@openclaw-src/shared/html-escape.js";
import { installMarkdownEmoji } from "@ui/components/markdown-emoji.ts";
import { createMarkdownParser } from "@ui/components/markdown-parser.ts";
import { normalizeMarkdownRenderOptions } from "@ui/components/markdown-render-options.ts";
import { t } from "@ui/i18n/index.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import createDOMPurify from "dompurify";
import { documentUrl } from "./document-url";

/** Fetches a picture through the reader. */
export type LoadImage = (url: string) => Promise<string>;

const documentOptions = normalizeMarkdownRenderOptions({
  mode: "document",
  codeBlockChrome: "none",
  fileLinks: false,
  interactiveImages: false,
  assistantTranscriptRoleHeaders: false,
});
const markdown = createMarkdownParser();
markdown.use(installMarkdownEmoji);
/** HTML in the text that only marks it up. All other HTML is shown as text. */
const PASSIVE_HTML = /^(?:<img\s[^<>]*>\s*|<\/?(?:b|strong|em|i|code|del|s)>|<br\s*\/?>)$/iu;
for (const kind of ["html_inline", "html_block"] as const) {
  const original = markdown.renderer.rules[kind]!;
  markdown.renderer.rules[kind] = (tokens, index, options, env, renderer) => {
    const source = tokens[index]?.content ?? "";
    if (source.trimStart().startsWith("<!--")) {
      return escapeHtml(source.replace(/<!--[\s\S]*?(?:-->|$)/gu, ""));
    }
    return PASSIVE_HTML.test(source) ? source : original(tokens, index, options, env, renderer);
  };
}

/** Its own instance: hooks that other code adds to DOMPurify must not reach these documents. */
const purifier = createDOMPurify(window);
const PASSIVE_TAGS =
  "a b blockquote br code del details div em h1 h2 h3 h4 h5 h6 hr i img input li ol p pre s span strong summary table tbody td th thead tr ul".split(
    " ",
  );
const PASSIVE_ATTRIBUTES = [
  "href",
  "src",
  "alt",
  "title",
  "class",
  "open",
  "start",
  "type",
  "checked",
  "disabled",
];

/** HTML that still has to go through `fillDocument()`. */
export function renderDocument(body: string): string {
  try {
    return markdown.render(body, documentOptions);
  } catch {
    return `<pre>${escapeHtml(body)}</pre>`;
  }
}

function externalAnchor(url: string, label: string): HTMLAnchorElement {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.textContent = label;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  anchor.referrerPolicy = "no-referrer";
  anchor.dataset["linkReaderExternal"] = "";
  return anchor;
}

/** Pictures come only from public servers: never from this page, this computer or its network. */
function isPublicImage(url: URL): boolean {
  const hostname = url.hostname.replace(/\.+$/u, "");
  const localHost =
    !hostname.includes(".") || /(?:^|\.)(?:localhost|local|internal|localdomain)$/u.test(hostname);
  return (
    url.protocol === "https:" &&
    url.origin !== window.location.origin &&
    !localHost &&
    !parseCanonicalIpAddress(hostname)
  );
}

function replaceImage(
  source: HTMLImageElement,
  base: string,
  loadImage: LoadImage | undefined,
  signal: AbortSignal,
): void {
  const url = documentUrl(source.getAttribute("src") ?? "", base);
  const label = source.alt.trim() || t("linkReader.image");
  const wrapper = document.createElement("span");
  wrapper.className = "lr-image";
  const caption = document.createElement("span");
  caption.className = "lr-image-caption";
  const status = document.createElement("span");
  status.textContent = label;
  caption.append(status);
  const linkedImage = source.closest("a");
  if (url && ["https:", "http:"].includes(url.protocol)) {
    caption.append(" · ", externalAnchor(url.href, t("linkReader.openImage")));
  }
  if (url && isPublicImage(url)) {
    const image = document.createElement("img");
    image.alt = label;
    image.crossOrigin = "anonymous";
    image.referrerPolicy = "no-referrer";
    image.loading = "lazy";
    image.decoding = "async";
    const unavailable = () => {
      if (signal.aborted) {
        return;
      }
      image.hidden = true;
      status.textContent = t("linkReader.imageUnavailable", { title: label });
      status.setAttribute("role", "status");
    };
    listen(image, "error", unavailable, { once: true, signal });
    if (linkedImage) {
      // The author of the page has linked the picture, so it keeps that link.
      wrapper.append(image);
    } else {
      const open = externalAnchor(url.href, "");
      open.setAttribute("aria-label", t("linkReader.openImageTitle", { title: label }));
      open.append(image);
      wrapper.append(open);
    }
    if (loadImage) {
      void loadImage(url.href).then((imageUrl) => {
        if (!signal.aborted && image.isConnected) {
          image.src = imageUrl;
        }
      }, unavailable);
    } else {
      image.src = url.href;
    }
  } else {
    status.textContent = t("linkReader.imageUnavailable", { title: label });
  }
  source.replaceWith(wrapper);
  if (linkedImage) {
    linkedImage.after(caption);
  } else {
    wrapper.append(caption);
  }
}

/**
 * Puts the HTML into the element: only passive tags and attributes, links that `documentUrl()`
 * allows, no pictures from this network, and no form field that works. The returned function ends
 * what still loads.
 */
export function fillDocument(
  element: HTMLElement,
  { html, base, loadImage }: { html: string; base: string; loadImage?: LoadImage | undefined },
): () => void {
  const lifetime = new AbortController();
  const fragment = purifier.sanitize(html, {
    RETURN_DOM_FRAGMENT: true,
    ALLOWED_TAGS: PASSIVE_TAGS,
    ALLOWED_ATTR: PASSIVE_ATTRIBUTES,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  });
  for (const anchor of fragment.querySelectorAll<HTMLAnchorElement>("a")) {
    const url = documentUrl(anchor.getAttribute("href") ?? "", base);
    if (!url) {
      anchor.removeAttribute("href");
    } else {
      anchor.href = url.href;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
      anchor.referrerPolicy = "no-referrer";
    }
  }
  for (const input of fragment.querySelectorAll("input")) {
    input.type = "checkbox";
    input.disabled = true;
  }
  for (const image of fragment.querySelectorAll<HTMLImageElement>("img")) {
    replaceImage(image, base, loadImage, lifetime.signal);
  }
  element.replaceChildren(fragment);
  return () => lifetime.abort();
}
