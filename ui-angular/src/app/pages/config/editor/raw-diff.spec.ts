import { warmJson5 } from "@ui/lib/json5-runtime.ts";
import { createConfigViewState } from "@ui/pages/config/view-state.ts";
import { computeRawDiff, formatConfigDiffPath, renderRawDiffValue } from "./raw-diff";

const diffOf = (original: string, current: string) =>
  computeRawDiff(createConfigViewState(), original, current);

describe("raw diff", () => {
  beforeAll(async () => {
    await warmJson5();
  });

  it.each([
    ["empty", "[]", "[]", false],
    ["nested JSON5", "[null, {a: [true,],},]", "[null, {a: [true]}]", false],
    ["length", "[1]", "[1, 2]", true],
    ["last value", '[1, {"a": [2]}]', '[1, {"a": [3]}]', true],
    ["object key", '[{"a": 1}]', '[{"b": 1}]', true],
  ] as const)("preserves %s comparisons", (_name, original, current, differs) => {
    expect(diffOf(`{items: ${original}}`, `{items: ${current}}`)).toEqual(
      differs ? [{ path: ["items"], from: JSON.parse(original), to: JSON.parse(current) }] : [],
    );
  });

  it("does not admit JSON5 array elisions", () => {
    expect(diffOf("{items: [1, 2]}", "{items: [1,, 2]}")).toEqual([]);
  });

  it.each([2000, 2001])("preserves the %i-item conservative comparison boundary", (length) => {
    const raw = JSON.stringify({ items: Array(length).fill(0) });
    expect(diffOf(raw, raw).map(({ path }) => path)).toEqual(length === 2000 ? [] : [["items"]]);
  });

  it.each([31, 32])("preserves the %i-array depth boundary", (depth) => {
    const raw = `{"items":${"[".repeat(depth)}0${"]".repeat(depth)}}`;
    expect(diffOf(raw, raw).map(({ path }) => path)).toEqual(depth === 31 ? [] : [["items"]]);
  });

  it.each([false, true])("preserves node-budget results with an early difference: %s", (early) => {
    const tail = Array.from({ length: 10 }, () => Array(2000).fill(0));
    const diff = diffOf(
      JSON.stringify({ items: [0, tail], after: 0 }),
      JSON.stringify({ items: [early ? 1 : 0, tail], after: 1 }),
    );
    expect(diff.map(({ path }) => path)).toEqual(early ? [["items"], ["after"]] : [["items"]]);
  });

  it("reports added, removed and changed settings, and the root itself", () => {
    expect(diffOf("{a: 1, b: {c: 1}}", "{b: {c: 2}, d: null}")).toEqual([
      { path: ["a"], from: 1, to: undefined },
      { path: ["b", "c"], from: 1, to: 2 },
      { path: ["d"], from: undefined, to: null },
    ]);
    expect(formatConfigDiffPath([])).not.toBe("");
    expect(formatConfigDiffPath(["b", "c"])).toBe("b.c");
  });

  it("does not compare oversized or unreadable text", () => {
    expect(diffOf("{a: 1}", `{a: "${"x".repeat(200_000)}"}`)).toEqual([]);
    expect(diffOf("{a: 1}", "{a: ")).toEqual([]);
  });

  it("keeps the result until the text changes", () => {
    const viewState = createConfigViewState();
    const first = computeRawDiff(viewState, "{a: 1}", "{a: 2}");
    expect(computeRawDiff(viewState, "{a: 1}", "{a: 2}")).toBe(first);
    expect(computeRawDiff(viewState, "{a: 1}", "{a: 3}")).not.toBe(first);
  });

  it("shortens values, and keeps the end of log files", () => {
    const show = (path: string[], value: unknown) => renderRawDiffValue(path, value, {}, false);
    expect(show(["items"], [1])).toBe("[1 item]");
    expect(show(["items"], [1, 2])).toBe("[2 items]");
    expect(show(["name"], undefined)).toBe("undefined");
    expect(show(["name"], "x".repeat(60))).toBe(`"${"x".repeat(36)}...`);
    expect(show(["logging", "file"], "/var/log/openclaw/operations/weekly-summary-north.log")).toBe(
      '"/var/log/open…weekly-summary-north.log"',
    );
    expect(show(["logging", "file"], "/var/log/openclaw/instances/blue/openclaw.log")).toContain(
      'blue/openclaw.log"',
    );
  });

  it("redacts secrets by hint, by name and inside values until revealed", () => {
    const redacted = "[redacted - click reveal to view]";
    const hints = { "integrations.*.credential": { sensitive: true } };
    const path = ["integrations", "foo.bar", "credential"];
    expect(renderRawDiffValue(path, "TOKEN", hints, false)).toBe(redacted);
    expect(renderRawDiffValue(path, "TOKEN", hints, true)).toBe('"TOKEN"');
    expect(renderRawDiffValue(["gateway", "auth", "token"], "TOKEN", {}, false)).toBe(redacted);
    expect(renderRawDiffValue(["openai"], { apiKey: "TOKEN" }, {}, false)).toBe(redacted);
    expect(renderRawDiffValue(path, null, hints, false)).toBe("null");
  });
});
