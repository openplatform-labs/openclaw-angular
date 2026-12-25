/** The page with Carbon's own controls, which the ported tests replace. */
import { afterEach, describe, expect, it } from "vitest";
import { waitForFast } from "@ui/test-helpers/wait-for.ts";
import {
  authOption,
  callsFor,
  candidate,
  createFirstRunContext,
  detection,
  mockRequests,
  mountDetection,
  pendingReceipt,
  running,
  runningStep,
  useFirstRunFixtures,
} from "@ui/pages/model-setup/model-setup-first-run.test-support.ts";
import { disposeSetup, prepareSetupDom } from "./testing/native-controls";

prepareSetupDom();
afterEach(disposeSetup);

const button = (page: ParentNode, selector: string) =>
  page.querySelector<HTMLElement & { disabled: boolean }>(`${selector} cds-button`);
const named = (page: ParentNode, name: string) =>
  [...page.querySelectorAll<HTMLElement>("openclaw-modal-dialog cds-button")].find(
    (entry) => entry.textContent.trim() === name,
  );
const dialogName = (page: ParentNode) =>
  page.querySelector("openclaw-modal-dialog dialog")?.getAttribute("aria-label");

describe("Model Setup with Carbon controls", () => {
  useFirstRunFixtures("test-device-key");

  it("returns from a cancelled sign-in to the button that started it", async () => {
    const { context, client, request } = createFirstRunContext();
    const result = {
      ...detection,
      authOptions: [authOption("provider-login"), authOption("other-login", "Other")],
    };
    mockRequests(request, {
      "openclaw.setup.auth.start": () => running,
      "wizard.next": () => runningStep({ id: "code", type: "text", message: "Enter the code" }),
      "wizard.cancel": () => ({ status: "cancelled" }),
      "openclaw.setup.detect": () => result,
    });
    const { page } = await mountDetection(context, client, result);
    page.discoveryOpen = true;
    await waitForFast(() =>
      expect(button(page, '[data-auth-choice="other-login"]')).not.toBeNull(),
    );
    const name = dialogName(page);
    const pressed = button(page, '[data-auth-choice="other-login"]')!;
    await waitForFast(() => {
      pressed.focus();
      expect(document.activeElement).toBe(pressed);
    });
    pressed.click();
    await waitForFast(() => expect(named(page, "Cancel")).toBeDefined());
    expect(dialogName(page)).not.toBe(name);
    named(page, "Cancel")!.click();
    await waitForFast(() => expect(dialogName(page)).toBe(name));
    await waitForFast(() =>
      expect(document.activeElement).toBe(button(page, '[data-auth-choice="other-login"]')),
    );
    expect(callsFor(request, "openclaw.setup.auth.start")).toHaveLength(1);
    expect(pendingReceipt()).toBeNull();
  });

  it("disables every way to set up while a model is tested", async () => {
    const { context, client, request } = createFirstRunContext();
    const started = Promise.withResolvers<unknown>();
    const result = {
      ...detection,
      candidates: [candidate("openai-api-key", "openai/selected", true)],
      authOptions: [authOption("provider-login")],
      manualProviders: [{ id: "provider-key", label: "API provider" }],
    };
    mockRequests(request, {
      "openclaw.setup.activate.start": () => started.promise,
      "openclaw.setup.detect": () => result,
    });
    const { page } = await mountDetection(context, client, result);
    const use = '[data-candidate-kind="openai-api-key"]';
    await waitForFast(() => expect(button(page, use)?.disabled).toBe(false));
    button(page, use)!.click();
    await waitForFast(() =>
      expect(callsFor(request, "openclaw.setup.activate.start")).toHaveLength(1),
    );
    button(page, use)?.click();
    await page.updateComplete;
    expect(callsFor(request, "openclaw.setup.activate.start")).toHaveLength(1);
    started.resolve({ done: true, status: "cancelled" });
  });
});
