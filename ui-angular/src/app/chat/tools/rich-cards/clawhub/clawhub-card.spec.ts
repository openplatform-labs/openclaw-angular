import { retainGatewayResponsePayload } from "@openclaw/gateway-client/protocol-request";
import { GatewayRequestError } from "@ui/api/gateway-connect-errors.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { pluginInstallOperations } from "@ui/pages/plugins/install-progress.ts";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { ToastHost } from "../../../../shared/dialogs/toast-host";
import { flush, settle, waitFor } from "../../cards/testing/settle";
import {
  detail,
  expectPublisher,
  mountCard as mount,
  part,
  partText,
  primaryOf,
  recommendation,
  skillRecommendation,
} from "../testing/clawhub-cards";
import { mountView } from "../testing/mount-view";
import {
  createClient,
  createGateway,
  createInspectResult,
  createPluginCapabilities,
  stubIcons,
} from "../testing/plugin-gateway";
import { subscribeClawHubCardUpdates } from "./clawhub-card-updates";

let icons: ReturnType<typeof stubIcons>;
beforeEach(() => {
  icons = stubIcons();
});
afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Updates of the ClawHub cards", () => {
  it("shares card wakeups and skips snapshots that cannot change load admission", () => {
    const { client } = createClient(async () => detail(false));
    const harness = createGateway(client);
    const subscribe = vi.spyOn(harness.gateway, "subscribe");
    const documentListen = vi.spyOn(document, "addEventListener");
    const windowListen = vi.spyOn(window, "addEventListener");
    let visible = true;
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() =>
      visible ? "visible" : "hidden",
    );
    const notify = vi.fn();
    const stops = Array.from({ length: 100 }, () =>
      subscribeClawHubCardUpdates(harness.gateway, document, notify),
    );
    onTestFinished(() => stops.forEach((stop) => stop()));
    expect(subscribe).toHaveBeenCalledOnce();
    expect(documentListen.mock.calls.filter(([type]) => type === "visibilitychange")).toHaveLength(
      1,
    );
    expect(windowListen.mock.calls.filter(([type]) => type === "focus")).toHaveLength(1);

    harness.emit(client, true, { lastError: "Unrelated status", sessionKey: "another-session" });
    expect(notify).not.toHaveBeenCalled();
    harness.emit(client, false);
    expect(notify.mock.calls).toEqual(Array.from({ length: 100 }, () => [false]));
    notify.mockClear();
    window.dispatchEvent(new Event("focus"));
    expect(notify).not.toHaveBeenCalled();
    harness.emit(client, true);
    expect(notify).toHaveBeenCalledTimes(100);
    notify.mockClear();

    visible = false;
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
    expect(notify).not.toHaveBeenCalled();
    visible = true;
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
    window.dispatchEvent(new Event("focus"));
    expect(notify.mock.calls).toEqual(Array.from({ length: 300 }, () => [true]));

    notify.mockClear();
    stops.slice(0, 99).forEach((stop) => stop());
    window.dispatchEvent(new Event("focus"));
    expect(notify).toHaveBeenCalledOnce();
    stops[99]!();
    notify.mockClear();
    window.dispatchEvent(new Event("focus"));
    harness.emit(client, false);
    expect(notify).not.toHaveBeenCalled();
  });

  it("delivers a synchronous connection retirement when a callback replaces the snapshot", () => {
    const { client } = createClient(async () => detail(false));
    const harness = createGateway(client);
    let replaced = false;
    const stopFirst = subscribeClawHubCardUpdates(harness.gateway, document, () => {
      if (!replaced) {
        replaced = true;
        harness.emit(client, false, { lastError: "Nested publication" });
      }
    });
    const notify = vi.fn();
    const stopSecond = subscribeClawHubCardUpdates(harness.gateway, document, notify);
    onTestFinished(() => {
      stopFirst();
      stopSecond();
    });
    harness.emit(client, false);
    expect(notify).toHaveBeenCalledExactlyOnceWith(false);
  });

  it("isolates card callbacks and skips subscribers retired during the same wakeup", () => {
    const { client } = createClient(async () => detail(false));
    const harness = createGateway(client);
    const report = vi.fn();
    vi.stubGlobal("reportError", report);
    const retired = vi.fn();
    const surviving = vi.fn();
    let stopRetired = () => {};
    const failure = new Error("Card refresh failed");
    const stopFirst = subscribeClawHubCardUpdates(harness.gateway, document, () => {
      stopRetired();
      throw failure;
    });
    stopRetired = subscribeClawHubCardUpdates(harness.gateway, document, retired);
    const stopLast = subscribeClawHubCardUpdates(harness.gateway, document, surviving);
    onTestFinished(() => {
      stopFirst();
      stopRetired();
      stopLast();
    });
    harness.emit(client, false);
    expect(retired).not.toHaveBeenCalled();
    expect(surviving).toHaveBeenCalledExactlyOnceWith(false);
    expect(report).toHaveBeenCalledExactlyOnceWith(failure);
  });
});

describe("Installing from a ClawHub card", () => {
  it.each([false, true])(
    "asks nothing before the card is used, and then continues its action (installed=%s)",
    async (installed) => {
      const catalog = Promise.withResolvers<ReturnType<typeof detail>>();
      const { card, request, harness, client, context } = mount(
        async (method) => {
          if (method === "plugins.catalog.get") {
            return catalog.promise;
          }
          if (method === "plugins.inspect") {
            return createInspectResult({
              mcpAuth: [{ serverName: "fixture", state: "requires-authorization" }],
            });
          }
          if (method === "mcp.authLogin") {
            return { done: true, status: "done" };
          }
          if (method === "plugins.install") {
            return { ok: true, restartRequired: false, plugin: { id: "fixture" } };
          }
          throw new Error("Unexpected method: " + method);
        },
        {
          ...recommendation,
          loadOn: "interaction",
          installed,
          iconUrl: "https://example.invalid/fixture.png",
        },
        "research",
      );
      harness.emit(client, false);
      harness.emit(client, true, {
        hello: gatewayHelloForMethods(["plugins.install", "plugins.inspect", "mcp.authLogin"]),
      });
      harness.publishPlugins();
      window.dispatchEvent(new Event("focus"));
      await waitFor(() =>
        expect(primaryOf(card)?.textContent?.trim()).toBe(installed ? "Continue" : "Install"),
      );
      expect(card.querySelector('.chat-clawhub-card[aria-busy="false"]')).not.toBeNull();
      expect(request).not.toHaveBeenCalled();
      expect(icons.catalog).not.toHaveBeenCalled();
      primaryOf(card)!.click();
      primaryOf(card)!.click();
      expect(request.mock.calls.map(([method, params]) => [method, params])).toEqual([
        ["plugins.catalog.get", { id: recommendation.id }],
      ]);
      expect(icons.catalog).toHaveBeenCalledOnce();
      catalog.resolve(
        detail(installed, { packageName: "@openclaw/fixture" }, { pluginId: "fixture" }),
      );
      const action = installed ? "mcp.authLogin" : "plugins.install";
      await waitFor(() =>
        expect(request.mock.calls.filter(([method]) => method === action)).toEqual([
          [
            action,
            {
              ...(installed
                ? { serverName: "fixture", sessionId: expect.any(String) }
                : { source: "clawhub", packageName: "@openclaw/fixture" }),
              sessionKey: "global",
              agentId: "research",
            },
            expect.anything(),
          ],
        ]),
      );
      expect(context.navigate).not.toHaveBeenCalled();
    },
  );

  it("keeps a clicked welcome card on live status when the Gateway reconnects", async () => {
    const { card, request, harness, client } = mount(
      async () => detail(true, { packageName: "@openclaw/fixture" }, { pluginId: "fixture" }),
      { ...recommendation, loadOn: "interaction", installed: false },
      "research",
    );
    await waitFor(() => expect(primaryOf(card)?.textContent?.trim()).toBe("Install"));
    primaryOf(card)!.click();
    await waitFor(() => expect(part(card, "installed")).not.toBeNull());
    harness.emit(client, false);
    harness.emit(client, true);
    await waitFor(() =>
      expect(request.mock.calls.map(([method]) => method)).toEqual([
        "plugins.catalog.get",
        "plugins.catalog.get",
      ]),
    );
    await waitFor(() => expect(part(card, "installed")).not.toBeNull());
    expect(primaryOf(card)?.textContent?.trim()).not.toBe("Install");
  });

  it("installs an official plugin from the card", async () => {
    let installed = false;
    const { host: toasts } = mountView(ToastHost);
    const { card, context, request } = mount(
      async (method) => {
        if (method === "plugins.install") {
          installed = true;
          return {
            ok: true,
            plugin: { id: "whatsapp" },
            restartRequired: false,
            warnings: ["Link a phone to finish setup."],
          };
        }
        return detail(installed, { author: "@openclaw" });
      },
      recommendation,
      "research",
    );
    await waitFor(() => expect(partText(card, "install")).toBe("Install"));
    expectPublisher(card, recommendation.name);
    await waitFor(() => expect(part(card, "icon svg")).not.toBeNull());
    expect(card.querySelector("img, .skeleton")).toBeNull();
    expect(icons.plugin).not.toHaveBeenCalled();
    part(card, "listing")!.click();
    expect(context.navigate).toHaveBeenLastCalledWith("plugins", {
      pathname: `/plugins/${recommendation.id}`,
      search: "",
    });
    vi.mocked(context.navigate).mockClear();

    part(card, "install")!.click();
    part(card, "install")!.click();
    await waitFor(() => expect(partText(card, "installed")).toContain("Installed"));
    expect(request.mock.calls.filter(([method]) => method === "plugins.install")).toEqual([
      [
        "plugins.install",
        {
          source: "clawhub",
          packageName: "@openclaw/whatsapp",
          sessionKey: "global",
          agentId: "research",
        },
        expect.anything(),
      ],
    ]);
    expect(context.navigate).not.toHaveBeenCalled();
    expect(part(card, "tick")).not.toBeNull();
    expect(part(card, "install")).toBeNull();
    expect(part(card, "listing")).not.toBeNull();
    await waitFor(() => expect(toasts.textContent).toContain("Link a phone to finish setup."));
  });

  it("leaves the review of an install policy to the plugin page", async () => {
    const { card, context } = mount(async (method) => {
      if (method === "plugins.install") {
        throw new GatewayRequestError({
          code: "INVALID_REQUEST",
          message: "Install policy warning",
          details: {
            installPolicyCode: "install_policy_warning_acknowledgement_required",
            targetName: "@openclaw/whatsapp",
            targetType: "plugin",
            requestMode: "install",
            reason: "ClawScan found issues to review.",
          },
        });
      }
      return detail(false);
    });
    await waitFor(() => expect(part(card, "install")).not.toBeNull());
    part(card, "install")!.click();
    await waitFor(() =>
      expect(context.navigate).toHaveBeenLastCalledWith("plugins", {
        pathname: `/plugins/${recommendation.id}`,
        search: "",
      }),
    );
  });

  it.each(["install", "unavailable"])(
    "only offers community installation when the catalog allows it (%s)",
    async (action) => {
      const { card, context, request } = mount(async () =>
        detail(false, { official: false }, { action }),
      );
      const allowed = action === "install";
      await waitFor(() =>
        expect(partText(card, "status")).toBe(
          allowed ? "Ready to install" : "Not available to install",
        ),
      );
      expect(card.querySelector(".plugin-official-badge")).toBeNull();
      if (allowed) {
        part(card, "install")!.click();
      } else {
        expect(part(card, "install")).toBeNull();
        part(card, "details")!.click();
      }
      expect(context.navigate).toHaveBeenLastCalledWith("plugins", {
        pathname: `/plugins/${recommendation.id}`,
        search: allowed ? "?action=install" : "",
      });
      expect(request.mock.calls.some(([method]) => method === "plugins.install")).toBe(false);
    },
  );

  it("says that somebody without admin rights may not install", async () => {
    const { card, harness, client, request } = mount(async () => detail(false));
    harness.emit(client, true, {
      hello: gatewayHelloForMethods(["plugins.catalog.get"], ["operator.read"]),
    });
    await waitFor(() => expect(partText(card, "status")).toBe("Permission required"));
    expect(primaryOf(card)).toBeNull();
    const reads = request.mock.calls.length;
    harness.emit(client, true, { hello: gatewayHelloForMethods([], []) });
    await waitFor(() => expect(partText(card, "status")).toBe("Permission required"));
    expect(request).toHaveBeenCalledTimes(reads);
  });

  it.each(["install", "reload", "manual"] as const)(
    "only retries safe unsaved installations directly in chat (%s)",
    async (recovery) => {
      let installed = false;
      const runtime = {
        phase: "drain",
        committed: false,
        pluginIds: ["whatsapp"],
        generation: 1,
        operationId: "wa",
      };
      const error = new GatewayRequestError({
        code: "UNAVAILABLE",
        message: "Install failed",
        details:
          recovery === "install"
            ? { pluginInstallRejected: true }
            : {
                persistence: { operation: "install", pluginId: "whatsapp" },
                runtime,
                retryActivation: recovery === "reload",
              },
      });
      retainGatewayResponsePayload(error, undefined);
      const { card, context, request, harness } = mount(async (method) => {
        if (method === "plugins.install") {
          throw error;
        }
        return detail(installed, {}, { pluginId: "whatsapp" });
      });
      const installs = () => request.mock.calls.filter(([method]) => method === "plugins.install");
      const receipt = () =>
        pluginInstallOperations(context.gateway).progress.get("install:" + recommendation.id);
      await waitFor(() => expect(part(card, "install")).not.toBeNull());
      part(card, "install")!.click();
      if (recovery === "install") {
        await waitFor(() => expect(partText(card, "retry")).toBe("Retry"));
        expect(receipt()?.retry).toEqual({
          kind: "install",
          request: { source: "clawhub", packageName: "@openclaw/whatsapp" },
        });
        part(card, "retry")!.click();
        await waitFor(() => expect(installs()).toHaveLength(2));
        expect(context.navigate).not.toHaveBeenCalled();
        return;
      }
      for (const state of ["status", "installed"]) {
        await waitFor(() => expect(partText(card, state)).toBe("Installation saved"));
        expect(receipt()?.retry?.kind).toBe(recovery === "reload" ? "reload" : undefined);
        expect(primaryOf(card)?.textContent?.trim()).toBe("Manage");
        primaryOf(card)!.click();
        expect(context.navigate).toHaveBeenLastCalledWith("plugins", {
          pathname: `/plugins/${recommendation.id}`,
          search: "",
        });
        vi.mocked(context.navigate).mockClear();
        if (!installed) {
          installed = true;
          harness.publishPlugins();
        }
      }
      expect(installs()).toHaveLength(1);
      expect(request.mock.calls.some(([method]) => method === "plugins.reload")).toBe(false);
    },
  );

  it("supersedes a finished install failure when authoritative catalog state recovers elsewhere", async () => {
    let installed = false;
    const failure = new Error("Connection lost before the installation receipt");
    const { card, context, client, harness } = mount(async (method) => {
      if (method === "plugins.install") {
        throw failure;
      }
      return detail(installed);
    });
    await waitFor(() => expect(part(card, "install")).not.toBeNull());
    const installations = pluginInstallOperations(context.gateway);
    await expect(
      installations.run(
        client,
        { source: "npm", spec: "calendar" },
        "install:" + recommendation.id,
      ),
    ).rejects.toBe(failure);
    await waitFor(() => expect(partText(card, "status")).toBe("Installation status unknown"));
    installed = true;
    harness.publishPlugins();
    await waitFor(() => expect(partText(card, "status")).toBe("Installed"));
    expect(part(card, "retry")).toBeNull();
    expect(partText(card, "manage")).toBe("Manage");
    expect(installations.progress.has("install:" + recommendation.id)).toBe(false);
  });

  it.each(["connection", "plugin generation"] as const)(
    "rejects old status responses after the %s changes",
    async (boundary) => {
      const old = Promise.withResolvers<ReturnType<typeof detail>>();
      let pending = true;
      const { card, harness, request, client } = mount(() =>
        pending ? old.promise : Promise.resolve(detail(false)),
      );
      await waitFor(() => expect(request).toHaveBeenCalled());
      flush();
      expect(card.querySelector(".skeleton")).not.toBeNull();
      expect(partText(card, "status")).toContain("Checking installation");
      if (boundary === "connection") {
        harness.emit(createClient(async () => detail(false)).client, true);
      } else {
        pending = false;
        harness.emit(client, true, { pluginCapabilities: createPluginCapabilities(1) });
      }
      await waitFor(() => expect(part(card, "install")).not.toBeNull());
      old.resolve(detail(true));
      await old.promise;
      await settle();
      expect(part(card, "installed")).toBeNull();
    },
  );

  it.each([
    ["https://other.example", "@openclaw/calendar"],
    ["https://clawhub.ai", "@other/calendar"],
    [undefined, undefined],
  ] as const)(
    "loads the saved skill without transferring its badge to %s %s",
    async (registry, installRef) => {
      const { card } = mount(
        async (method) =>
          method === "skills.detail"
            ? {
                registry,
                installRef,
                skill: { slug: "calendar", displayName: "Updated Calendar" },
                owner: { handle: "openclaw" },
              }
            : { skills: [] },
        skillRecommendation,
        "research",
      );
      await waitFor(() => expect(partText(card, "name")).toContain("Updated Calendar"));
      expect(part(card, "install")).not.toBeNull();
      expect(card.querySelector(".plugin-official-badge")).toBeNull();
    },
  );

  it.each([
    ["https://clawhub.ai", undefined, true, true],
    ["https://other.example", undefined, false, true],
    ["https://clawhub.ai", "skills-sh:openclaw/skills/calendar", false, true],
    ["https://other.example", undefined, false, undefined],
    ["https://other.example", undefined, false, false],
  ] as const)(
    "matches native skill identity (%s, %s, installed %s, official %s) and keeps its agent in the detail link",
    async (registry, requestedReference, installed, isOfficial) => {
      const { card, context } = mount(
        async (method) =>
          method === "skills.detail"
            ? {
                registry: "https://clawhub.ai",
                installRef: "@openclaw/calendar",
                skill: { displayName: "Calendar", isOfficial },
                owner: { handle: "openclaw" },
              }
            : {
                skills: [
                  {
                    clawhub: {
                      status: "linked",
                      valid: true,
                      registry,
                      requestedReference,
                      ownerHandle: "openclaw",
                      slug: "calendar",
                    },
                  },
                ],
              },
        skillRecommendation,
        "research",
      );
      await waitFor(() =>
        expect(part(card, installed ? "installed" : "install")).not.toBeNull(),
      );
      expect(Boolean(part(card, "installed"))).toBe(installed);
      const official = isOfficial ?? true;
      expect(Boolean(card.querySelector(".plugin-official-badge"))).toBe(official);
      if (official) {
        expectPublisher(card, "Calendar");
      }
      part(card, "listing")!.click();
      const target = {
        pathname: "/skills/clawhub/@openclaw/calendar",
        search: "?agent=research",
      };
      expect(context.navigate).toHaveBeenCalledWith("skills", target);
      if (!installed) {
        expect(partText(card, "install")).toBe("Install");
        vi.mocked(context.navigate).mockClear();
        part(card, "install")!.click();
        expect(context.navigate).toHaveBeenCalledWith("skills", target);
      }
    },
  );
});

describe("Signing in from a ClawHub card", () => {
  const signInHello = (...more: string[]) => ({
    hello: gatewayHelloForMethods(["plugins.inspect", "mcp.authLogin", ...more]),
  });

  it("waits for the authorization URL before opening a tab and offers a primary link if blocked", async () => {
    onTestFinished(installDialogPolyfill());
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const progress = Promise.withResolvers<unknown>();
    const prompt = Promise.withResolvers<unknown>();
    const next = vi
      .fn()
      .mockReturnValueOnce(progress.promise)
      .mockReturnValueOnce(prompt.promise)
      .mockResolvedValue({ done: true, status: "done" });
    const url = "https://authorization.example/connect";
    const { card, harness, client } = mount(async (method) => {
      if (method === "plugins.inspect") {
        return createInspectResult({
          mcpAuth: [{ serverName: "whatsapp", state: "requires-authorization" }],
        });
      }
      if (method === "mcp.authLogin") {
        return { done: false, status: "running" };
      }
      if (method === "wizard.next") {
        return next();
      }
      return detail(true, {}, { pluginId: "whatsapp" });
    });
    harness.emit(client, false);
    harness.emit(client, true, signInHello());
    await waitFor(() => expect(partText(card, "sign-in")).toBe("Sign in"));
    part(card, "sign-in")!.click();
    await waitFor(() => expect(partText(card, "status")).toContain("Waiting for authorization"));
    expect(open).not.toHaveBeenCalled();
    expect(part(card, "reopen")).toBeNull();

    progress.resolve({
      done: false,
      status: "running",
      step: { id: "login", type: "progress", executor: "gateway", externalUrl: url },
    });
    await waitFor(() => expect(part(card, "reopen")).not.toBeNull());
    expect(open).toHaveBeenCalledExactlyOnceWith(url, "_blank", "noopener,noreferrer");
    const link = part(card, "reopen")!;
    expect(document.querySelector("openclaw-modal-dialog")).toBeNull();
    expect(link.hasAttribute("data-link-reader-external")).toBe(true);
    expect(link.getAttribute("href")).toBe(url);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.textContent?.trim()).toBe("Reopen authorization");
    prompt.resolve({
      done: false,
      status: "running",
      step: { id: "callback", type: "text", executor: "client", externalUrl: url },
    });
    await waitFor(() =>
      expect(
        document.querySelector("openclaw-modal-dialog :is(input, cds-text-input)"),
      ).not.toBeNull(),
    );
  });

  it.each(["requires-authorization", "pending-authorization", "unauthenticated"] as const)(
    "offers sign-in for an installed plugin until its account is connected (%s)",
    async (unauthorized) => {
      const refreshed = Promise.withResolvers<ReturnType<typeof createInspectResult>>();
      let completed = false;
      const { card, context, request, harness, client } = mount(
        async (method) => {
          if (method === "plugins.inspect") {
            return completed
              ? refreshed.promise
              : createInspectResult({ mcpAuth: [{ serverName: "whatsapp", state: unauthorized }] });
          }
          if (method === "mcp.authLogin") {
            completed = true;
            return { done: true, status: "done" };
          }
          return detail(true, {}, { pluginId: "whatsapp" });
        },
        recommendation,
        "research",
      );
      const inspections = () => request.mock.calls.filter(([method]) => method === "plugins.inspect");
      await waitFor(() => expect(partText(card, "installed")).toContain("Installed"));
      expect(inspections()).toHaveLength(0);

      harness.emit(client, false);
      harness.emit(client, true, signInHello());
      await waitFor(() => expect(partText(card, "sign-in")).toBe("Sign in"));
      expect(request).toHaveBeenCalledWith(
        "plugins.inspect",
        { pluginId: "whatsapp" },
        expect.anything(),
      );
      expect(partText(card, "status")).toBe("Installed");
      expect(part(card, "tick")).not.toBeNull();
      expect(part(card, "status app-spinner")).toBeNull();
      part(card, "sign-in")!.click();
      await waitFor(() =>
        expect(request).toHaveBeenCalledWith(
          "mcp.authLogin",
          {
            serverName: "whatsapp",
            sessionId: expect.any(String),
            sessionKey: "global",
            agentId: "research",
          },
          expect.anything(),
        ),
      );
      expect(context.navigate).not.toHaveBeenCalled();

      await waitFor(() => expect(inspections()).toHaveLength(2));
      expect(partText(card, "status")).not.toContain("Signed in");
      refreshed.resolve(
        createInspectResult({ mcpAuth: [{ serverName: "whatsapp", state: "authorized" }] }),
      );
      await waitFor(() => expect(partText(card, "installed")).toBe("Signed in"));
      expect(part(card, "tick")).not.toBeNull();
      expect(part(card, "sign-in")).toBeNull();
      expect(primaryOf(card)?.textContent?.trim()).toBe("Settings");
      primaryOf(card)!.click();
      expect(context.navigate).toHaveBeenLastCalledWith("plugin-settings", {
        pathname: "/settings/plugins/whatsapp",
        search: "?view=settings",
      });
    },
  );

  it.each([
    [true, "Sign-in session ended"],
    [false, "Couldn’t finish sign-in"],
  ])(
    "describes a stopped sign-in without reporting a lost connection (missing=%s)",
    async (missing, label) => {
      vi.spyOn(window, "open").mockReturnValue(null);
      const { card, harness, client } = mount(async (method) => {
        if (method === "plugins.inspect") {
          return createInspectResult({
            mcpAuth: [{ serverName: "fixture-calendar", state: "pending-authorization" }],
          });
        }
        if (method === "mcp.authLogin") {
          return { done: false, status: "running" };
        }
        if (method === "wizard.next") {
          if (missing) {
            throw new GatewayRequestError({
              code: "INVALID_REQUEST",
              message: "Fictional wizard is no longer present",
              details: { code: "WIZARD_NOT_FOUND" },
            });
          }
          return { done: true, status: "error", error: "Fictional wizard failed" };
        }
        return detail(true, {}, { pluginId: "fixture-calendar" });
      });
      harness.emit(client, false);
      harness.emit(client, true, signInHello("wizard.next"));
      await waitFor(() => expect(partText(card, "sign-in")).toBe("Sign in"));
      part(card, "sign-in")!.click();
      await waitFor(() => expect(partText(card, "retry")).toBe("Retry"));
      expect(partText(card, "status")).toBe(label);
      expect(partText(card, "details")).toBe("Details");
      expect(part(card, "manage")).toBeNull();
    },
  );
});

describe("Pictures of a ClawHub card", () => {
  const imageOf = (card: ParentNode) => card.querySelector("img");
  const load = (card: ParentNode, event = "load") => {
    imageOf(card)!.dispatchEvent(new Event(event));
    flush();
  };

  it("retains detail-only decoded artwork through pending, failed, and retried status refreshes", async () => {
    const refresh = Promise.withResolvers<ReturnType<typeof detail>>();
    const retry = Promise.withResolvers<ReturnType<typeof detail>>();
    icons.catalog.mockResolvedValue("blob:detail-artwork");
    let response = Promise.resolve(detail(true, { imageUrl: "https://example.com/detail.png" }));
    const { card, harness, client } = mount(() => response, { ...recommendation, installed: true });
    await waitFor(() => expect(imageOf(card)).not.toBeNull());
    const image = imageOf(card)!;
    load(card);
    response = refresh.promise;
    harness.emit(client, true, { pluginCapabilities: createPluginCapabilities(1) });
    await waitFor(() => expect(part(card, "status-skeleton")).not.toBeNull());
    expect(imageOf(card)?.getAttribute("src")).toBe("blob:detail-artwork");
    expect(imageOf(card)?.hidden).toBe(false);
    expect(part(card, "icon.skeleton")).toBeNull();

    refresh.reject(new Error("Catalog temporarily unavailable"));
    await waitFor(() => expect(card.textContent).toContain("Status unavailable"));
    expect(imageOf(card)?.hidden).toBe(false);
    expect(part(card, "installed")).toBeNull();
    expect(icons.catalog).toHaveBeenCalledOnce();

    response = retry.promise;
    part(card, "retry")!.click();
    await waitFor(() => expect(part(card, "status-skeleton")).not.toBeNull());
    expect(part(card, "installed")).toBeNull();
    expect(part(card, "install")).toBeNull();
    expect(imageOf(card)).toBe(image);
    expect(image.hidden).toBe(false);

    retry.resolve(detail(false, { imageUrl: "https://example.com/detail.png" }));
    await waitFor(() => expect(part(card, "install")).not.toBeNull());
    expect(part(card, "status-skeleton")).toBeNull();
    expect(imageOf(card)).toBe(image);
    expect(image.hidden).toBe(false);
    expect(icons.catalog).toHaveBeenCalledOnce();
  });

  it.each(["before", "after"] as const)(
    "recovers an early catalog miss returned %s URL admission",
    async (timing) => {
      const status = Promise.withResolvers<ReturnType<typeof detail>>();
      const iconUrl = "https://example.com/readmitted.png";
      const early = Promise.withResolvers<string | null>();
      icons.catalog.mockReturnValueOnce(early.promise).mockResolvedValueOnce("blob:readmitted");
      const { card } = mount(() => status.promise, { ...recommendation, iconUrl });
      await waitFor(() => expect(icons.catalog).toHaveBeenCalledOnce());
      if (timing === "before") {
        early.resolve(null);
        await settle();
      }
      status.resolve(detail(false, { imageUrl: iconUrl }));
      await settle();
      if (timing === "after") {
        early.resolve(null);
      }
      await waitFor(() => expect(imageOf(card)?.getAttribute("src")).toBe("blob:readmitted"));
      expect(icons.catalog).toHaveBeenCalledTimes(2);
      load(card);
      expect(part(card, "icon.skeleton")).toBeNull();
    },
  );

  it.each(["recommendation", "gateway", "disconnect"] as const)(
    "aborts and releases stale artwork after %s replacement",
    async (boundary) => {
      const pending = Promise.withResolvers<string>();
      icons.catalog.mockReturnValueOnce(pending.promise);
      let current = detail(false, { imageUrl: "https://example.com/old.png" });
      const { card, harness, unmount, setRecommendation } = mount(async () => current);
      await waitFor(() => expect(icons.catalog).toHaveBeenCalledOnce());
      const { signal } = icons.catalog.mock.calls[0]![0];
      if (boundary === "recommendation") {
        current = detail(false);
        current.plugin.id = "ch_cmVwbGFjZW1lbnQ";
        current.plugin.catalog.name = "Replacement";
        setRecommendation({ ...recommendation, id: current.plugin.id, name: "Replacement" });
      } else if (boundary === "gateway") {
        harness.emit(createClient(async () => detail(false)).client, true);
      } else {
        unmount();
      }
      await settle();
      expect(signal?.aborted).toBe(true);
      pending.resolve("blob:stale-artwork");
      await settle();
      expect(icons.revoked).toHaveBeenCalledWith("blob:stale-artwork");
      expect(card.querySelector('img[src="blob:stale-artwork"]')).toBeNull();
    },
  );

  it.each([
    ["catalog", true],
    ["plugin", true],
    ["catalog", false],
    ["plugin", false],
  ] as const)(
    "decodes %s artwork independently of status (known=%s) and clears failed images",
    async (owner, known) => {
      const pending = Promise.withResolvers<string>();
      const status = Promise.withResolvers<ReturnType<typeof detail>>();
      const iconUrl = "https://example.com/icon.png";
      icons[owner].mockReturnValue(pending.promise);
      const result = detail(
        owner === "plugin",
        owner === "catalog" ? { imageUrl: iconUrl } : {},
        owner === "plugin" ? { pluginId: "custom-channel" } : {},
      );
      const { card } = mount(() => status.promise, {
        ...recommendation,
        ...(known ? (owner === "catalog" ? { iconUrl } : { pluginId: "custom-channel" }) : {}),
      });
      if (!known) {
        status.resolve(result);
      }
      await waitFor(() => {
        expect(icons[owner]).toHaveBeenCalledOnce();
        expect(Boolean(part(card, "status-skeleton"))).toBe(known);
      });
      expect(part(card, "icon.skeleton")).not.toBeNull();
      pending.resolve("blob:whatsapp-icon");
      await waitFor(() => expect(imageOf(card)?.getAttribute("src")).toBe("blob:whatsapp-icon"));
      expect(part(card, "icon.skeleton")).not.toBeNull();
      const image = imageOf(card)!;
      load(card);
      expect(part(card, "icon.skeleton")).toBeNull();
      expect(image.hidden).toBe(false);
      if (known) {
        expect(part(card, "status-skeleton")).not.toBeNull();
        expect(part(card, "install")).toBeNull();
        status.resolve(result);
      }
      await waitFor(() =>
        expect(card.querySelector("[aria-busy]")?.getAttribute("aria-busy")).toBe("false"),
      );
      load(card, "error");
      expect(imageOf(card)).toBeNull();
      expect(card.querySelector(".skeleton")).toBeNull();
      expect(part(card, "icon svg")).not.toBeNull();
    },
  );

  it.each(["stalled secondary", "failed primary"] as const)(
    "retains usable artwork with a %s image",
    async (failure) => {
      const catalog = Promise.withResolvers<string | null>();
      icons.catalog.mockReturnValue(catalog.promise);
      icons.plugin.mockResolvedValue("blob:package");
      const { card } = mount(async () =>
        detail(
          true,
          { packageName: "@openclaw/whatsapp", imageUrl: "https://example.com/catalog.png" },
          { pluginId: "whatsapp" },
        ),
      );
      await waitFor(() => expect(imageOf(card)?.getAttribute("src")).toBe("blob:package"));
      if (failure === "stalled secondary") {
        load(card);
        expect(card.querySelector(".skeleton")).toBeNull();
        expect(imageOf(card)!.hidden).toBe(false);
      } else {
        load(card, "error");
        catalog.resolve("blob:catalog");
        await waitFor(() => expect(imageOf(card)?.getAttribute("src")).toBe("blob:catalog"));
        load(card, "error");
        expect(part(card, "icon svg")).not.toBeNull();
        expect(card.querySelector(".skeleton")).toBeNull();
      }
      catalog.resolve(null);
    },
  );
});
