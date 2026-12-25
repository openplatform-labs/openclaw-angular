import type { ConfigNodeRenderParams } from "@ui/components/config-form.node.shared.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import {
  disposeConfigFormFixture,
  expectElement,
  renderNodeFixture,
} from "./testing/config-form-fixtures";

prepareJsdomForCarbon();

describe("text and number fields", () => {
  let container: HTMLElement;
  let value: unknown;
  let accepts: boolean;
  const onPatch = vi.fn<ConfigNodeRenderParams["onPatch"]>();

  beforeEach(() => {
    container = document.body.appendChild(document.createElement("div"));
    value = undefined;
    accepts = true;
    onPatch.mockReset();
  });
  afterEach(() => {
    disposeConfigFormFixture(container);
    container.remove();
  });

  /** An owner that keeps what it accepts. */
  function render(
    options: Pick<ConfigNodeRenderParams, "schema"> & Partial<ConfigNodeRenderParams>,
  ) {
    const draw = () => {
      renderNodeFixture(container, { value, path: ["field"], onPatch, ...options });
    };
    onPatch.mockImplementation((_path, next) => {
      if (!accepts) return false;
      value = next;
      draw();
      return true;
    });
    draw();
  }
  const field = () => expectElement(container.querySelector<HTMLInputElement>("input"), "field");
  const alert = () =>
    expectElement(container.querySelector<HTMLElement>("[role=alert]"), "message");
  const type = (text: string) => {
    field().value = text;
    field().dispatchEvent(new Event("input", { bubbles: true }));
  };
  const press = (key: string) => {
    const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
    field().dispatchEvent(event);
    return event.defaultPrevented;
  };
  const step = (name: string) =>
    expectElement(
      container.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`),
      name,
    ).click();

  it("steps from the default with the arrow keys and the buttons", () => {
    render({ schema: { type: "integer", title: "Retries", default: 3, maximum: 5 } });
    field().focus();
    expect(field().placeholder).toBe("Default: 3");
    expect(press("ArrowUp")).toBe(true);
    expect([value, field().value]).toEqual([4, "4"]);
    // From here on the browser steps by itself.
    expect(press("ArrowUp")).toBe(false);
    step("Retries: +1");
    expect(value).toBe(5);
    step("Retries: +1");
    expect([value, field().value]).toEqual([5, "5"]);
    step("Retries: -1");
    expect(value).toBe(4);
  });

  it("keeps text that the schema refuses in the field, and sends nothing", () => {
    value = "alpha";
    render({ schema: { type: "string", title: "Name", pattern: "^[a-z]+$" }, isRequired: true });
    type("A1");
    expect(onPatch).not.toHaveBeenCalled();
    expect(field().value).toBe("A1");
    expect(field().getAttribute("aria-invalid")).toBe("true");
    expect(field().getAttribute("aria-describedby")?.split(" ")).toContain(alert().id);
    expect([alert().hidden, alert().textContent]).toEqual([false, field().validationMessage]);
    type("beta");
    expect(onPatch).toHaveBeenCalledExactlyOnceWith(["field"], "beta");
    expect(alert().hidden).toBe(true);
  });

  it("shows the old value again when the owner refuses the new one", () => {
    value = "alpha";
    accepts = false;
    render({ schema: { type: "string", title: "Name" } });
    type("beta");
    expect(onPatch).toHaveBeenCalledExactlyOnceWith(["field"], "beta");
    expect(field().value).toBe("alpha");
  });

  it("says which country a phone number belongs to", () => {
    value = "+4930123456";
    render({
      schema: { type: "string", title: "Phone" },
      hints: { field: { presentation: "phone-number" } },
    });
    expect(
      container.querySelector(".settings-phone-presentation__value")?.textContent?.trim(),
    ).toBe("Germany · +49 30 123456");
  });

  it("never puts a hidden value into the page, and shows it when its owner reveals it", () => {
    value = "example";
    const onToggleSensitivePath = vi.fn();
    const secret = {
      schema: { type: "string", title: "Token" },
      hints: { field: { sensitive: true } },
      onToggleSensitivePath,
    };
    render(secret);
    expect(field().value).toBe("");
    expect(field().readOnly).toBe(true);
    expect(container.innerHTML).not.toContain("example");
    type("x");
    expect(onPatch).not.toHaveBeenCalled();
    field().click();
    expect(onToggleSensitivePath).toHaveBeenCalledExactlyOnceWith(["field"]);
    render({ ...secret, isSensitivePathRevealed: () => true });
    expect([field().value, field().readOnly]).toEqual(["example", false]);
  });

  it.each([
    [true, "Edit reference in Raw."],
    [false, "Edit reference in config file."],
  ])("leads from a reference to where it can be edited (raw: %s)", (rawAvailable, placeholder) => {
    value = { source: "env", provider: "default", id: "EXAMPLE_TOKEN" };
    render({
      schema: { type: "string", title: "Token" },
      hints: { field: { sensitive: true } },
      rawAvailable,
    });
    expect(field()).toMatchObject({ readOnly: true, value: "", placeholder });
    expect(container.innerHTML).not.toContain("EXAMPLE_TOKEN");
    type("[object Object]");
    expect(onPatch).not.toHaveBeenCalled();
  });

  it("keeps an object that is no reference editable", () => {
    value = { malformed: true };
    render({ schema: { type: "string", title: "Mode" }, rawAvailable: false });
    expect(field()).toMatchObject({ readOnly: false, placeholder: "" });
    expect(field().value.replace(/\s+/gu, "")).toBe('{"malformed":true}');
    type("local");
    expect(onPatch).toHaveBeenCalledExactlyOnceWith(["field"], "local");
  });
});
