import { createNativeNotificationsCapability } from "@ui/app/native-notifications.ts";
import { resetServerUiPrefsSync } from "@ui/app/server-prefs.ts";
import { configSnapshot } from "@ui/lib/config/config-snapshot.test-support.ts";
import { createGatewayHarness } from "@ui/lib/config/config-test-harness.ts";
import { createRuntimeConfigCapability } from "@ui/lib/config/runtime-config-capability.ts";
import type { ConfigPageId } from "@ui/pages/config/config-sections.ts";
import {
  createTestGatewayClient,
  type GatewayRequestHandler,
  missingReadScopeErrorFixture,
} from "@ui/test-helpers/gateway-client.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { flush, waitForSettled } from "../../agents/state/testing/page-root";
import { createRetryFocus } from "./config-readiness";
import {
  mountConfigPage,
  publishConfigSource,
  type PartialContext,
} from "./testing/config-page-fixture";

const schemaResponse = {
  schema: {
    type: "object",
    properties: { gateway: { type: "object", properties: { port: { type: "number" } } } },
  },
  uiHints: {},
  version: "synthetic",
};

/** A page on the real config owner, whose reads the test answers. */
function mount(pageId: ConfigPageId, request: GatewayRequestHandler, extra: PartialContext = {}) {
  const { gateway, publish } = createGatewayHarness(createTestGatewayClient(request));
  const runtimeConfig = createRuntimeConfigCapability(gateway);
  onTestFinished(() => runtimeConfig.dispose());
  const page = mountConfigPage({ gateway, runtimeConfig, ...extra }, { pageId });
  return { ...page, runtimeConfig, publish };
}

beforeEach(() => {
  window.history.replaceState({}, "", "/");
  vi.stubGlobal("localStorage", createStorageMock());
  resetServerUiPrefsSync();
});
afterEach(() => {
  resetServerUiPrefsSync();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

describe("cold reads of config pages", () => {
  it("shows a failed config read until a retry succeeds", async () => {
    const first = Promise.withResolvers<unknown>();
    const retry = Promise.withResolvers<unknown>();
    let reads = 0;
    const request = vi.fn<GatewayRequestHandler>(async (method) =>
      method === "config.get" ? (++reads === 1 ? first : retry).promise : schemaResponse,
    );
    const { editor } = mount("infrastructure", request);
    await waitForSettled(() => expect(editor.readiness().kind).toBe("loading"));
    first.reject(new Error("Synthetic config unavailable"));
    await waitForSettled(() => expect(editor.readiness().kind).toBe("error"));
    const failure = editor.readiness();
    if (failure.kind !== "error") {
      throw new Error("Expected a failed read");
    }
    expect(failure.message).toContain("Synthetic config unavailable");
    failure.retry?.();
    await waitForSettled(() => expect(reads).toBe(2));
    retry.resolve(configSnapshot({ gateway: { port: 18789 } }, "recovered"));
    await waitForSettled(() => expect(editor.readiness().kind).toBe("ready"));
  });

  it("does not offer a retry for a denied config read", async () => {
    const request = vi.fn<GatewayRequestHandler>(async (method) => {
      if (method === "config.get") {
        throw missingReadScopeErrorFixture();
      }
      return schemaResponse;
    });
    const { editor, runtimeConfig } = mount("infrastructure", request);
    await waitForSettled(() =>
      expect(editor.readiness()).toMatchObject({
        kind: "error",
        message: expect.stringContaining("grant read access"),
        retry: null,
      }),
    );
    await runtimeConfig.ensureLoaded();
    expect(request.mock.calls.filter(([method]) => method === "config.get")).toHaveLength(1);
  });

  it("keeps a schema failure until Retry, and the loaded form through later refreshes", async () => {
    const reads = Array.from({ length: 3 }, () => Promise.withResolvers<unknown>());
    let count = 0;
    const { context, editor, runtimeConfig } = mount("infrastructure", async (method) =>
      method === "config.schema"
        ? reads[count++]?.promise
        : configSnapshot({ gateway: { port: 18789 } }, "synthetic"),
    );
    await waitForSettled(() => expect(editor.schemaState().kind).toBe("loading"));
    reads[0]?.reject(new Error("Synthetic schema service unavailable"));
    const failed = { message: expect.stringContaining("Synthetic schema service unavailable") };
    await waitForSettled(() => expect(editor.schemaState()).toMatchObject(failed));
    publishConfigSource(context.theme);
    window.dispatchEvent(new Event("focus"));
    await Promise.resolve();
    expect(count).toBe(1);

    editor.retrySchema();
    await waitForSettled(() => expect(count).toBe(2));
    expect(editor.schemaState()).toMatchObject(failed);
    reads[1]?.resolve(schemaResponse);
    await waitForSettled(() =>
      expect(editor.schemaState()).toEqual({ kind: "ready", message: null, refreshing: false }),
    );
    expect(editor.form().schema?.properties).toHaveProperty("gateway");

    const refresh = runtimeConfig.refreshSchema();
    await waitForSettled(() => expect(editor.form().disabled).toBe(true));
    reads[2]?.reject(new Error("Synthetic schema refresh unavailable"));
    await refresh;
    await waitForSettled(() =>
      expect(editor.schemaState()).toMatchObject({
        kind: "ready",
        message: expect.stringContaining("Synthetic schema refresh unavailable"),
      }),
    );
    expect(editor.form().disabled).toBe(false);
    expect(editor.form().schema?.properties).toHaveProperty("gateway");
  });

  it("keeps native notifications usable without config reads across reconnects", async () => {
    const request = vi.fn<GatewayRequestHandler>(async () => ({}));
    const client = createTestGatewayClient(request);
    const hello = gatewayHelloForMethods(
      ["config.get", "config.schema"],
      ["operator.sessions.read"],
    );
    Object.defineProperty(client, "auth", { value: hello.auth });
    const { gateway, publish } = createGatewayHarness(client);
    publish(false, client, null);
    const runtimeConfig = createRuntimeConfigCapability(gateway);
    vi.stubGlobal("webkit", {
      messageHandlers: { openclawNotifications: { postMessage: vi.fn() } },
    });
    const nativeNotifications = createNativeNotificationsCapability();
    onTestFinished(() => {
      nativeNotifications?.dispose();
      runtimeConfig.dispose();
    });
    const { editor } = mountConfigPage(
      { gateway, runtimeConfig, nativeNotifications },
      { pageId: "notifications" },
    );
    for (const connected of [false, true, false, true]) {
      publish(connected, client, connected ? hello : null);
      await waitForSettled(() => expect(editor.readiness().kind).toBe("ready"));
      expect(runtimeConfig.state.configSnapshot).toBeNull();
    }
    expect(request).not.toHaveBeenCalled();
  });
});

describe("retry focus", () => {
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

  function region() {
    const element = document.createElement("section");
    element.tabIndex = -1;
    const button = document.createElement("button");
    element.append(button);
    document.body.append(element);
    return { element, button };
  }

  it("moves focus to the next Retry button", async () => {
    const { element, button } = region();
    const focus = createRetryFocus();
    focus.hold(element);
    expect(document.activeElement).toBe(element);
    focus.restore(button);
    await nextFrame();
    expect(document.activeElement).toBe(button);
  });

  it("leaves focus alone after the user moved on, or without a retry", async () => {
    const { element, button } = region();
    const other = document.createElement("input");
    document.body.append(other);
    const focus = createRetryFocus();
    focus.restore(button);
    await nextFrame();
    expect(document.activeElement).toBe(document.body);
    focus.hold(element);
    other.focus();
    focus.restore(button);
    await nextFrame();
    flush();
    expect(document.activeElement).toBe(other);
  });
});
