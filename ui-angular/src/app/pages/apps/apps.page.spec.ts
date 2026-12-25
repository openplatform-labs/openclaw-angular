import { Component, input, signal, type Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { RouteLocation } from "@openclaw/uirouter";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { McpAppOpenDetail } from "@ui/components/mcp-app-launch.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { i18n } from "@ui/i18n/index.ts";
import { onTestFinished } from "vitest";
import {
  createGatewayFixture,
  gatewayClient,
  gatewayHello,
} from "../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../core/gateway/gateway.service";
import { CONTROL_UI_BASE_PATH } from "../../core/routing/base-path";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { MCP_APP_VIEW } from "../../shared/mcp-app";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { createNativeDevice } from "../device/testing/native-device";
import { APPS_CONVERSATION_LOADER, AppsPage } from "./apps.page";

const EXTERNAL_HREFS = [
  "https://apps.apple.com/app/openclaw-ai-that-does-things/id6780396132",
  "https://docs.openclaw.ai/platforms/ios",
  "https://play.google.com/store/apps/details?id=ai.openclaw.app",
  ...["android", "ios", "android"].map((os) => `https://docs.openclaw.ai/platforms/${os}`),
  "https://github.com/openclaw/openclaw/releases",
  "https://docs.openclaw.ai/platforms/macos",
  "https://github.com/openclaw/openclaw-windows-node/releases/latest",
  "https://docs.openclaw.ai/platforms/windows",
  "https://github.com/openclaw/openclaw/releases",
  "https://docs.openclaw.ai/platforms/linux",
  "https://chromewebstore.google.com/detail/openclaw/kcdjddhmeafeomebliikmbpblkmkfoig",
  "https://docs.openclaw.ai/tools/chrome-extension",
  ...[
    "clawhub.ai",
    "community.openclaw.ai/",
    "openclaw.ai/discord?from=openclaw-app-community",
    "docs.openclaw.ai",
  ].map((host) => `https://${host}`),
];

prepareJsdomForCarbon();
beforeEach(() => i18n.setLocale("en"));

/** Stands in for the conversation, which has the code of the whole chat. */
@Component({ selector: "app-test-conversation", template: "" })
class Conversation {
  readonly launch = input<McpAppOpenDetail>();
  readonly missingApp = input(false);
  readonly connectionRevision = input(0);
  readonly request = input<{ promise: Promise<void> }>();
}

const partsLibrary = {
  servers: [
    {
      serverName: "parts",
      label: "Parts library",
      entrypoints: [
        {
          title: "Library",
          toolName: "library",
          resourceUri: "ui://parts/library",
          entrypoint: { type: "global" },
        },
      ],
      settings: { readTool: "read-settings" },
    },
  ],
};

function mountApps(
  options: {
    discovered?: Promise<unknown>;
    load?: () => Promise<Type<unknown>>;
    preload?: () => Promise<void>;
    selectedId?: string;
    sessionKey?: string;
    search?: string;
    phase?: ApplicationGatewaySnapshot["phase"];
    gatewayUrl?: string;
    scopes?: string[];
    nativeDeviceSettings?: ApplicationContext["nativeDeviceSettings"];
  } = {},
) {
  const request = vi.fn(async (_method: string, _params: unknown) => {
    await options.discovered;
    return partsLibrary;
  });
  const load = vi.fn(options.load ?? (async () => Conversation));
  const preload = vi.fn(options.preload ?? (async () => undefined));
  const { gateway, publish } = createGatewayFixture({
    phase: options.phase ?? "connected",
    hello: gatewayHello(["mcp.app.discover"], options.scopes),
    client: gatewayClient(request),
    sessionKey: options.sessionKey ?? "agent:main:one",
  });
  Object.assign(gateway, {
    subscribeEvents: () => () => undefined,
    connection: { gatewayUrl: options.gatewayUrl ?? "ws://127.0.0.1:18789", token: "" },
  });
  const navigate = vi.fn();
  const openDevicePairSetup = vi.fn(async () => undefined);
  const location = signal<RouteLocation>({
    pathname: "/apps",
    search: options.search ?? "",
    hash: "",
  });
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_GATEWAY, useValue: gateway },
      { provide: CONTROL_UI_BASE_PATH, useValue: "" },
      {
        provide: APPLICATION_CONTEXT,
        // SAFETY: the page reads nothing else of the context.
        useValue: {
          basePath: "",
          gateway,
          navigate,
          agentSelection: {
            state: { selectedId: options.selectedId ?? "main" },
            subscribe: () => () => undefined,
          },
          sessions: { describe: async () => ({ session: { key: "agent:main:one" } }) },
          overlays: { openDevicePairSetup },
          nativeDeviceSettings: options.nativeDeviceSettings ?? null,
        } as unknown as ApplicationContext,
      },
      { provide: ROUTE_PAGE, useValue: { location, connect: () => {} } },
      { provide: APPS_CONVERSATION_LOADER, useValue: load },
      { provide: MCP_APP_VIEW, useValue: { preload } },
    ],
  });
  const fixture = TestBed.createComponent(AppsPage);
  fixture.componentRef.setInput("routeId", "apps");
  const host: HTMLElement = fixture.nativeElement;
  document.body.append(host);
  onTestFinished(() => host.remove());
  TestBed.tick();
  return {
    host,
    navigate,
    openDevicePairSetup,
    publish(patch: Partial<ApplicationGatewaySnapshot>) {
      publish(patch);
      TestBed.tick();
    },
    go(search: string) {
      location.set({ pathname: "/apps", search, hash: "" });
      TestBed.tick();
    },
    gallery: () => host.querySelector<HTMLElement>(".apps-page"),
    launch: () => host.querySelector<HTMLAnchorElement>("a[href^='openclaw:']"),
    pairHint: () => host.querySelector(".apps-pair-hint"),
    request,
    load,
    preload,
    bumpConnection() {
      Object.assign(gateway, { connectionRevision: gateway.connectionRevision + 1 });
      publish({});
      TestBed.tick();
    },
    text: (role: "status" | "alert") => host.querySelector(`[role="${role}"]`)?.textContent,
    conversation: (): Conversation | null =>
      fixture.debugElement.query((node) => node.nativeElement.localName === "app-test-conversation")
        ?.componentInstance ?? null,
  };
}

it("renders every external link in order with safe target and rel", () => {
  const anchors = [...mountApps().gallery()!.querySelectorAll<HTMLAnchorElement>("a[href]")];
  expect(anchors.map((anchor) => anchor.getAttribute("href"))).toEqual(EXTERNAL_HREFS);
  for (const anchor of anchors) {
    expect(anchor.getAttribute("target")).toBe("_blank");
    expect(anchor.getAttribute("rel")).toContain("noopener");
    expect(anchor.getAttribute("rel")).toContain("noreferrer");
  }
});

it("navigates to the in-app Plugins hub from the plugins card", () => {
  const { host, navigate } = mountApps();
  const buttons = [...host.querySelectorAll<HTMLButtonElement>("button.apps-card__cta")];
  expect(buttons.map((button) => button.textContent.trim())).toEqual(["Open plugins"]);
  buttons[0]?.click();
  expect(navigate).toHaveBeenCalledExactlyOnceWith("plugins");
});

it("lets one link of each card stand out, unless there is only the documentation", () => {
  const cards = [...mountApps().host.querySelectorAll(".apps-card")];
  const primary = cards.map(
    (card) => card.querySelector('[data-kind="primary"]')?.textContent.trim() ?? null,
  );
  expect(primary).toEqual([
    "App Store",
    "Google Play",
    null,
    null,
    "Download",
    "Download",
    "Download",
    "Chrome Web Store",
    "Open plugins",
  ]);
});

it("opens the connected Gateway in the Mac app without losing the download option", () => {
  const { launch, publish } = mountApps({ gatewayUrl: "wss://research.example:8443/assistant" });
  const link = launch();
  expect(link?.textContent.trim()).toBe("Open in Mac app");
  expect(link?.href).toBe(
    "openclaw://gateway/add?url=https%3A%2F%2Fresearch.example%3A8443%2Fassistant",
  );
  expect(link?.getAttribute("target")).toBeNull();
  const card = link?.closest(".apps-card");
  expect(card?.querySelector("h3")?.textContent).toBe("macOS");
  const download = card?.querySelector<HTMLElement>(
    "a[href='https://github.com/openclaw/openclaw/releases']",
  );
  expect(download?.textContent.trim()).toBe("Download");
  expect(download?.dataset["kind"]).toBe("tertiary");
  publish({ phase: "reconnecting", hello: null });
  expect(launch()).toBeNull();
});

it("does not offer the Mac app an address that it cannot open", () => {
  expect(mountApps().launch()).toBeNull();
});

it("offers device pairing from the phone section only when permitted", () => {
  const { openDevicePairSetup, pairHint, publish } = mountApps();
  expect(pairHint()?.textContent).toContain("Already have the app?");
  pairHint()?.querySelector("button")?.click();
  expect(openDevicePairSetup).toHaveBeenCalledOnce();
  publish({ hello: gatewayHello([], ["operator.read"]) });
  expect(pairHint()).toBeNull();
  publish({ hello: gatewayHello() });
  expect(pairHint()).not.toBeNull();
  publish({ phase: "reconnecting" });
  expect(pairHint()).toBeNull();
});

it("renders decorative lazy card art with a per-theme variant for every card", () => {
  const images = [...mountApps().host.querySelectorAll(".apps-card__art img")];
  expect(images.map((image) => ["alt", "loading"].map((name) => image.getAttribute(name)))).toEqual(
    Array.from({ length: 18 }, () => ["", "lazy"]),
  );
  const sources = (theme: string) =>
    images
      .filter((image) => image.classList.contains(`apps-card__art-img--${theme}`))
      .map((image) => image.getAttribute("src"));
  const light = sources("light");
  expect(light).toEqual(
    Array.from({ length: 9 }, () => expect.stringMatching(/^\/app-art\/[a-z-]+\.webp$/u)),
  );
  expect(sources("dark")).toEqual(light.map((src) => src?.replace(/\.webp$/u, "-dark.webp")));
});

it("sets up the Chrome extension in the OpenClaw app, and only there", async () => {
  expect(mountApps().host.querySelector(".apps-card__setup")).toBeNull();
  TestBed.resetTestingModule();
  const { capability } = createNativeDevice();
  const { host } = mountApps({ nativeDeviceSettings: capability });
  const setup = await vi.waitFor(() => {
    TestBed.tick();
    const element = host.querySelector("openclaw-native-chrome-setup");
    expect(element).not.toBeNull();
    return element!;
  });
  expect(setup.closest(".apps-card")?.querySelector("h3")?.textContent).toBe("Chrome extension");
});

it("names the page with one level-one heading", () => {
  const { host } = mountApps();
  expect([...host.querySelectorAll("h1")].map((heading) => heading.textContent.trim())).toEqual([
    "Apps",
  ]);
});

const drawn = (check: () => void) =>
  vi.waitFor(() => {
    TestBed.tick();
    check();
  });

it("loads the app view and the conversation beside the discovery, retries, and forgets a closed link", async () => {
  const downloads: PromiseWithResolvers<Type<unknown>>[] = [];
  const discovered = Promise.withResolvers<undefined>();
  const page = mountApps({
    discovered: discovered.promise,
    preload: () => Promise.reject(new Error("App view preload failed")),
    load: () => {
      const download = Promise.withResolvers<Type<unknown>>();
      downloads.push(download);
      return download.promise;
    },
  });
  expect(page.gallery()).not.toBeNull();
  expect(page.load).not.toHaveBeenCalled();
  expect(page.preload).not.toHaveBeenCalled();
  expect(page.request).not.toHaveBeenCalled();
  expect(page.host.classList.contains("mcp-app-workspace")).toBe(false);

  page.go("?server=parts&tool=library");
  expect(page.load).toHaveBeenCalledOnce();
  expect(page.preload).toHaveBeenCalledOnce();
  expect(page.host.classList.contains("mcp-app-workspace")).toBe(true);
  expect(page.host.querySelector(".hub-page-header")).toBeNull();
  await drawn(() => expect(page.request).toHaveBeenCalledOnce());
  expect(page.text("status")).toContain("Loading");
  expect(page.text("alert")).toBeUndefined();

  downloads[0]?.reject(new Error("Conversation download failed"));
  await drawn(() => expect(page.text("alert")).toContain("Conversation download failed"));
  const retry = page.host.querySelector("button");
  expect(retry?.textContent.trim()).toBe("Try again");
  retry?.click();
  TestBed.tick();
  expect(page.load).toHaveBeenCalledTimes(2);
  expect(page.text("status")).toContain("Loading");

  page.go("");
  expect(page.gallery()).not.toBeNull();
  downloads[1]?.reject(new Error("Retired conversation download"));
  await Promise.resolve();
  TestBed.tick();
  expect(page.text("alert")).toBeUndefined();

  page.go("?server=parts&tool=library");
  expect(page.load).toHaveBeenCalledTimes(3);
  downloads[2]?.resolve(Conversation);
  await drawn(() => expect(page.conversation()).not.toBeNull());
  expect(page.conversation()?.launch()).toBeUndefined();
  discovered.resolve(undefined);
  await drawn(() =>
    expect(page.conversation()?.launch()).toMatchObject({
      sessionKey: "agent:main:one",
      serverName: "parts",
      deepLink: "/",
      settings: false,
      quickAction: false,
    }),
  );
  const conversation = page.conversation();
  page.go("?server=parts&tool=library&path=/updated&quickAction=1");
  expect(page.conversation()).toBe(conversation);
  expect(conversation?.launch()).toMatchObject({ deepLink: "/updated", quickAction: true });
});

it("keeps the opened app through a new discovery, and opens it again on a new connection", async () => {
  const page = mountApps({ search: "?server=parts&tool=library" });
  await drawn(() => expect(page.conversation()?.launch()).toBeDefined());
  const launch = page.conversation()?.launch();
  page.publish({ offlineStable: true });
  expect(page.conversation()?.launch()).toBe(launch);
  page.bumpConnection();
  await drawn(() => expect(page.conversation()?.connectionRevision()).toBe(1));
  expect(page.conversation()?.launch()).not.toBe(launch);
});

it("opens the settings of an app only when the link asks for them", async () => {
  const page = mountApps({ search: "?server=parts&tool=read-settings" });
  await drawn(() => expect(page.conversation()).not.toBeNull());
  await drawn(() => expect(page.conversation()?.missingApp()).toBe(false));
  expect(page.conversation()?.launch()).toBeUndefined();
  page.go("?server=parts&tool=read-settings&settings=1");
  await drawn(() =>
    expect(page.conversation()?.launch()).toMatchObject({
      settings: true,
      entrypoint: { title: "Parts library", entrypoint: { type: "settings" } },
    }),
  );
});

it("does not suggest signing in when no session was available for the discovery", async () => {
  const page = mountApps({ search: "?plugin=issues&tool=show", sessionKey: "" });
  await drawn(() => expect(page.conversation()).not.toBeNull());
  expect(page.conversation()?.missingApp()).toBe(false);
  expect(page.request).not.toHaveBeenCalled();
});

it("offers sign-in recovery for a missing app but not for a bad link to an available one", async () => {
  const page = mountApps({ search: "?plugin=issues&tool=show" });
  await drawn(() => expect(page.conversation()?.missingApp()).toBe(true));
  expect(page.conversation()?.launch()).toBeUndefined();
  page.go("?server=parts&tool=unknown");
  await drawn(() => expect(page.conversation()?.missingApp()).toBe(false));
  expect(page.conversation()?.launch()).toBeUndefined();
});

it("discovers for the agent of the session while the selection is switching", async () => {
  const page = mountApps({
    search: "?server=parts&tool=library",
    selectedId: "claude",
    sessionKey: "agent:main:main",
  });
  await drawn(() =>
    expect(page.conversation()?.launch()).toMatchObject({
      sessionKey: "agent:main:main",
      agentId: "main",
      serverName: "parts",
    }),
  );
  expect(page.request).toHaveBeenCalledOnce();
  expect(page.request).toHaveBeenCalledWith("mcp.app.discover", {
    sessionKey: "agent:main:main",
    agentId: "main",
  });
});
