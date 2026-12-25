import { buildWidgetThemeMessage } from "@ui/lib/widget-theme.ts";

const THEMED_EMBED = /^\/embed\/(?:channel|thread)\/[^/]+\/[^/]+\/?$/u;

/** The gateway names any address. Only a web page is opened. */
export function resolveDiscussionUrl(value: string | undefined): string | null {
  const url = value ? URL.parse(value) : null;
  return url && (url.protocol === "https:" || url.protocol === "http:") ? url.href : null;
}

/**
 * The address for the frame. A page of this origin could reach the UI from its frame, so it gets
 * none. A page that asks for it is told the colours of the UI.
 */
export function resolveDiscussionEmbedUrl(value: string | undefined): string | null {
  const resolved = resolveDiscussionUrl(value);
  if (!resolved) {
    return null;
  }
  const url = new URL(resolved);
  if (url.origin === window.location.origin) {
    return null;
  }
  if (url.searchParams.get("openclawHostTheme") !== "1" || !THEMED_EMBED.test(url.pathname)) {
    return url.href;
  }
  const isLight = document.documentElement.dataset["themeMode"] === "light";
  url.searchParams.set("theme", isLight ? "light" : "dark");
  url.searchParams.set("hostOrigin", window.location.origin);
  const { tokens } = buildWidgetThemeMessage();
  if (Object.keys(tokens).length > 0) {
    url.searchParams.set("themeTokens", JSON.stringify(tokens));
  }
  return url.href;
}
