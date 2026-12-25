import { Component, signal } from "@angular/core";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAvatarPicker } from "../../pages/agents/state/avatar-picker";
import { prepareJsdomForCarbon } from "../carbon/testing/jsdom";
import { button } from "../dialogs/testing/dialog-dom";
import { renderPage, type Page } from "../floating/testing/fixture";
import { AvatarPickerPanel } from "./avatar-picker-panel";
import { DRAWN, drawAvatars } from "./testing/avatar-drawing";

prepareJsdomForCarbon();

const CANDIDATE = { name: "Blossom", description: "Likes to help.", svg: "<svg/>" };

@Component({
  imports: [AvatarPickerPanel],
  template: `
    <openclaw-avatar-picker
      agentId="main"
      [picker]="picker"
      [disabled]="disabled()"
      [embedded]="embedded()"
    />
  `,
})
class Host {
  readonly disabled = signal(false);
  readonly embedded = signal(false);
  readonly loadPreset = vi.fn(async (): Promise<HTMLImageElement | null> => new Image());
  readonly generate = vi.fn(async (_prompt: string) => CANDIDATE);
  readonly select = vi.fn<(picture: string) => void>();
  readonly upload = vi.fn<(file: File) => void>();
  readonly picker = createAvatarPicker({
    disabled: this.disabled,
    loadPreset: this.loadPreset,
    generate: this.generate,
    select: this.select,
    upload: this.upload,
  });
}

let page: Page<Host>;
const presets = () => [...page.root.querySelectorAll<HTMLButtonElement>(".avatar-picker__preset")];
const show = async (mode: "bot" | "generate" | "upload") => {
  page.host.picker.changeMode(mode);
  await page.settle();
};

describe("AvatarPickerPanel", () => {
  beforeEach(async () => {
    drawAvatars();
    page = await renderPage(Host);
  });

  it("offers ready-made characters by name and marks the one in use", async () => {
    expect(page.get("openclaw-avatar-picker").getAttribute("aria-label")).toBeTruthy();
    expect(presets().length).toBeGreaterThan(10);
    expect(presets().every((preset) => preset.getAttribute("aria-label"))).toBe(true);
    expect(presets().every((preset) => preset.querySelector("svg"))).toBe(true);
    const chosen = presets()[2]!;
    chosen.click();
    await vi.waitFor(() => expect(page.host.select).toHaveBeenCalledExactlyOnceWith(DRAWN));
    await page.settle();
    expect(presets().filter((preset) => preset.ariaPressed === "true")).toEqual([chosen]);
  });

  it("keeps the focus on a character while it is prepared, and prepares one at a time", async () => {
    const image = Promise.withResolvers<HTMLImageElement | null>();
    page.host.loadPreset.mockReturnValueOnce(image.promise);
    presets()[0]!.focus();
    presets()[0]!.click();
    await page.settle();
    expect(document.activeElement).toBe(presets()[0]);
    expect(presets()[1]!.getAttribute("aria-disabled")).toBe("true");
    expect(page.root.querySelector('[role="status"]')!.textContent.trim()).not.toBe("");
    presets()[1]!.click();
    image.resolve(null);
    await page.settle();
    expect(page.host.loadPreset).toHaveBeenCalledOnce();
    expect(page.host.select).not.toHaveBeenCalled();
    expect(page.root.querySelector('[role="alert"]')!.textContent).toBeTruthy();
    expect(presets()[1]!.getAttribute("aria-disabled")).toBeNull();
  });

  it("shows a generated picture before it is used", async () => {
    await show("generate");
    const generate = () => button("Generate", page.get(".avatar-picker__actions"));
    expect(generate()).toMatchObject({ disabled: true });
    page.host.picker.setPrompt("A pink flower");
    await page.settle();
    generate().click();
    await vi.waitFor(() => expect(page.host.generate).toHaveBeenCalledWith("A pink flower"));
    await page.settle();
    expect(page.get(".avatar-picker__candidate").textContent).toContain("Blossom");
    expect(page.get(".avatar-picker__preview img").getAttribute("src")).toBe(DRAWN);
    expect(page.host.select).not.toHaveBeenCalled();
    button("Use avatar").click();
    expect(page.host.select).toHaveBeenCalledExactlyOnceWith(DRAWN);
  });

  it("takes a file, also the same one again", async () => {
    await show("upload");
    const field = page.get("input[type=file]") as HTMLInputElement;
    const file = new File(["avatar"], "avatar.png", { type: "image/png" });
    const pick = () => {
      Object.defineProperty(field, "files", { configurable: true, value: [file] });
      field.dispatchEvent(new Event("change"));
    };
    pick();
    pick();
    expect(page.host.upload.mock.calls).toEqual([[file], [file]]);
    expect(field.value).toBe("");
  });

  it("leaves the preview, the buttons and the errors to the dialog around it", async () => {
    page.host.embedded.set(true);
    await show("generate");
    expect(page.root.querySelector("cds-textarea")).not.toBeNull();
    expect(page.root.querySelector(".avatar-picker__preview, .avatar-picker__actions")).toBeNull();
    page.host.generate.mockRejectedValueOnce(new Error("No model"));
    page.host.picker.setPrompt("A pink flower");
    await page.host.picker.generate();
    await page.settle();
    expect(page.host.picker.error()).toContain("No model");
    expect(page.root.querySelector('[role="alert"]')).toBeNull();
  });

  it("can be disabled", async () => {
    page.host.disabled.set(true);
    await page.settle();
    presets()[0]!.click();
    expect(presets()[0]!.getAttribute("aria-disabled")).toBe("true");
    expect(page.host.loadPreset).not.toHaveBeenCalled();
  });
});
