import {
  ApplicationRef,
  createComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { expect, it, onTestFinished, vi } from "vitest";
import { ShellFrame } from "../frame/shell-frame";
import { mountFrame, press, pressMod } from "../frame/testing/frame-fixture";
import { ShellPalette } from "./shell-palette";

async function mountShellPalette() {
  onTestFinished(installDialogPolyfill());
  const page = await mountFrame("/usage", {
    handlers: {
      "agents.list": () => ({
        defaultId: "main",
        mainKey: "main",
        scope: "per-sender",
        agents: [{ id: "main" }],
      }),
    },
  });
  await page.connect();
  const injector = createEnvironmentInjector(
    [{ provide: ShellFrame, useValue: page.frame }],
    TestBed.inject(EnvironmentInjector),
  );
  const palette = createComponent(ShellPalette, { environmentInjector: injector });
  page.frame.element.append(palette.location.nativeElement);
  TestBed.inject(ApplicationRef).attachView(palette.hostView);
  onTestFinished(() => palette.destroy());
  await page.fixture.whenStable();
  const input = () => page.frame.element.querySelector<HTMLTextAreaElement>(".cmd-palette__input");
  return { ...page, input };
}

it("opens with what was typed until the palette has loaded", async () => {
  const { frame, fixture, input } = await mountShellPalette();
  expect(input()).toBeNull();
  expect(frame.elements.commandPalette).toBeUndefined();

  expect(pressMod("k").defaultPrevented).toBe(true);
  const { commandPaletteLoading: loading } = frame;
  expect(loading.active()).toBe(true);
  // The stand-in is on the page only when the code of the palette is slow, which it is not here.
  const early = document.createElement("textarea");
  loading.inputRef(early);
  early.value = "appearance";
  loading.captureInput(
    "appearance",
    new InputEvent("input", { inputType: "insertText", data: "e" }),
  );
  await vi.waitFor(() => expect(frame.elements.commandPalette?.isOpen).toBe(true), 10_000);
  await vi.waitFor(() => expect(input()?.value).toBe("appearance"));
  expect(loading.active()).toBe(false);
  expect(frame.pendingShellAction).toBeNull();
  await fixture.whenStable();
  expect(frame.element.querySelector("app-command-palette-loading")).toBeNull();

  const navigate = vi.spyOn(frame.shellNavigation, "navigate").mockImplementation(() => {});
  await vi.waitFor(() =>
    expect(frame.element.querySelector('[role="option"]')?.textContent ?? "").toContain(
      "Appearance",
    ),
  );
  press("Enter", {}, input()!);
  expect(navigate).toHaveBeenCalledWith("appearance", undefined);
  expect(frame.elements.commandPalette?.isOpen).toBe(false);
});

it("does not open when the person closed it while it loaded", async () => {
  const { frame, fixture, input } = await mountShellPalette();
  pressMod("k");
  expect(frame.commandPaletteLoading.active()).toBe(true);
  pressMod("k");
  expect(frame.commandPaletteLoading.active()).toBe(false);
  await fixture.whenStable();
  await new Promise((resolve) => setTimeout(resolve, 50));
  await fixture.whenStable();
  expect(input()).toBeNull();
  expect(frame.elements.commandPalette?.isOpen ?? false).toBe(false);
});
