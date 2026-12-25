import fs from "node:fs";
import path from "node:path";
import { repoRoot } from "../scripts/import-graph.mjs";

const DOCUMENT = path.join(repoRoot, "ui/index.html");

/** Where src/index.html takes in what the page shows and does before the app starts. */
const HEAD = "<!-- openclaw-boot-head -->";
const BODY = "<!-- openclaw-boot-body -->";

/**
 * The variables of the default theme that the boot frame uses, for as long as the style sheet
 * loads. The named themes bring their own. index-html.test.mjs compares them with src/styles.
 */
export const BOOT_COLORS = {
  dark: {
    "--bg": "#161616",
    "--bg-content": "#161616",
    "--text": "#c6c6c6",
    "--text-strong": "#f4f4f4",
    "--muted": "#a8a8a8",
    "--sidebar-rail-surface": "#1d1d1d",
    "--icon-interactive": "color-mix(in srgb, var(--text) 48.4%, transparent)",
    "--chat-composer-surface": "#262626",
  },
  light: {
    "--bg": "#f4f4f4",
    "--bg-content": "#f4f4f4",
    "--text": "#313131",
    "--text-strong": "#161616",
    "--muted": "#525252",
    "--sidebar-rail-surface": "#ececec",
    "--icon-interactive": "color-mix(in srgb, var(--text) 60%, transparent)",
    "--chat-composer-surface": "#ffffff",
  },
};

/** Colours of ui/index.html that are Carbon colours here, with what they paint. */
const COLORS = [
  ["background: #111318;", `background: ${BOOT_COLORS.dark["--bg"]};`],
  // The page that says why the app did not start.
  ["light-dark(#f8f8f8, #0e1015)", "light-dark(#f4f4f4, #161616)"],
  ["light-dark(#202020, #f4f4f5)", "light-dark(#161616, #f4f4f4)"],
  ["light-dark(#5e5e5e, #8e8e97)", "light-dark(#525252, #a8a8a8)"],
  ["light-dark(#bd4531, #ff5c5c)", "light-dark(#0f62fe, #ffffff)"],
  ["light-dark(#bd4531, #d13c3c)", "#0f62fe"],
  ["light-dark(#a83c29, #c22e2e)", "#0050e6"],
];

const variables = (colors) =>
  Object.entries(colors)
    .map(([name, value]) => `${name}: ${value};`)
    .join(" ");

/** `:where()` counts nothing, so every rule of a theme wins. */
const DEFAULT_THEME = `
      :where(html) { ${variables(BOOT_COLORS.dark)} }
      :where(html[data-theme-mode="light"]) { ${variables(BOOT_COLORS.light)} }
`;

function only(text, pattern, what) {
  const found = [...text.matchAll(pattern)];
  if (found.length !== 1) {
    throw new Error(
      `${DOCUMENT} has ${found.length} times ${what}, see builders/boot-document.mjs`,
    );
  }
  return found[0];
}

function replaceKnown(text, from, to) {
  if (!text.includes(from)) {
    throw new Error(`${DOCUMENT} no longer has ${from}, see builders/boot-document.mjs`);
  }
  return text.replaceAll(from, to);
}

/**
 * The parts of ui/index.html that work before the app: the script that finds the theme, the frame
 * with the message box, and the page for an app that does not start. `inlineSidebar` is
 * inlineControlUiStatusSidebar() of ui/config.
 */
export function readBootDocument(inlineSidebar) {
  const source = inlineSidebar(fs.readFileSync(DOCUMENT, "utf8")).replace(
    // Not <openclaw-apple-touch-icon> and the like.
    /\bopenclaw-app\b(?!-)/gu,
    "app-root",
  );
  const [head] = only(source, /<head>[\s\S]*<\/head>/gu, "<head>");
  const [, body] = only(source, /<body>([\s\S]*)<\/body>/gu, "<body>");
  const [script] = only(head, /<script\b[^>]*>[\s\S]*?<\/script>/gu, "a script in <head>");
  const [, styles] = only(head, /<style>([\s\S]*?)<\/style>/gu, "<style>");
  const [main] = only(body, /<script\b[^>]*\bsrc="[^"]*"[^>]*><\/script>/gu, "a script file");
  const colored = COLORS.reduce((text, [from, to]) => replaceKnown(text, from, to), styles);
  // The app marks the area of a page that loads with an element, the original with a class.
  const adapted = replaceKnown(
    colored,
    ".lazy-view-state--route",
    ":is(.lazy-view-state--route, app-outlet-states > app-loading-state)",
  );
  return {
    script,
    styles: `<style id="openclaw-boot-frame">${DEFAULT_THEME}${adapted}</style>`,
    body: body.replace(main, "").trim(),
  };
}

/** Puts the parts into src/index.html. The gallery only gets the styles, for its splash. */
export function insertBootDocument(html, { script, styles, body }) {
  if (!html.includes(HEAD) && !html.includes(BODY)) {
    return html.replace(/<head\b[^>]*>/iu, (head) => `${head}\n${styles}`);
  }
  for (const mark of [HEAD, BODY]) {
    if (html.split(mark).length !== 2) {
      throw new Error(`index.html needs ${mark} once.`);
    }
  }
  return html.replace(HEAD, () => `${script}\n${styles}`).replace(BODY, () => body);
}
