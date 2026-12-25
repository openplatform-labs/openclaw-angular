// Resolves theme variables the way a browser does, for bridge.test.mjs. Knows the few colour forms
// that the bridge, ui/src/styles/base.css and the palettes use.
import { JSDOM } from "jsdom";

/** Top-level rules only: media and support variants do not change colours. */
export function parseRules(css) {
  const rules = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//gu, "");
  let index = 0;
  while (index < text.length) {
    const open = text.indexOf("{", index);
    if (open < 0) break;
    const selector = text.slice(index, open).trim();
    let depth = 1;
    let close = open + 1;
    for (; depth > 0 && close < text.length; close += 1) {
      if (text[close] === "{") depth += 1;
      else if (text[close] === "}") depth -= 1;
    }
    if (!selector.startsWith("@")) {
      rules.push({ selector, values: declarations(text.slice(open + 1, close - 1)) });
    }
    index = close;
  }
  return rules;
}

function declarations(body) {
  const values = new Map();
  for (const [, name, value] of body.matchAll(/(--[\w-]+)\s*:\s*((?:url\("[^"]*"\)|[^;])+)/gu)) {
    values.set(name, value.replace(/\s+/gu, " ").trim());
  }
  return values;
}

// Attributes and classes outside :where(). :root counts the same for every rule.
function weight(selector) {
  let outside = "";
  let depth = 0;
  for (let i = 0; i < selector.length; i += 1) {
    if (selector.startsWith(":where(", i)) {
      depth += 1;
      i += 6;
    } else if (depth > 0) {
      depth += selector[i] === "(" ? 1 : selector[i] === ")" ? -1 : 0;
    } else {
      outside += selector[i];
    }
  }
  return (outside.match(/[[.]/gu) ?? []).length;
}

/** The custom properties that <html> has when it carries the given attributes. */
export function cascade(sheets, attributes) {
  const root = new JSDOM("<!doctype html>").window.document.documentElement;
  for (const [name, value] of Object.entries(attributes)) root.setAttribute(name, value);
  const matching = sheets
    .flat()
    .filter(({ selector }) => selector.includes(":root") && !selector.includes("::"))
    .filter(({ selector }) => root.matches(selector))
    .map((rule) => ({ rule, weight: weight(rule.selector) }))
    .toSorted((a, b) => a.weight - b.weight);
  const values = matching.flatMap(({ rule }) => [...rule.values]);
  const isImportant = ([, value]) => value.endsWith("!important");
  return new Map([
    ...values.filter((entry) => !isImportant(entry)),
    ...values
      .filter(isImportant)
      .map(([name, value]) => [name, value.replace(/\s*!important$/u, "")]),
  ]);
}

function splitArguments(text) {
  const parts = [""];
  let depth = 0;
  for (const char of text) {
    if (char === "," && depth === 0) {
      parts.push("");
      continue;
    }
    depth += char === "(" ? 1 : char === ")" ? -1 : 0;
    parts[parts.length - 1] += char;
  }
  return parts.map((part) => part.trim());
}

const NAMED = { white: [255, 255, 255, 1], black: [0, 0, 0, 1], transparent: [0, 0, 0, 0] };

/** Returns [red, green, blue, alpha]. Throws on a var() cycle or an unknown variable. */
export function resolveColor(value, tokens, path = []) {
  const text = value.trim();
  if (NAMED[text]) return NAMED[text];
  if (/^#[\da-f]{6}$/iu.test(text)) {
    return [...[1, 3, 5].map((at) => Number.parseInt(text.slice(at, at + 2), 16)), 1];
  }
  if (/^#[\da-f]{3}$/iu.test(text)) {
    return [...[1, 2, 3].map((at) => Number.parseInt(text[at] + text[at], 16)), 1];
  }
  const [, name, body] = text.match(/^([\w-]+)\((.*)\)$/u) ?? [];
  if (name === "var") {
    const [variable, fallback] = splitArguments(body);
    if (path.includes(variable)) throw new Error(`cycle: ${[...path, variable].join(" > ")}`);
    const next = tokens.get(variable) ?? fallback;
    if (next === undefined) throw new Error(`undefined: ${[...path, variable].join(" > ")}`);
    return resolveColor(next, tokens, [...path, variable]);
  }
  if (name === "rgb" || name === "rgba") {
    const parts = body.split(/[\s,/]+/u);
    const alpha = parts[3] ?? "1";
    return [
      ...parts.slice(0, 3).map(Number),
      Number.parseFloat(alpha) / (alpha.endsWith("%") ? 100 : 1),
    ];
  }
  if (name === "color-mix") {
    const [space, first, second] = splitArguments(body);
    // oklab is only used for tints between two greys; srgb is close enough for a contrast check.
    if (!/^in (srgb|oklab)$/u.test(space)) throw new Error(`colour space: ${text}`);
    const [, color, percent] = first.match(/^(.*\S)\s+(\S+%|var\(.*\)|calc\(.*\))$/u) ?? [];
    const share = resolvePercent(percent, tokens);
    const a = resolveColor(color, tokens, path);
    const b = resolveColor(second, tokens, path);
    const alpha = a[3] * share + b[3] * (1 - share);
    return [
      ...[0, 1, 2].map((at) =>
        alpha === 0 ? 0 : (a[at] * a[3] * share + b[at] * b[3] * (1 - share)) / alpha,
      ),
      alpha,
    ];
  }
  throw new Error(`cannot read colour: ${text}`);
}

function resolvePercent(value, tokens) {
  const variable = value.match(/var\((--[\w-]+)\)/u)?.[1];
  const number = Number.parseFloat(variable ? tokens.get(variable) : value) / 100;
  return value.includes("/ 2") ? number / 2 : number;
}

export function over(color, background) {
  return [0, 1, 2].map((at) => color[at] * color[3] + background[at] * (1 - color[3])).concat(1);
}

function luminance([red, green, blue]) {
  const [r, g, b] = [red, green, blue].map((value) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(foreground, background) {
  const a = luminance(over(foreground, background));
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function toHex(color) {
  const hex = color.slice(0, 3).map((value) => Math.round(value).toString(16).padStart(2, "0"));
  return `#${hex.join("")}${color[3] < 1 ? ` / ${color[3].toFixed(2)}` : ""}`;
}
