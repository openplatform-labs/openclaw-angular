import type {
  ControlUiChannelSettingsContext,
  ControlUiChannelSettingsSnapshot,
} from "@openclaw-src/plugin-sdk/control-ui-settings.ts";
import { bindBrowserHttpFailures } from "@ui/app/browser-http.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "@ui/app/context.ts";
import { hasOperatorAdminAccess } from "@ui/app/operator-access.ts";
import { GatewayPageBinding } from "@ui/lib/gateway-page-binding.ts";
import {
  type ControlUiSettingsDistribution,
  controlUiSettingsDistributions,
} from "@ui/plugins/control-ui-settings-distribution.ts";
import { createApplicationGatewaySnapshot } from "@ui/test-helpers/application-context-fixtures.ts";
import { TestBed } from "@angular/core/testing";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { waitFor } from "../../../chat/tools/cards/testing/settle";
import { DialogService } from "../../../core/dialogs/dialog.service";
import { provideUiDialogs } from "../../../core/dialogs/ui-dialogs";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import type { ChannelsProps } from "../state/channel-props";
import {
  createChannelsViewProps,
  renderChannels,
  required,
  setupChannelsDom,
} from "../testing/channels-view-fixture";
import { createChannelSettingsPresentation } from "./native-settings";

setupChannelsDom();

/** The list is part of the build. Here it names one more channel until the test ends. */
function packageSettingsOf(channelId: string) {
  // SAFETY: a plain array at run time, readonly for everybody but the build.
  const list = controlUiSettingsDistributions as ControlUiSettingsDistribution[];
  list.push({
    pluginId: channelId,
    entry: "",
    styles: [],
    settingsViews: [{ section: "channels", panel: "detail", channelId, settings: {} }],
  });
  onTestFinished(() => void list.pop());
}

type Options = {
  readonly channelId?: string;
  readonly scopes?: string[];
  readonly status?: number;
  readonly loadFails?: boolean;
  readonly mount?: (container: HTMLElement, context: ControlUiChannelSettingsContext) => void;
  readonly props?: Partial<ChannelsProps>;
};

async function fixture(options: Options = {}) {
  const { channelId = "profile-fixture", scopes = ["operator.admin"], status = 200 } = options;
  packageSettingsOf(channelId);
  const arrivals: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    init.signal?.throwIfAborted();
    arrivals.push({
      method: init.method,
      path: input,
      authorization: new Headers(init.headers).get("authorization"),
      body: init.body,
    });
    return new Response(JSON.stringify({ marker: "server-response" }), {
      status: arrivals.length === 1 ? status : 200,
      headers: { "content-type": "application/json" },
    });
  });
  onTestFinished(() => void vi.unstubAllGlobals());
  const snapshot: ApplicationGatewaySnapshot = createApplicationGatewaySnapshot({
    client: { request: vi.fn() } as never,
    phase: "connected",
    hello: {
      type: "hello-ok",
      protocol: 3,
      auth: { role: "operator", scopes, deviceToken: "fixture-device-token" },
    },
    sessionKey: "main",
  });
  const listeners = new Set<(next: ApplicationGatewaySnapshot) => void>();
  const publish = () => listeners.forEach((listener) => listener(snapshot));
  const contexts: ControlUiChannelSettingsContext[] = [];
  const containers: HTMLElement[] = [];
  const updates: ControlUiChannelSettingsSnapshot[] = [];
  const dispose = vi.fn();
  const reportError = vi.fn();
  const channels = { state: { channelsSnapshot: null }, refresh: vi.fn() };
  // Only what a settings view of a channel reads.
  const application = {
    router: { getState: () => ({ location: new URL("http://localhost/channels") }) },
    gateway: {
      snapshot,
      connection: { token: "fixture-saved-token", password: "" },
      subscribe(listener: (next: ApplicationGatewaySnapshot) => void) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    acquireChannels: () => channels,
    runtimeConfig: {},
    get plugins() {
      throw new Error("The settings pages do not provide ApplicationContext.plugins.");
    },
  } as unknown as ApplicationContext;
  const plugins = {
    reportError,
    async loadSettingsView(_placement: unknown, signal: AbortSignal) {
      if (options.loadFails) {
        throw new TypeError("Synthetic plugin load failure");
      }
      return {
        signal,
        settings: {},
        dispose() {},
        view: {
          mount(container: HTMLElement, context: ControlUiChannelSettingsContext) {
            contexts.push(context);
            containers.push(container);
            options.mount?.(container, context);
            return {
              update: (next: ControlUiChannelSettingsSnapshot) => void updates.push(next),
              dispose,
            };
          },
        },
      };
    },
  };
  TestBed.overrideProvider(APPLICATION_CONTEXT, { useValue: { plugins } });
  let props = createChannelsViewProps(null, null, options.props);
  const binding = new GatewayPageBinding(() => presentation.sync(), {
    getGateway: () => application.gateway,
    onSnapshot: ({ snapshot: next }) => {
      props = { ...props, canAdmin: hasOperatorAdminAccess(next.hello?.auth ?? null) };
    },
  });
  const presentation = TestBed.runInInjectionContext(() =>
    createChannelSettingsPresentation({
      getContext: () => application,
      getProps: () => props,
      getConnection: () => binding,
    }),
  );
  binding.connect();
  onTestFinished(() => binding.dispose());
  const slot = document.body.appendChild(document.createElement("div"));
  onTestFinished(() => slot.remove());
  const detach = presentation.attach(channelId, slot);
  if (!options.loadFails) {
    await waitFor(() => expect(contexts).toHaveLength(1));
  }
  return {
    arrivals,
    channels,
    contexts,
    containers,
    updates,
    dispose,
    detach,
    presentation,
    reportError,
    slot,
    setProps: (patch: Partial<ChannelsProps>) => {
      props = { ...props, ...patch };
    },
    request: (accountId = "main/account", path = ["profile"]) =>
      contexts[0]!.request({
        accountId,
        path,
        method: "PUT",
        body: { name: "Example" },
        signal: new AbortController().signal,
      }),
    reconnect() {
      snapshot.phase = "reconnecting";
      publish();
      snapshot.phase = "connected";
      publish();
    },
    retire(cause: "admin" | "client" | "presentation") {
      if (cause === "presentation") {
        TestBed.resetTestingModule();
        return;
      }
      if (cause === "admin") {
        snapshot.hello = {
          ...snapshot.hello!,
          auth: { role: "operator", scopes: ["operator.read"] },
        };
      } else {
        snapshot.client = { request: vi.fn() } as never;
      }
      publish();
    },
  };
}

describe("the settings view of a channel plugin", () => {
  it.each([200, 401])(
    "sends an admitted HTTP write once when the response is %s",
    async (status) => {
      const f = await fixture({ status });
      await expect(f.request()).resolves.toMatchObject({
        ok: status === 200,
        status,
        data: { marker: "server-response" },
      });
      expect(f.arrivals).toEqual([
        {
          method: "PUT",
          path: "/api/channels/profile-fixture/main%2Faccount/profile",
          authorization: "Bearer fixture-device-token",
          body: JSON.stringify({ name: "Example" }),
        },
      ]);
    },
  );

  it("encodes opaque account and path segments once", async () => {
    const f = await fixture();
    await f.request("main/account", ["profile", "a?b#c"]);
    await f.request("%2e%2e", ["%2e%2e"]);
    expect(f.arrivals.map(({ path }) => path)).toEqual([
      "/api/channels/profile-fixture/main%2Faccount/profile/a%3Fb%23c",
      "/api/channels/profile-fixture/%252e%252e/%252e%252e",
    ]);
  });

  it("rejects traversal segments, missing paths and other methods before anything is sent", async () => {
    const f = await fixture();
    for (const segment of [".", "..", ""]) {
      await expect(f.request(segment, ["profile"])).rejects.toThrow("account-relative");
      await expect(f.request("default", [segment])).rejects.toThrow("account-relative");
    }
    await expect(f.request("default", [])).rejects.toThrow("account-relative");
    await expect(
      f.contexts[0]!.request({
        accountId: "default",
        path: ["profile"],
        method: "DELETE" as never,
        body: {},
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow("Unsupported channel Settings method.");
    expect(f.arrivals).toHaveLength(0);
  });

  it("rejects a read-only capability before anything is sent", async () => {
    const f = await fixture({ scopes: ["operator.read"] });
    await expect(f.request()).rejects.toThrow("connected administrator");
    expect(f.arrivals).toHaveLength(0);
  });

  it.each(["admin", "client", "presentation"] as const)(
    "rejects a credential retry and later requests after %s retirement",
    async (cause) => {
      const f = await fixture({ status: 401 });
      onTestFinished(bindBrowserHttpFailures(() => f.retire(cause)));
      await expect(f.request()).rejects.toThrow();
      await expect(f.request()).rejects.toThrow();
      expect(f.arrivals).toHaveLength(1);
      expect(f.arrivals[0]?.["authorization"]).toBe("Bearer fixture-device-token");
      expect(f.dispose).toHaveBeenCalledOnce();
    },
  );

  it("keeps the view while its place goes and comes back", async () => {
    const f = await fixture();
    const container = f.containers[0]!;
    expect(f.slot.firstChild).toBe(container);
    expect(f.updates.at(-1)?.presented).toBe(true);
    f.detach();
    expect(f.slot.childElementCount).toBe(0);
    expect(f.updates.at(-1)?.presented).toBe(false);
    const other = document.createElement("div");
    f.presentation.attach("profile-fixture", other);
    expect(other.firstChild).toBe(container);
    expect(f.updates.at(-1)?.presented).toBe(true);
    expect(f.contexts).toHaveLength(1);
    f.presentation.reset("profile-fixture");
    expect(f.dispose).not.toHaveBeenCalled();
    f.presentation.reset();
    expect(f.dispose).toHaveBeenCalledOnce();
  });

  it("ends what runs with the connection, and keeps the view", async () => {
    const f = await fixture();
    const start = vi.fn();
    f.setProps({ onWhatsAppStart: start });
    const before = f.updates.length;
    f.reconnect();
    expect(f.updates.length).toBeGreaterThan(before);
    expect(f.contexts[0]!.signal.aborted).toBe(false);
    expect(f.dispose).not.toHaveBeenCalled();
    await expect(f.request()).resolves.toMatchObject({ ok: true });
  });

  it("logs out of the account that was asked about, and of no other", async () => {
    const onWhatsAppLogout = vi.fn();
    const f = await fixture({ channelId: "whatsapp", props: { onWhatsAppLogout } });
    const { login } = f.contexts[0]!;
    const asked = login!.captureLogout()!;
    expect(asked.accountId).toBe("default");
    Object.assign(f.channels.state, {
      channelsSnapshot: {
        channels: {},
        channelAccounts: { whatsapp: [{ accountId: "shop", linked: true }] },
        channelDefaultAccountId: { whatsapp: "shop" },
      },
    });
    await asked.logout();
    expect(onWhatsAppLogout).not.toHaveBeenCalled();
    await login!.captureLogout()!.logout();
    expect(onWhatsAppLogout).toHaveBeenCalledExactlyOnceWith("shop");
    expect(f.updates.at(-1)?.login).toEqual({
      message: null,
      qrDataUrl: null,
      connected: null,
      busy: false,
    });
  });

  it("starts and awaits a login only for a connected administrator", async () => {
    const onWhatsAppStart = vi.fn();
    const onWhatsAppWait = vi.fn();
    const f = await fixture({
      channelId: "whatsapp",
      props: { onWhatsAppStart, onWhatsAppWait },
    });
    const { login } = f.contexts[0]!;
    await login!.start(true);
    expect(onWhatsAppStart).toHaveBeenCalledExactlyOnceWith(true);
    await login!.wait();
    expect(onWhatsAppWait).toHaveBeenCalledOnce();
    f.retire("admin");
    await expect(login!.start(false)).rejects.toThrow();
    await expect(login!.wait()).rejects.toThrow();
    expect(() => login!.captureLogout()).toThrow();
    expect(onWhatsAppStart).toHaveBeenCalledOnce();
    expect(onWhatsAppWait).toHaveBeenCalledOnce();
  });

  it("offers the login to WhatsApp alone", async () => {
    const f = await fixture();
    expect(f.contexts[0]!.login).toBeUndefined();
  });

  it("asks before an action, and drops an answer that comes after a reconnect", async () => {
    TestBed.configureTestingModule({ providers: [provideUiDialogs()] });
    const f = await fixture();
    const answers: ((confirmed: boolean) => void)[] = [];
    const ask = vi
      .spyOn(TestBed.inject(DialogService), "confirm")
      .mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
    const prompt = { title: "Log out?", message: "Example", confirmLabel: "Log out", danger: true };
    for (const answer of [true, false]) {
      const asked = f.contexts[0]!.confirm!(prompt);
      answers.shift()!(answer);
      await expect(asked).resolves.toBe(answer);
    }
    expect(ask).toHaveBeenLastCalledWith(expect.objectContaining(prompt));
    const late = f.contexts[0]!.confirm!(prompt);
    const signal = ask.mock.lastCall![0].signal!;
    expect(signal.aborted).toBe(false);
    f.reconnect();
    expect(signal.aborted).toBe(true);
    answers.shift()!(true);
    await expect(late).rejects.toThrow();
  });

  it("refreshes the channels until the view ends", async () => {
    const f = await fixture();
    await f.contexts[0]!.refresh(true);
    expect(f.channels.refresh).toHaveBeenCalledExactlyOnceWith(true);
    f.presentation.reset();
    await expect(f.contexts[0]!.refresh(false)).rejects.toThrow();
    expect(f.channels.refresh).toHaveBeenCalledOnce();
  });

  it("shows the generic form inside the view until its end", async () => {
    let stop: (() => void) | undefined;
    const f = await fixture({
      mount: (container, context) => {
        const place = container.appendChild(document.createElement("section"));
        stop = context.mountConfig(place);
      },
      props: { canAdmin: false },
      scopes: ["operator.read"],
    });
    await waitFor(() =>
      expect(f.slot.querySelector("section app-channel-config")?.textContent).not.toBe(""),
    );
    stop!();
    expect(f.slot.querySelector("app-channel-config")).toBeNull();
    f.contexts[0]!.mountConfig(f.containers[0]!);
    expect(f.slot.querySelector("app-channel-config")).not.toBeNull();
    f.presentation.reset();
    expect(f.containers[0]!.querySelector("app-channel-config")).toBeNull();
    expect(() => f.contexts[0]!.mountConfig(f.containers[0]!)).toThrow();
  });

  it("says that the settings could not be loaded", async () => {
    const f = await fixture({ loadFails: true });
    await waitFor(() =>
      expect(f.slot.querySelector("app-inline-alert")?.textContent?.trim()).toBeTruthy(),
    );
  });
});

describe("the details of a channel", () => {
  it("leave the settings to the plugin that brings its own", async () => {
    const detach = vi.fn();
    const attach = vi.fn((_channelId: string, container: HTMLElement) => {
      container.append("Synthetic settings");
      return detach;
    });
    const sync = vi.fn();
    const page = await renderChannels(
      createChannelsViewProps(null, null, {
        selectedChannel: "nostr",
        presentation: {
          details: { has: (channelId) => channelId === "nostr", attach, sync, reset: () => {} },
        },
      }),
    );
    const slot = required(page.root, "app-channel-settings-slot");
    expect(slot.textContent).toBe("Synthetic settings");
    expect(attach).toHaveBeenCalledExactlyOnceWith("nostr", slot);
    expect(page.root.querySelector("app-channel-config")).toBeNull();
    expect(page.root.querySelector("app-channel-detail-facts")).toBeNull();
    await page.update({ selectedChannel: "telegram" });
    expect(detach).toHaveBeenCalledOnce();
    expect(page.root.querySelector("app-channel-config")).not.toBeNull();
    page.destroy();
  });
});
