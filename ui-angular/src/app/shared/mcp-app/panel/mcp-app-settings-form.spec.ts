import { TestBed } from "@angular/core/testing";
import type { McpAppSettings } from "@openclaw-src/shared/mcp-app-extensions.js";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { prepareJsdomForCarbon } from "../../carbon/testing/jsdom";
import { McpAppSettingsForm } from "./mcp-app-settings-form";

prepareJsdomForCarbon();

const initial: McpAppSettings = {
  schema: {
    type: "object",
    properties: {
      enabled: { type: "boolean", title: "Enabled", description: "Shows the parts" },
      color: { type: "string", title: "Color", enum: ["red", "blue"] },
      count: { type: "integer", title: "Count", minimum: 1, maximum: 4 },
      weight: { type: "number", title: "Weight", multipleOf: 0.5 },
      ratio: { type: "number", title: "Ratio" },
      name: { type: "string", title: "Name", minLength: 2, maxLength: 9, pattern: "[A-Z].*" },
    },
    required: ["name"],
  },
  values: { enabled: true, color: "blue", count: 2, weight: 1, name: "Parts" },
  layout: [
    {
      kind: "group",
      title: "Display",
      items: [
        { kind: "property", property: "color" },
        { kind: "tool", tool: "reset", title: "Reset defaults", description: "Forgets all" },
      ],
    },
  ],
};

describe("McpAppSettingsForm", () => {
  beforeEach(() => document.body.replaceChildren());

  async function setup() {
    const fixture = TestBed.createComponent(McpAppSettingsForm);
    document.body.append(fixture.nativeElement);
    fixture.componentRef.setInput("settings", initial);
    const save = vi.fn();
    const tool = vi.fn();
    fixture.componentInstance.save.subscribe(save);
    fixture.componentInstance.tool.subscribe(tool);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    const field = (title: string) =>
      [...page.querySelectorAll("label")]
        .find((label) => label.querySelector("span")?.textContent === title)!
        .querySelector<HTMLInputElement>("input, select")!;
    return {
      fixture,
      page,
      save,
      tool,
      field,
      submit: () => page.querySelector<HTMLButtonElement>("button[type=submit]")!,
      send: () =>
        page.querySelector("form")!.dispatchEvent(new Event("submit", { cancelable: true })),
      async edit(title: string, value: string, event = "input") {
        const target = field(title);
        target.value = value;
        target.dispatchEvent(new Event(event, { bubbles: true }));
        await fixture.whenStable();
      },
      async set(name: string, value: unknown) {
        fixture.componentRef.setInput(name, value);
        await fixture.whenStable();
      },
    };
  }

  it("shows the values in their groups and sends only what was changed, on request", async () => {
    const { page, save, tool, field, submit, send, edit, set } = await setup();
    expect(page.querySelector("legend")!.textContent).toBe("Display");
    expect(page.querySelector("cds-checkbox")!.checked).toBe(true);
    expect(field("Color").value).toBe("blue");
    expect(submit().disabled).toBe(true);
    send();
    expect(save).not.toHaveBeenCalled();

    await edit("Color", "red", "change");
    expect(field("Color").value).toBe("red");
    expect(initial.values["color"]).toBe("blue");
    await set("busy", true);
    expect(field("Color").value).toBe("red");
    expect(field("Color").disabled).toBe(true);
    send();
    expect(save).not.toHaveBeenCalled();
    await set("busy", false);
    expect(submit().disabled).toBe(false);

    page.querySelector<HTMLButtonElement>("fieldset button")!.click();
    expect(tool).toHaveBeenCalledWith("reset");
    send();
    expect(save).toHaveBeenCalledExactlyOnceWith({ color: "red" });

    await set("settings", { ...initial, values: { ...initial.values, count: 3 } });
    expect(submit().disabled).toBe(true);
    expect(field("Color").value).toBe("blue");
    expect(field("Count").value).toBe("3");
  });

  it("lets the browser check the limits of the app", async () => {
    const { save, field, send, edit } = await setup();
    expect(field("Count")).toMatchObject({ type: "number", min: "1", max: "4", step: "1" });
    expect(field("Weight").step).toBe("0.5");
    expect(field("Ratio")).toMatchObject({ step: "any", value: "", min: "" });
    expect(field("Name")).toMatchObject({ required: true, minLength: 2, maxLength: 9 });
    expect(field("Name").pattern).toBe("[A-Z].*");
    await edit("Name", "parts");
    send();
    expect(save).not.toHaveBeenCalled();
    await edit("Name", "Bolts");
    send();
    expect(save).toHaveBeenCalledExactlyOnceWith({ name: "Bolts" });
  });

  it("does not write a field that someone types in, or the lengths are not checked", async () => {
    const { field, edit, set } = await setup();
    const write = vi.spyOn(HTMLInputElement.prototype, "value", "set");
    onTestFinished(() => write.mockRestore());
    await edit("Name", "P");
    // The one of `edit` itself.
    expect(write).toHaveBeenCalledExactlyOnceWith("P");
    await set("settings", { ...initial });
    expect(field("Name").value).toBe("Parts");
  });

  it("keeps the last number while the field is empty", async () => {
    const { save, send, edit, submit } = await setup();
    await edit("Count", "");
    expect(submit().disabled).toBe(true);
    await edit("Count", "4");
    send();
    expect(save).toHaveBeenCalledExactlyOnceWith({ count: 4 });
  });
});
