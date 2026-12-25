/** Port of ui/src/pages/model-setup/model-setup-refresh.test.ts. */
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import {
  createEnvironmentInjector,
  EnvironmentInjector,
  runInInjectionContext,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SystemAgentSetupDetectResult } from "@ui/api/types.ts";
import { i18n } from "@ui/i18n/index.ts";
import { useMockCleanup } from "@ui/test-helpers/mock-cleanup.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { waitForFast } from "@ui/test-helpers/wait-for.ts";
import {
  createFirstRunContext,
  detection,
  mountDetection,
  selectManualProvider,
  setInput,
  callsFor,
} from "@ui/pages/model-setup/model-setup-first-run.test-support.ts";
import { createModelSetupSaving } from "./state/model-setup-saving";
import { disposeSetup, prepareSetupDom, useNativeControls } from "./testing/native-controls";

prepareSetupDom();
beforeEach(useNativeControls);
afterEach(disposeSetup);

const inventory: SystemAgentSetupDetectResult = {
  ...detection,
  manualProviders: [{ id: "fixture-key", label: "Fixture provider" }],
};
const manualInput = ".model-setup__manual input";
const scanButton = (page: ParentNode) =>
  [...page.querySelectorAll<HTMLButtonElement>(".model-setup__intro button")].find(
    (button) => (button.getAttribute("aria-label") ?? button.textContent?.trim()) === "Check again",
  )!;

describe("Model setup refresh continuity", () => {
  beforeEach(async () => {
    vi.stubGlobal("localStorage", createStorageMock());
    await i18n.setLocale("en");
  });
  useMockCleanup({ clearBody: true, unstubGlobals: true });

  it("keeps editable drafts and focus through a failed rescan and its retry", async () => {
    const { context, client, request } = createFirstRunContext();
    const { page } = await mountDetection(context, client, inventory, false);
    await selectManualProvider(page, "fixture-key");
    const input = page.querySelector<HTMLInputElement>(manualInput)!;
    const expectDraft = () => {
      expect(page.querySelector(manualInput)).toBe(input);
      expect(input).toMatchObject({ value: "synthetic-draft", disabled: false });
      expect(document.activeElement).toBe(input);
    };
    setInput(page, manualInput, "synthetic-draft");
    input.focus();
    const pending = createDeferred<SystemAgentSetupDetectResult>();
    request.mockImplementation(async (method) => {
      if (method === "openclaw.setup.detect") {
        return pending.promise;
      }
      throw new Error("Unexpected request: " + method);
    });
    const scan = scanButton(page);
    scan.click();
    await page.updateComplete;
    expect(page.querySelector(".model-setup__loading")).toBeNull();
    expectDraft();
    expect(scan.disabled).toBe(true);
    scan.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(callsFor(request, "openclaw.setup.detect")).toHaveLength(1);
    pending.reject(new Error("Rescan failed. Try again."));
    await waitForFast(() => expect(scan.disabled).toBe(false));
    expectDraft();
    expect(page.querySelector('[role="alert"]')?.textContent).toContain("Rescan failed");
    const recovered = createDeferred<SystemAgentSetupDetectResult>();
    request.mockImplementation(() => recovered.promise);
    scan.click();
    await waitForFast(() => expect(scan.disabled).toBe(true));
    expect(page.querySelector('[role="alert"]')).toBeNull();
    recovered.resolve(inventory);
    await waitForFast(() => expect(scan.disabled).toBe(false));
    expect(page.querySelector('[role="alert"]')).toBeNull();
    expectDraft();
  });

  it.each([false, true])(
    "settles a retired save before first settle (owned: %s)",
    async (owned) => {
      const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
      const saving = runInInjectionContext(injector, () => createModelSetupSaving(() => null));
      const completion = owned && saving.present(Promise.resolve(), () => false);
      const pending = completion || saving.present(Promise.resolve(), () => false);
      saving.retire();
      injector.destroy();
      await pending;
    },
  );

  it.each(["scope", "revision"])(
    "clears drafts and ignores late rescans after owner %s changes",
    async (change) => {
      const { context, client, request, snapshot, publishGatewaySnapshot } =
        createFirstRunContext();
      const { page } = await mountDetection(context, client, inventory, change === "revision");
      page.discoveryOpen = true;
      await page.updateComplete;
      await selectManualProvider(page, "fixture-key");
      setInput(page, manualInput, "old-owner-draft");
      const pending = createDeferred<SystemAgentSetupDetectResult>();
      request
        .mockImplementationOnce(async () => pending.promise)
        .mockResolvedValue({ ...inventory, workspace: "/new-owner" });
      scanButton(page).click();
      await page.updateComplete;
      if (change === "revision") {
        Object.assign(context.gateway, {
          connectionRevision: context.gateway.connectionRevision + 1,
        });
        publishGatewaySnapshot({ ...snapshot });
      } else {
        publishGatewaySnapshot({
          ...snapshot,
          hello: {
            ...snapshot.hello,
            auth: { ...snapshot.hello.auth, recoveryScope: "replacement-owner" },
          },
        });
      }
      await waitForFast(() =>
        expect(page.querySelector<HTMLInputElement>(manualInput)?.value).toBe(""),
      );
      pending.resolve({ ...inventory, configuredModel: "fixture/stale-model" });
      await page.updateComplete;
      await Promise.resolve();
      expect(page.textContent).not.toContain("stale-model");
      expect(page.querySelector<HTMLInputElement>(manualInput)?.value).toBe("");
      expect(page.querySelector("[data-selected]")).toBeNull();
    },
  );
});
