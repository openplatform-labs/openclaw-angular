import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import {
  disposeConfigFormFixture,
  expectElement,
  renderNodeFixture,
} from "./testing/config-form-fixtures";

prepareJsdomForCarbon();

describe("on and off with Carbon controls", () => {
  let container: HTMLElement;
  beforeEach(() => {
    container = document.body.appendChild(document.createElement("div"));
  });
  afterEach(() => {
    disposeConfigFormFixture(container);
    container.remove();
  });

  const render = (options: Partial<ConfigNodeRenderParams>) => {
    const onPatch = vi.fn<ConfigNodeRenderParams["onPatch"]>();
    renderNodeFixture(container, {
      schema: { type: "boolean", title: "Receipts" },
      value: undefined,
      path: ["receipts"],
      onPatch,
      ...options,
    });
    return options.onPatch ?? onPatch;
  };
  const toggle = () => expectElement(container.querySelector("cds-toggle"), "toggle");
  const press = async (element: { updateComplete: Promise<unknown> } & HTMLElement) => {
    await element.updateComplete;
    element.shadowRoot?.querySelector<HTMLElement>("button, input")?.click();
    await element.updateComplete;
  };

  it("sends the new state and shows a default as such", async () => {
    const onPatch = render({ schema: { type: "boolean", title: "Receipts", default: true } });
    expect(toggle().toggled).toBe(true);
    expect(toggle().labelText).toBe("Receipts");
    expect(container.querySelector(".cfg-default-control")).not.toBeNull();
    await press(toggle());
    expect(onPatch).toHaveBeenCalledExactlyOnceWith(["receipts"], false);
  });

  it("goes back when the owner refuses", async () => {
    const onPatch = render({ value: true, onPatch: vi.fn(() => false) });
    await press(toggle());
    expect(onPatch).toHaveBeenCalledExactlyOnceWith(["receipts"], false);
    expect(toggle().toggled).toBe(true);
  });

  it("does nothing while it is disabled", async () => {
    const onPatch = render({ value: true, disabled: true });
    await press(toggle());
    container.querySelector<HTMLElement>(".settings-row")?.click();
    expect(onPatch).not.toHaveBeenCalled();
  });

  it("is a named switch without a label of its own, and a checkbox in a dense form", async () => {
    render({ value: false, showLabel: false });
    expect(toggle().labelText).toBe("Receipts");
    const onPatch = render({ value: false, compact: true });
    expect(container.querySelector("cds-toggle")).toBeNull();
    const checkbox = expectElement(container.querySelector("cds-checkbox"), "checkbox");
    await press(checkbox);
    expect(onPatch).toHaveBeenCalledExactlyOnceWith(["receipts"], true);
  });

  it("is a list when the gateway decides what no value means", () => {
    render({ hints: { receipts: { placeholder: "Default: on" } } });
    expect(container.querySelector("cds-toggle")).toBeNull();
    const entries = container.querySelectorAll("cds-select-item");
    expect(Array.from(entries, (entry) => entry.textContent?.trim())).toEqual([
      "Default: on",
      "On",
      "Off",
    ]);
  });
});
