/** Port of ui/src/pages/model-setup/model-setup-discovery.test.ts. */
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WizardNextParams } from "@ui/../../packages/gateway-protocol/src/schema/wizard.ts";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import type { SystemAgentSetupDetectResult, WizardNextResult } from "@ui/api/types.ts";
import { waitForFast } from "@ui/test-helpers/wait-for.ts";
import { persistFirstRunActivationReceipt } from "@ui/pages/model-setup/first-run-activation-receipt.ts";
import {
  authButton,
  authOption,
  detection,
  selectManualProvider,
  setInput,
  waitForElement,
  missingWizardError,
  running,
  configuredDetection,
  waitForText,
  runningStep,
  answerWizard,
  enterManualKey,
  mockRequests,
  useFirstRunFixtures,
  pendingReceipt,
  modalButton,
  callsFor,
  candidate,
  clickCandidate,
  createFirstRunContext,
  mountDetection,
} from "@ui/pages/model-setup/model-setup-first-run.test-support.ts";
import { createPage, mountModelSetupPage } from "./testing/solid-page";
import { disposeSetup, prepareSetupDom, useNativeControls } from "./testing/native-controls";

prepareSetupDom();
beforeEach(useNativeControls);
afterEach(disposeSetup);

const knownChoices: SystemAgentSetupDetectResult = {
  ...detection,
  manualProviders: [{ id: "provider-key", label: "API provider" }],
  authOptions: [authOption("provider-login", "Provider login")],
};

type Gate = ReturnType<typeof createDeferred<void>>;

/**
 * What `WizardSession` of the server answers while it installs and commits, where it refuses to be
 * cancelled. The class itself needs node:crypto, which the bundle of the tests does not have.
 */
function createProtectedSession(gates: {
  installed: Gate;
  allowInstall: Gate;
  committed: Gate;
  allowCommit: Gate;
}) {
  const steps: NonNullable<WizardNextResult["step"]>[] = [
    { id: "install", type: "confirm", message: "Install provider?", initialValue: false },
    { id: "key", type: "text", message: "Provider API key", sensitive: true },
  ];
  const cancelled = createDeferred<"cancelled">();
  const finished = createDeferred();
  let status: "running" | "cancelled" | "done" = "running";
  let locked = false;
  let current = 0;
  let work: Promise<unknown> = Promise.resolve();
  const commit = async (reached: Gate, allowed: Gate) => {
    locked = true;
    reached.resolve();
    await allowed.promise;
  };
  return {
    finished: finished.promise,
    getStatus: () => status,
    answer() {
      current += 1;
      work =
        current === 1
          ? commit(gates.installed, gates.allowInstall).then(() => {
              locked = false;
            })
          : commit(gates.committed, gates.allowCommit).then(() => {
              status = "done";
              finished.resolve();
            });
    },
    async next(): Promise<WizardNextResult> {
      await Promise.race([work, cancelled.promise]);
      if (status === "running") {
        return runningStep(steps[current]!);
      }
      return status === "done"
        ? { done: true, status, modelActivation: { modelRef: "openai/selected" } }
        : { done: true, status, error: "cancelled" };
    },
    cancel() {
      if (status === "running" && !locked) {
        status = "cancelled";
        cancelled.resolve("cancelled");
        finished.resolve();
      }
    },
  };
}

function mountDuringSlowDiscovery(
  handlers: Record<string, (params: unknown) => unknown> = {},
  beforeMount?: (context: ReturnType<typeof createFirstRunContext>["context"]) => void,
) {
  const fixture = createFirstRunContext();
  const discovery = createDeferred<SystemAgentSetupDetectResult>();
  fixture.setupOptions.mockResolvedValue(knownChoices);
  mockRequests(fixture.request, {
    "openclaw.setup.detect": () => discovery.promise,
    ...handlers,
  });
  beforeMount?.(fixture.context);
  const page = createPage(fixture.context);
  page.routeData = { firstRun: true };
  page.discoveryOpen = true;
  document.body.append(page);
  mountModelSetupPage(page);
  return { ...fixture, page, discovery };
}

const lateDiscovery = {
  ...knownChoices,
  candidates: [candidate("codex-cli", "openai/codex", true)],
};

describe("Model Setup known choices during discovery", () => {
  useFirstRunFixtures("test-device-key");

  it.each(["no receipt", "provider-login"] as const)(
    "keeps the person's provider, draft, and focus when discovery finishes (%s)",
    async (receipt) => {
      const { page, request, discovery } = mountDuringSlowDiscovery({}, (context) => {
        if (receipt === "provider-login") {
          persistFirstRunActivationReceipt(context, { kind: "provider-login" });
        }
      });
      await waitForFast(() => expect(authButton(page, "provider-login")?.disabled).toBe(false));
      await selectManualProvider(page, "provider-key");
      const input = page.querySelector<HTMLInputElement>(".model-setup__manual input")!;
      setInput(page, ".model-setup__manual input", "synthetic-draft");
      input.focus();
      expect(page.querySelector('[data-candidate-kind="codex-cli"]')).toBeNull();
      expect(
        page.querySelector<HTMLButtonElement>(".model-setup__manual .btn.primary")!.disabled,
      ).toBe(false);

      discovery.resolve(lateDiscovery);
      await waitForElement(page, '[data-candidate-kind="codex-cli"]');
      expect(page.querySelector(".model-setup__manual input")).toBe(input);
      expect(input.value).toBe("synthetic-draft");
      expect(document.activeElement).toBe(input);
      expect(page.querySelector(".model-setup-provider-select__trigger")?.textContent).toContain(
        "API provider",
      );
      expect(callsFor(request, "openclaw.setup.detect")).toHaveLength(1);
    },
  );

  it("keeps a browser sign-in started before discovery finishes", async () => {
    vi.spyOn(window, "open").mockReturnValue(null);
    const { page, request, discovery } = mountDuringSlowDiscovery({
      "openclaw.setup.auth.start": () => running,
      "wizard.next": () =>
        runningStep({
          id: "browser",
          type: "text",
          message: "Finish sign-in in your browser",
          executor: "client",
        }),
    });
    await waitForFast(() => expect(authButton(page, "provider-login")?.disabled).toBe(false));
    authButton(page, "provider-login")!.click();
    await waitForText(page, "Finish sign-in in your browser");
    const wizardInput = page.querySelector<HTMLInputElement>("#model-setup-wizard-text-input")!;
    expect(wizardInput).not.toBeNull();

    discovery.resolve(lateDiscovery);
    await discovery.promise;
    await page.updateComplete;
    expect(page.textContent).toContain("Finish sign-in in your browser");
    expect(page.querySelector("#model-setup-wizard-text-input")).toBe(wizardInput);
    expect(callsFor(request, "openclaw.setup.auth.start")).toHaveLength(1);
    expect(callsFor(request, "wizard.cancel")).toHaveLength(0);
  });

  it("waits for discovery while an earlier activation may still commit", async () => {
    const { page, discovery, setupOptions } = mountDuringSlowDiscovery({}, (context) =>
      persistFirstRunActivationReceipt(context, { kind: "provider-auth" }),
    );
    await waitForFast(() => expect(setupOptions).toHaveBeenCalledOnce());
    await page.updateComplete;
    expect(page.querySelector(".model-setup__loading")).not.toBeNull();
    expect(authButton(page, "provider-login")).toBeNull();
    discovery.resolve(knownChoices);
    await waitForElement(page, ".model-setup__recovery");
  });
});

describe("Model Setup explicit discovery", () => {
  useFirstRunFixtures("test-device-key");
  it.each(["cancel at credentials", "finish final commit"] as const)(
    "retains the admitted wizard after protected cancellation: %s",
    async (outcome) => {
      const { context, client, request } = createFirstRunContext();
      const installed = createDeferred();
      const allowInstall = createDeferred();
      const committed = createDeferred();
      const allowCommit = createDeferred();
      const terminal = createDeferred();
      const answers: unknown[] = [];
      let session: ReturnType<typeof createProtectedSession> | undefined;
      let sessionId: string | undefined;
      let starts = 0;
      mockRequests(request, {
        "openclaw.setup.activate.start": async (params) => {
          starts += 1;
          sessionId = (params as { sessionId: string }).sessionId;
          session = createProtectedSession({ installed, allowInstall, committed, allowCommit });
          void session.finished.then(() => terminal.resolve());
          return running;
        },
        "wizard.next": async (params) => {
          const next = params as WizardNextParams;
          expect(next.sessionId).toBe(sessionId);
          if (next.answer) {
            answers.push(next.answer.value);
            session!.answer();
          }
          return await session!.next();
        },
        "wizard.cancel": (params) => {
          expect(params).toEqual({ sessionId });
          session!.cancel();
          return { status: session!.getStatus() };
        },
        "openclaw.setup.detect": () => configuredDetection("openai/selected"),
        "openclaw.setup.verify": () => ({ ok: true, modelRef: "openai/selected", latencyMs: 12 }),
      });
      const { page } = await mountDetection(context, client, {
        candidates: [candidate("openai-api-key", "openai/selected", true)],
      });
      const cancel = () =>
        page.querySelector("openclaw-modal-dialog")!.dispatchEvent(new CustomEvent("modal-cancel"));
      try {
        await clickCandidate(page, "openai-api-key");
        await waitForText(page, "Install provider?");
        modalButton(page, "Yes")!.click();
        await installed.promise;
        cancel();
        await waitForText(page, "Setup is finishing the current step");
        expect(page.querySelector("openclaw-modal-dialog")).not.toBeNull();
        expect(pendingReceipt()).not.toBeNull();
        expect(session!.getStatus()).toBe("running");
        expect(answers).toEqual([true]);
        expect(starts).toBe(1);
        allowInstall.resolve();
        await waitForText(page, "Provider API key");
        if (outcome === "cancel at credentials") {
          cancel();
          await terminal.promise;
          await waitForFast(() => expect(pendingReceipt()).toBeNull());
          expect(session!.getStatus()).toBe("cancelled");
          expect(answers).toEqual([true]);
        } else {
          await answerWizard(page, "synthetic-key", 'openclaw-modal-dialog input[type="password"]');
          await committed.promise;
          cancel();
          await waitForText(page, "Setup is finishing the current step");
          expect(session!.getStatus()).toBe("running");
          allowCommit.resolve();
          await terminal.promise;
          await waitForText(page, "Model verified");
          expect(answers).toEqual([true, "synthetic-key"]);
        }
        expect(starts).toBe(1);
      } finally {
        allowInstall.resolve();
        allowCommit.resolve();
        session?.cancel();
      }
    },
  );

  it.each(["denied", "missing wizard"] as const)(
    "shows an explicit cancellation %s failure without discarding the clicked receipt",
    async (failure) => {
      const { context, client, request } = createFirstRunContext();
      let cancels = 0;
      const error =
        failure === "missing wizard"
          ? missingWizardError()
          : new GatewayRequestError({ code: "FORBIDDEN", message: "Cancel permission denied" });
      mockRequests(request, {
        "openclaw.setup.activate.start": () => running,
        "wizard.next": () =>
          runningStep({
            id: "credential",
            type: "text",
            message: "Provider credential",
            sensitive: true,
            executor: "client",
          }),
        "wizard.cancel": () => {
          if (++cancels === 1) {
            throw error;
          }
          return { status: "cancelled" };
        },
      });
      const { page } = await mountDetection(context, client, {
        candidates: [candidate("openai-api-key", "openai/selected", true)],
      });
      await clickCandidate(page, "openai-api-key");
      await waitForText(page, "Provider credential");
      const receipt = pendingReceipt();
      expect(receipt).not.toBeNull();
      const cancel = () =>
        page.querySelector("openclaw-modal-dialog")!.dispatchEvent(new CustomEvent("modal-cancel"));
      cancel();
      if (failure === "missing wizard") {
        await waitForText(page, "This setup may have finished");
        expect(cancels).toBe(1);
        expect(pendingReceipt()).toBe(receipt);
        expect(modalButton(page, "Close")).toBeDefined();
        modalButton(page, "Close")!.click();
        await waitForFast(() => expect(page.querySelector("openclaw-modal-dialog")).toBeNull());
        expect(page.querySelector(".model-setup__recovery")).not.toBeNull();
        expect(pendingReceipt()).toBe(receipt);
      } else {
        await waitForFast(() =>
          expect(page.querySelector(".wizard app-inline-alert")?.textContent).toContain(
            "Couldn’t confirm cancellation",
          ),
        );
        expect(page.textContent).toContain(error.message);
        expect(page.textContent).toContain("Provider credential");
        expect(pendingReceipt()).toBe(receipt);
        expect(cancels).toBe(1);
        cancel();
        await waitForFast(() => expect(page.querySelector("openclaw-modal-dialog")).toBeNull());
        expect(pendingReceipt()).toBeNull();
        expect(cancels).toBe(2);
      }
      expect(callsFor(request, "openclaw.setup.activate.start")).toHaveLength(1);
      expect(context.navigate).not.toHaveBeenCalled();
    },
  );

  it("never offers native conversations or selects a manual provider implicitly", async () => {
    const { context, client, request } = createFirstRunContext();
    request.mockResolvedValue({ done: true, status: "cancelled" });
    const { page } = await mountDetection(context, client, {
      configuredModel: "openai/existing",
      setupComplete: true,
      nativeSessionCatalogPreferenceRequired: true,
      nativeSessionCatalogs: [{ pluginId: "codex", label: "Codex" }],
      manualProviders: [{ id: "provider-key", label: "API provider" }],
    });
    page.discoveryOpen = true;
    await page.updateComplete;
    expect(request).not.toHaveBeenCalled();
    expect(page.querySelector("[data-selected]")).toBeNull();
    await enterManualKey(page, "provider-key", "test-only-key");
    await waitForFast(() => expect(request).toHaveBeenCalledOnce());
    expect(request.mock.calls[0]![1]).not.toHaveProperty("nativeSessionCatalogsEnabled");
  });
});
