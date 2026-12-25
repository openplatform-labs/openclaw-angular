import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { retainGatewayResponsePayload } from "@ui/../../packages/gateway-client/src/protocol-request.ts";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { createAvatarPicker, type AvatarPickerInput } from "./avatar-picker";
import { installToasts } from "./testing/page-root";

const PICTURE = "data:image/webp;base64,YXZhdGFy";
const generated = { name: "Garden keeper", description: "A tiny gardener.", svg: "<svg/>" };

beforeEach(() => {
  const canvas = HTMLCanvasElement.prototype;
  const getContext = vi.spyOn(canvas, "getContext");
  // SAFETY: the picture is only cleared and drawn.
  getContext.mockReturnValue({ clearRect() {}, drawImage() {} } as unknown as null);
  const toDataURL = vi.spyOn(canvas, "toDataURL").mockReturnValue(PICTURE);
  const decode = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "decode");
  Object.defineProperty(HTMLImageElement.prototype, "decode", {
    configurable: true,
    value: async () => undefined,
  });
  onTestFinished(() => {
    getContext.mockRestore();
    toDataURL.mockRestore();
    if (decode) {
      Object.defineProperty(HTMLImageElement.prototype, "decode", decode);
    } else {
      Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
    }
  });
});

function open(overrides: Partial<AvatarPickerInput> = {}) {
  const input = {
    disabled: () => false,
    loadPreset: vi.fn(async (): Promise<HTMLImageElement | null> => new Image()),
    generate: vi.fn(async (_prompt: string) => generated),
    select: vi.fn(),
    upload: vi.fn(),
    ...overrides,
  };
  const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
  const picker = runInInjectionContext(injector, () => createAvatarPicker(input));
  let open = true;
  const close = () => {
    if (open) {
      open = false;
      injector.destroy();
    }
  };
  onTestFinished(close);
  return { input, picker, close };
}

describe("generated pictures", () => {
  it("asks before it replaces the picture of an agent", async () => {
    const { input, picker } = open();
    picker.changeMode("generate");
    await picker.generate();
    expect(input.generate).not.toHaveBeenCalled();
    picker.setPrompt("  A patient gardener ");
    const generating = picker.generate();
    expect(picker.busy()).toBe(true);
    expect(picker.canGenerate()).toBe(false);
    await generating;
    expect(input.generate).toHaveBeenCalledExactlyOnceWith("A patient gardener");
    expect(picker.candidate()).toMatchObject({ name: "Garden keeper", dataUrl: PICTURE });
    expect(input.select).not.toHaveBeenCalled();
    picker.take();
    expect(input.select).toHaveBeenCalledExactlyOnceWith(PICTURE);
    expect(picker.candidate()).toBeNull();
  });

  it("takes it at once while an agent is created, until the prompt changes", async () => {
    const onReset = vi.fn();
    const { input, picker } = open({ selectGenerated: true, onReset });
    picker.setPrompt("A coral claw");
    await picker.generate();
    expect(input.select).toHaveBeenCalledExactlyOnceWith(PICTURE);
    expect(picker.candidate()).not.toBeNull();
    picker.setPrompt("A blue claw");
    expect(picker.candidate()).toBeNull();
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it.each(["mode change", "end of the page", "reset"])(
    "forgets a run after a %s",
    async (reason) => {
      const pending = Promise.withResolvers<typeof generated>();
      const { input, picker, close } = open({ generate: () => pending.promise });
      picker.setPrompt("Explorer");
      const generating = picker.generate();
      if (reason === "reset") {
        picker.reset();
      } else if (reason === "mode change") {
        picker.changeMode("bot");
      } else {
        close();
      }
      expect(picker.busy()).toBe(false);
      pending.resolve(generated);
      await generating;
      expect(picker.candidate()).toBeNull();
      expect(input.select).not.toHaveBeenCalled();
    },
  );

  it("reports a refusal as a toast and any other failure beside the prompt", async () => {
    const toasts = installToasts();
    const refusal = new GatewayRequestError({ code: "INVALID_REQUEST", message: "No model" });
    retainGatewayResponsePayload(refusal, undefined);
    const generate = vi
      .fn<AvatarPickerInput["generate"]>()
      .mockRejectedValueOnce(refusal)
      .mockRejectedValueOnce(new Error("Connection lost"))
      .mockResolvedValue(generated);
    const { picker } = open({ generate });
    picker.setPrompt("Explorer");
    await picker.generate();
    expect(toasts().map(({ message }) => message)).toEqual(["No model"]);
    expect(picker.error()).toBeNull();
    await picker.generate();
    expect(picker.error()).toBe("Connection lost");
    expect(toasts()).toHaveLength(1);
    const retry = picker.generate();
    expect(picker.error()).toBeNull();
    await retry;
    expect(picker.candidate()).not.toBeNull();
  });
});

describe("characters and files", () => {
  it("takes a character, and explains one that cannot be drawn", async () => {
    let artwork: HTMLImageElement | null = new Image();
    const { input, picker } = open({ loadPreset: async () => artwork });
    await picker.selectPreset("crimson");
    expect(input.select).toHaveBeenCalledExactlyOnceWith(PICTURE);
    expect(picker.selected()).toBe("crimson");
    artwork = null;
    await picker.selectPreset("gold");
    expect(picker.error()).toBeTruthy();
    expect(picker.selected()).toBe("crimson");
    picker.upload(new File(["x"], "me.png", { type: "image/png" }));
    expect(input.upload).toHaveBeenCalledTimes(1);
    expect(picker.selected()).toBeNull();
    expect(picker.error()).toBeNull();
  });

  it("does nothing for an agent that cannot be edited", async () => {
    const { input, picker } = open({ disabled: () => true });
    picker.setPrompt("Explorer");
    await picker.selectPreset("crimson");
    await picker.generate();
    picker.upload(new File(["x"], "me.png", { type: "image/png" }));
    expect(input.loadPreset).not.toHaveBeenCalled();
    expect(input.generate).not.toHaveBeenCalled();
    expect(input.upload).not.toHaveBeenCalled();
  });
});
