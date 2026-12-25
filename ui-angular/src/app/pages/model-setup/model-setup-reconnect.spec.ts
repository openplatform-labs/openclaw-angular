/** Port of ui/src/pages/model-setup/model-setup-reconnect.test.ts. */
import { createDeferred } from "@ui/../../test/helpers/promise.ts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SystemAgentSetupDetectResult } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { i18n } from "@ui/i18n/index.ts";
import { createAgentCapability } from "@ui/lib/agents/index.ts";
import { sourceConfigSnapshot } from "@ui/lib/config/config-snapshot.test-support.ts";
import { createRuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import {
  running,
  callsFor,
  authButton,
  candidate,
  waitForElement,
  waitForText,
  createFirstRunContext,
  detection as emptyDetection,
  runningStep,
} from "@ui/pages/model-setup/model-setup-first-run.test-support.ts";
import {
  createPage,
  mountModelSetupPage,
  unmountModelSetupPage,
  type TestModelSetupPage,
} from "./testing/solid-page";
import { disposeSetup, prepareSetupDom, useNativeControls } from "./testing/native-controls";

prepareSetupDom();
beforeEach(useNativeControls);
afterEach(disposeSetup);

const detection: SystemAgentSetupDetectResult = {
  ...emptyDetection,
  authOptions: [{ id: "provider-auth", label: "Provider", kind: "oauth", featured: true }],
};

function createFixture() {
  const {
    context: originalContext,
    request,
    snapshot,
    publishGatewaySnapshot,
  } = createFirstRunContext();
  originalContext.runtimeConfig.dispose();
  const context = {
    ...originalContext,
    basePath: "",
    runtimeConfig: createRuntimeConfigCapability(originalContext.gateway),
  };
  context.gateway.connection.gatewayUrl = "ws://localhost";
  context.gateway.connection.token = "";
  const connectedSnapshot = {
    ...snapshot,
    hello: {
      ...snapshot.hello,
      features: { methods: ["openclaw.setup.detect", "openclaw.setup.verify"] },
    },
  };
  publishGatewaySnapshot(connectedSnapshot);
  return {
    context,
    request,
    setGatewayPhase: (phase: "connected" | "reconnecting") =>
      publishGatewaySnapshot({
        ...connectedSnapshot,
        phase,
        hello: phase === "connected" ? { ...connectedSnapshot.hello } : null,
      }),
    detectCalls: () => callsFor(request, "openclaw.setup.detect"),
  };
}

async function mountPage(context: ApplicationContext, visit = true): Promise<TestModelSetupPage> {
  const provider = document.createElement("div");
  const page = createPage(context);
  if (visit) {
    page.routeData = { firstRun: false };
  }
  provider.append(page);
  document.body.append(provider);
  mountModelSetupPage(page);
  await page.updateComplete;
  return page;
}

describe("ModelSetupPage detection ownership", () => {
  let fixture: ReturnType<typeof createFixture>;
  beforeEach(async () => {
    fixture = createFixture();
    await i18n.setLocale("en");
  });

  afterEach(() => {
    fixture.context.runtimeConfig.dispose();
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  it.each(["route", "gateway"] as const)(
    "waits for %s readiness before detection",
    async (ready) => {
      const { context, request, setGatewayPhase, detectCalls } = fixture;
      request.mockImplementation(async (method) =>
        method === "openclaw.setup.detect" ? detection : {},
      );
      if (ready === "gateway") {
        setGatewayPhase("reconnecting");
      }
      const page = await mountPage(context, ready !== "route");
      expect(request).not.toHaveBeenCalled();
      if (ready === "gateway") {
        expect(authButton(page, "provider-auth")).toBeNull();
        setGatewayPhase("connected");
      } else {
        page.routeData = { firstRun: false };
      }
      await vi.waitFor(() => {
        expect(detectCalls()).toHaveLength(1);
        expect(authButton(page, "provider-auth")).not.toBeNull();
        if (ready === "route") {
          expect(request).toHaveBeenCalledOnce();
        }
      });
    },
  );

  it("rejects stale detection after reattach", async () => {
    const { context, request } = fixture;
    const stale = createDeferred<SystemAgentSetupDetectResult>();
    let signal: AbortSignal | undefined;
    request.mockImplementationOnce(async (_method, _params, options) => {
      signal = options?.signal;
      return stale.promise;
    });
    request.mockImplementation(async (method) =>
      method === "openclaw.setup.detect"
        ? {
            ...detection,
            candidates: [candidate("openai-api-key", "provider/current-model", true)],
          }
        : {},
    );
    const page = await mountPage(context);
    await vi.waitFor(() => expect(request).toHaveBeenCalledOnce());
    expect(page.querySelector(".model-setup__loading")).not.toBeNull();
    const provider = page.parentElement!;
    unmountModelSetupPage(page);
    page.remove();
    page.routeData = { firstRun: false };
    provider.append(page);
    mountModelSetupPage(page);
    await waitForText(page, "provider/current-model");
    expect(signal?.aborted).toBe(true);
    stale.resolve({
      ...detection,
      candidates: [candidate("openai-api-key", "provider/stale-model", true)],
    });
    await vi.waitFor(() => expect(request.mock.settledResults[0]?.type).toBe("fulfilled"));
    await page.updateComplete;
    expect(page.textContent).toContain("provider/current-model");
    expect(page.textContent).not.toContain("provider/stale-model");
  });

  it("replaces failed detection with loading while the agent roster is pending", async () => {
    const { context, request, detectCalls } = fixture;
    const agents = createAgentCapability(context.gateway);
    const retry = createDeferred<SystemAgentSetupDetectResult>();
    request.mockRejectedValueOnce(new Error("Detection failed before roster refresh."));
    request.mockImplementation(() => retry.promise);
    let publish = () => {};
    const selection = context.settingsAgentSelection.state;
    const settingsAgentSelection = {
      ...context.settingsAgentSelection,
      subscribe: (listener: (state: typeof selection) => void) => {
        publish = () => listener(selection);
        return () => undefined;
      },
    };
    try {
      const page = await mountPage({ ...context, agents, settingsAgentSelection });
      await waitForText(page, "Detection failed before roster refresh.");

      selection.selectedId = null;
      publish();
      await vi.waitFor(() => {
        expect(page.querySelector(".model-setup__loading")).not.toBeNull();
        expect(page.querySelector('[role="alert"]')).toBeNull();
      });
      expect(detectCalls()).toHaveLength(1);

      selection.selectedId = "main";
      publish();
      await vi.waitFor(() => expect(detectCalls()).toHaveLength(2));
      expect(page.querySelector(".model-setup__loading")).not.toBeNull();
      retry.resolve(detection);
      await waitForElement(page, '[data-auth-choice="provider-auth"]');
      expect(page.querySelector('[role="alert"]')).toBeNull();
    } finally {
      retry.resolve(detection);
      agents.dispose();
    }
  });

  it("resumes the provider wizard after reconnect", async () => {
    const { context, request, setGatewayPhase } = fixture;
    let oldWizardSignal: AbortSignal | undefined;
    let nextCalls = 0;
    request.mockImplementation(async (method, _params, options) => {
      if (method === "openclaw.setup.auth.start") {
        return running;
      }
      if (method === "wizard.next") {
        nextCalls += 1;
        if (nextCalls > 1) {
          return runningStep({
            id: "provider-key",
            type: "text",
            message: "Enter the selected provider key",
            sensitive: true,
          });
        }
        oldWizardSignal = options?.signal;
        return await new Promise((_resolve, reject) => {
          options?.signal?.addEventListener("abort", () => reject(new Error("aborted")), {
            once: true,
          });
        });
      }
      if (method === "config.get") {
        return sourceConfigSnapshot();
      }
      return method === "openclaw.setup.detect" ? detection : {};
    });
    const page = await mountPage(context);
    await waitForElement(page, '[data-auth-choice="provider-auth"]');
    authButton(page, "provider-auth")!.click();
    await vi.waitFor(() => expect(oldWizardSignal).toBeInstanceOf(AbortSignal));
    const start = request.mock.calls.find(([method]) => method === "openclaw.setup.auth.start")!;

    setGatewayPhase("reconnecting");
    setGatewayPhase("connected");
    await waitForText(page, "Enter the selected provider key");
    await vi.waitFor(() => {
      expect(page.querySelector<HTMLInputElement>("#model-setup-wizard-text-input")?.disabled).toBe(
        false,
      );
    });
    expect(oldWizardSignal?.aborted).toBe(true);
    expect(callsFor(request, "openclaw.setup.auth.start")).toHaveLength(1);
    expect(callsFor(request, "wizard.cancel")).toHaveLength(0);
    expect(request.mock.calls.findLast(([method]) => method === "wizard.next")?.[1]).toEqual({
      sessionId: (start[1] as { sessionId: string }).sessionId,
    });
  });
});
