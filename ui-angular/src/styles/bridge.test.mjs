import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { compile } from "sass";
import { cascade, contrast, parseRules, resolveColor } from "./theme-colors.mjs";

const src = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const original = path.resolve(src, "../../ui");
const carbon = path.dirname(createRequire(import.meta.url).resolve("@carbon/styles/package.json"));

const bridge = parseRules(
  compile(path.join(src, "styles.scss"), {
    // The second path is where pnpm puts the packages that @carbon/styles itself imports.
    loadPaths: [path.resolve(src, "../node_modules"), path.resolve(carbon, "../..")],
    quietDeps: true,
  }).css,
);
const read = (file) => parseRules(fs.readFileSync(path.join(original, file), "utf8"));
const base = read("src/styles/base.css");

const PALETTES = fs
  .readdirSync(path.join(original, "public/themes"))
  .map((file) => path.basename(file, ".css"))
  .filter((name) => name !== "native-ios");

const themes = ["claw", ...PALETTES].flatMap((name) =>
  ["dark", "light"].map((mode) => {
    const family = name === "knot" ? "openknot" : name;
    const theme = name === "claw" ? mode : `${family}${mode === "light" ? "-light" : ""}`;
    const attributes = { "data-theme": theme, "data-theme-mode": mode };
    const palette = name === "claw" ? [] : read(`public/themes/${name}.css`);
    return {
      name: theme,
      named: name !== "claw",
      before: cascade([base, palette], attributes),
      after: cascade([bridge, palette], attributes),
    };
  }),
);

// An imported theme whose palette is missing or incomplete.
const unloaded = ["dark", "light"].map((mode) => ({
  name: `custom ${mode} without a palette`,
  before: cascade([base], { "data-theme-mode": mode }),
  after: cascade([bridge], {
    "data-theme": mode === "dark" ? "custom" : "custom-light",
    "data-theme-mode": mode,
  }),
}));

const color = (tokens, name) => resolveColor(`var(${name})`, tokens);
const isColor = (tokens, name) => {
  try {
    return Boolean(color(tokens, name));
  } catch {
    return false;
  }
};

// "var(--a)" and "color-mix(…)", but not "var(--a) var(--b)" or a shadow.
function isSingleValue(value) {
  let depth = 0;
  return [...value].every((char) => {
    depth += char === "(" ? 1 : char === ")" ? -1 : 0;
    return depth > 0 || !/[\s,]/u.test(char);
  });
}

function belowFloor({ name, before, after }, pairs, floor) {
  return pairs.flatMap(([ink, surface]) => {
    const is = contrast(color(after, ink), color(after, surface));
    const was = contrast(color(before, ink), color(before, surface));
    return is + 0.05 < Math.min(was, floor)
      ? [`${name}: ${ink} on ${surface} ${was.toFixed(2)} -> ${is.toFixed(2)}`]
      : [];
  });
}

test("every variable of the original's base.css exists in every theme", () => {
  for (const { name, before, after } of [...themes, ...unloaded]) {
    const missing = [...before.keys()].filter((variable) => !after.has(variable));
    assert.deepEqual(missing, [], name);
  }
});

test("no colour depends on itself or on an unknown variable", () => {
  const accent = { "--accent": "#aa3366", "--accent-muted": "#aa3366", "--primary": "#aa3366" };
  const inline = Object.entries(accent).map(([name, value]) => `${name}: ${value}`);
  const withAccent = ["dark", "light"].map((mode) => ({
    name: `${mode} with an own accent`,
    after: new Map([
      ...cascade([bridge], {
        "data-theme": mode,
        "data-theme-mode": mode,
        style: `${inline.join("; ")};`,
      }),
      ...Object.entries(accent),
    ]),
  }));
  for (const { name, after } of [...themes, ...unloaded, ...withAccent]) {
    for (const [variable, value] of after) {
      if (!isSingleValue(value)) continue;
      try {
        color(after, variable);
      } catch (error) {
        assert.doesNotMatch(error.message, /^(cycle|undefined)/u, `${name} ${variable}`);
      }
    }
  }
  for (const { name, after } of withAccent) {
    assert.deepEqual(color(after, "--cds-button-primary"), [170, 51, 102, 1], name);
    assert.deepEqual(color(after, "--cds-interactive"), [170, 51, 102, 1], name);
  }
});

const SURFACES = [
  "--bg",
  "--bg-content",
  "--bg-elevated",
  "--bg-muted",
  "--bg-hover",
  "--card",
  "--panel",
  "--popover",
];
const INKS = [
  "--text",
  "--text-strong",
  "--chat-text",
  "--muted",
  "--muted-strong",
  "--accent",
  "--link",
  "--link-on-tint",
  "--ok",
  "--warn",
  "--danger",
  "--info",
  "--accent-2",
  "--pr-merged",
];

test("text is at least as readable as in the original, or above 7:1", () => {
  const pairs = INKS.flatMap((ink) => SURFACES.map((surface) => [ink, surface]));
  assert.deepEqual(
    themes.flatMap((theme) => belowFloor(theme, pairs, 7)),
    [],
  );
});

test("text is readable without the palette", () => {
  for (const { name, after } of unloaded) {
    for (const ink of ["--text", "--text-strong", "--muted", "--link", "--cds-text-primary"]) {
      const ratio = contrast(color(after, ink), color(after, "--bg"));
      assert.ok(ratio >= 4.5, `${name}: ${ink} ${ratio.toFixed(2)}`);
    }
  }
});

test("text on filled controls keeps the original contrast, or 5:1", () => {
  // 5:1 because white on Carbon's primary button is 5.00, where the light original has 5.17.
  const pairs = [
    ["--accent-foreground", "--accent"],
    ["--primary-foreground", "--primary"],
    ["--primary-foreground", "--primary-hover"],
    ["--destructive-foreground", "--destructive"],
    ["--destructive-foreground", "--destructive-hover"],
    ["--inbox-attention-foreground", "--inbox-attention"],
    ["--chat-composer-placeholder", "--chat-composer-surface"],
    ["--selection-fg", "--selection-bg"],
  ];
  assert.deepEqual(
    themes.flatMap((theme) => belowFloor(theme, pairs, 5)),
    [],
  );
});

test("the focus ring stands out from every surface", () => {
  const surfaces = [...SURFACES, "--chat-composer-surface", "--cds-layer-02", "--cds-field-01"];
  for (const { name, after } of [...themes, ...unloaded]) {
    for (const surface of surfaces) {
      const ratio = contrast(color(after, "--cds-focus"), color(after, surface));
      assert.ok(ratio >= 3, `${name}: ${ratio.toFixed(2)} on ${surface}`);
    }
  }
});

test("a named palette keeps its own surfaces, text and accents", () => {
  // Status colours are Carbon's in every theme that does not set its own.
  const own = [...SURFACES, "--text", "--text-strong", "--muted", "--accent", "--primary", "--link"]
    .concat("--border", "--border-strong", "--border-hover", "--chat-composer-surface")
    .concat("--accent-foreground", "--primary-foreground", "--accent-2", "--panel-hover");
  for (const { name, before, after } of themes.filter((theme) => theme.named)) {
    for (const variable of own) {
      assert.deepEqual(color(after, variable), color(before, variable), `${name} ${variable}`);
    }
  }
});

test("a named palette recolours Carbon elements readably", () => {
  const rows = [
    ["--cds-text-primary", ["background", "layer-01", "layer-02", "layer-selected-01"], 7],
    ["--cds-text-secondary", ["background", "layer-01", "layer-02", "layer-selected-01"], 4.5],
    ["--cds-text-helper", ["background", "layer-01", "layer-02", "field-01"], 4.5],
    ["--cds-text-placeholder", ["field-01"], 4.5],
    ["--cds-text-error", ["background", "layer-01"], 4.5],
    ["--cds-link-primary", ["background", "layer-01"], 4.5],
    ["--cds-text-inverse", ["background-inverse", "button-tertiary", "button-tertiary-hover"], 4.5],
    ["--cds-text-on-color", ["button-secondary", "button-secondary-hover"], 4.5],
    ["--cds-border-strong-01", ["background", "layer-01", "layer-02"], 3],
    ["--primary-foreground", ["button-primary", "button-primary-hover"], 4.5],
    ["--destructive-foreground", ["button-danger-primary", "button-danger-hover"], 4.5],
  ];
  const low = themes
    .filter((theme) => theme.named)
    .flatMap(({ name, after }) =>
      rows.flatMap(([ink, surfaces, floor]) =>
        surfaces
          .map((surface) => [
            surface,
            contrast(color(after, ink), color(after, `--cds-${surface}`)),
          ])
          .filter(([, ratio]) => ratio < floor)
          .map(([surface, ratio]) => `${name}: ${ink} on ${surface} ${ratio.toFixed(2)}`),
      ),
    );
  assert.deepEqual(low, []);
});

test("Carbon elements use Gray 100 in the dark and Gray 10 in the light default theme", () => {
  const [dark, light] = themes.map(({ after }) => after);
  assert.equal(dark.get("--cds-background"), "#161616");
  assert.equal(light.get("--cds-background"), "#f4f4f4");
  assert.deepEqual(color(dark, "--bg"), color(dark, "--cds-background"));
  assert.deepEqual(color(light, "--card"), color(light, "--cds-layer-01"));
  assert.ok(isColor(dark, "--cds-layer") && isColor(light, "--cds-layer"));
});
