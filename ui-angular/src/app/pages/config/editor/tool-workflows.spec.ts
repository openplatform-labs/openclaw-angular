import { readToolWorkflows } from "./tool-workflows";

function workflows(config: Record<string, unknown>, disabled = false) {
  const patch = vi.fn();
  return { patch, ...readToolWorkflows({ config, disabled, patch }) };
}

it.each([
  [undefined, true],
  [null, false],
  [false, false],
  [true, true],
  ["auto", true],
  [{}, false],
  [{ timeoutMs: 5000 }, false],
  [{ enabled: false }, false],
  [{ enabled: true }, true],
  [{ enabled: "auto" }, true],
])("reads Code Mode %j", (codeMode, enabled) => {
  expect(workflows({ tools: { codeMode } }).codeMode.checked).toBe(enabled);
});

it.each([
  [undefined, true],
  [null, false],
  [false, false],
  [true, true],
  [{}, false],
  [{ mode: "directory" }, true],
  [{ enabled: false, mode: "directory" }, false],
  [{ enabled: true, maxSearchLimit: 3 }, true],
])("reads Tool Search %j", (toolSearch, enabled) => {
  expect(workflows({ tools: { toolSearch } }).toolSearch.checked).toBe(enabled);
});

it("selects Auto, never force-on, and retains Code Mode options", () => {
  const { codeMode, patch } = workflows({
    tools: { codeMode: { enabled: false, executor: "quickjs", timeoutMs: 5000 } },
  });
  codeMode.change(true);
  expect(patch).toHaveBeenCalledExactlyOnceWith(["tools", "codeMode"], {
    enabled: "auto",
    executor: "quickjs",
    timeoutMs: 5000,
  });
});

it("disables Tool Search without losing its mode or limits", () => {
  const { toolSearch, patch } = workflows({
    tools: { toolSearch: { mode: "directory", maxSearchLimit: 3 } },
  });
  toolSearch.change(false);
  expect(patch).toHaveBeenCalledExactlyOnceWith(["tools", "toolSearch"], {
    enabled: false,
    mode: "directory",
    maxSearchLimit: 3,
  });
});

it.each([
  [undefined, { enabled: "auto", executor: "quickjs" }],
  [false, { enabled: false, executor: "quickjs" }],
  [true, { enabled: true, executor: "quickjs" }],
  ["auto", { enabled: "auto", executor: "quickjs" }],
  [{ timeoutMs: 5000 }, { timeoutMs: 5000, executor: "quickjs" }],
])("preserves %j activation while choosing an executor", (codeMode, expected) => {
  const { executor, patch } = workflows({ tools: { codeMode } });
  executor.change("quickjs");
  expect(patch).toHaveBeenCalledExactlyOnceWith(["tools", "codeMode"], expected);
});

it("changes nothing while disabled", () => {
  const { codeMode, executor, toolSearch, patch, disabled } = workflows({}, true);
  expect(disabled).toBe(true);
  codeMode.change(false);
  executor.change("quickjs");
  toolSearch.change(false);
  expect(patch).not.toHaveBeenCalled();
});

it("tells owners that QuickJS lets invited guests use Code Mode", () => {
  const { executor } = workflows({});
  expect(executor.title).toBe("Code Mode executor");
  expect(executor.value).toBe("node");
  expect(executor.description).toContain("Choose QuickJS to let invited guests use Code Mode.");
});
