import { analyzeConfigSchema } from "@ui/components/config-form.analyze.ts";
import type { JsonSchema } from "@ui/components/config-form.shared.ts";
import { afterEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import {
  disposeConfigFormFixture,
  expectElement,
  renderAnalyzedFormFixture,
  renderNodeFixture,
} from "./testing/config-form-fixtures";

prepareJsdomForCarbon();

type Select = HTMLElementTagNameMap["cds-select"];
type RadioGroup = HTMLElementTagNameMap["cds-radio-button-group"];

const containers: HTMLElement[] = [];
afterEach(() => {
  for (const container of containers.splice(0)) {
    disposeConfigFormFixture(container);
    container.remove();
  }
});

function mount(): HTMLElement {
  const container = document.body.appendChild(document.createElement("div"));
  containers.push(container);
  return container;
}

/** One choice whose owner keeps what it accepts. */
function choice(
  options: unknown[],
  initial: unknown,
  { accept = true, ...field }: { accept?: boolean; default?: unknown; required?: boolean } = {},
) {
  const container = mount();
  const mode: JsonSchema = {
    title: "Typed mode",
    description: "How it runs.",
    enum: options,
    ...(field.default !== undefined ? { default: field.default } : {}),
  };
  const analysis = analyzeConfigSchema({
    type: "object",
    properties: {
      settings: { type: "object", required: field.required ? ["mode"] : [], properties: { mode } },
    },
  });
  let current = initial;
  const onPatch = vi.fn((_path: Array<string | number>, value: unknown) => {
    if (!accept) return false;
    current = value;
    draw();
    return true;
  });
  const draw = () =>
    renderAnalyzedFormFixture(container, analysis, {
      value: { settings: current === undefined ? {} : { mode: current } },
      onPatch,
    });
  draw();
  const control = expectElement(
    container.querySelector<Select | RadioGroup>("cds-select, cds-radio-button-group"),
    "Carbon control",
  );
  // The value of a list is the label, which Carbon shows as a tooltip.
  const entries = () => [...control.querySelectorAll("cds-select-item")];
  const list = control.localName === "cds-select";
  return {
    control,
    onPatch,
    value: () =>
      list
        ? entries().find((entry) => entry.value === control.value)?.dataset["value"]
        : control.value,
    choose(choice: string) {
      const value = list
        ? expectElement(
            entries().find((entry) => entry.dataset["value"] === choice),
            choice,
          ).value
        : choice;
      control.value = value;
      control.dispatchEvent(
        new CustomEvent(list ? "cds-select-selected" : "cds-radio-button-group-changed", {
          detail: { value },
        }),
      );
    },
  };
}

const cases = [
  { name: "a radio group", tag: "cds-radio-button-group", options: [1, 2, "1"], typed: "1" },
  { name: "a list", tag: "cds-select", options: [1, 2, "1", "2", 3, "3"], typed: "1" },
];

describe("choices with Carbon controls", () => {
  it.each(cases)("keeps the type of a value in $name", ({ options, tag, typed }) => {
    const view = choice(options, 1);
    expect(view.control.localName).toBe(tag);
    expect(view.value()).toBe("0");
    view.choose("2");
    expect(view.onPatch).toHaveBeenLastCalledWith(["settings", "mode"], typed);
    expect(view.value()).toBe("2");
    view.choose("0");
    expect(view.onPatch).toHaveBeenLastCalledWith(["settings", "mode"], 1);
  });

  it.each(cases)("goes back after a refused change in $name", ({ options, typed }) => {
    const view = choice(options, typed, { accept: false });
    view.choose("0");
    expect(view.onPatch).toHaveBeenLastCalledWith(["settings", "mode"], 1);
    expect(view.value()).toBe("2");
  });

  it("names a list with what the row says about it", () => {
    const { control } = choice(["a", "b", "c", "d"], "a", { required: true });
    expect((control as Select).labelText).toBe("Typed mode. Required. How it runs.");
  });

  it("gives Carbon the labels, because it shows the value as a tooltip", () => {
    const { control } = choice(["a", "b", "c", "d", "A"], undefined, { default: "a" });
    expect(control.value).toBe("Use default (A)");
    const values = Array.from(control.querySelectorAll("cds-select-item"), ({ value }) => value);
    expect(new Set(values).size).toBe(values.length);
  });

  it("offers the default, null and no value as entries of their own", () => {
    const nullable = choice(["a", "b", null], null, { default: "b" });
    const entries = Array.from(nullable.control.querySelectorAll("cds-select-item"), (item) => [
      item.dataset["value"],
      item.textContent?.trim(),
    ]);
    expect(entries.map(([value]) => value)).toEqual(["__unset__", "__null__", "0", "1"]);
    expect(entries[0]?.[1]).toBe("Use default (B)");
    expect(nullable.value()).toBe("__null__");
    nullable.choose("__unset__");
    expect(nullable.onPatch).toHaveBeenLastCalledWith(["settings", "mode"], undefined);
    expect(nullable.value()).toBe("__unset__");
  });

  it("does not offer to clear a required value without a default", () => {
    const { control } = choice(["a", "b", "c", "d"], "a", { required: true });
    expect(control.querySelector("cds-select-item")?.disabled).toBe(true);
  });

  it("names a dynamic inherited value without choosing a guessed one", () => {
    const container = mount();
    const onPatch = vi.fn();
    renderNodeFixture(container, {
      schema: { type: "string", enum: ["steer", "queue"] },
      value: undefined,
      path: ["mode"],
      hints: { mode: { placeholder: "Default: server queue mode", inheritedDefault: true } },
      onPatch,
    });
    const select = expectElement(container.querySelector("cds-select"), "list");
    const first = select.querySelector("cds-select-item");
    expect(first?.dataset["value"]).toBe("__unset__");
    expect(first?.textContent?.trim()).toBe("Default: server queue mode");
    expect(select.value).toBe(first?.value);
    expect(onPatch).not.toHaveBeenCalled();
  });

  it("writes a default down when it is chosen again, but not a value of its own", () => {
    const container = mount();
    const onPatch = vi.fn();
    const draw = (value: unknown, disabled = false) =>
      renderNodeFixture(container, {
        schema: { type: "string", enum: ["light", "dark", "system"], default: "system" },
        value,
        path: ["sample"],
        disabled,
        onPatch,
      });
    draw(undefined);
    const system = expectElement(
      container.querySelector<HTMLElement>('cds-radio-button[value="2"]'),
      "selected radio",
    );
    system.click();
    expect(onPatch).toHaveBeenCalledExactlyOnceWith(["sample"], "system");
    draw("system");
    onPatch.mockClear();
    system.click();
    draw(undefined, true);
    system.click();
    expect(onPatch).not.toHaveBeenCalled();
  });
});
