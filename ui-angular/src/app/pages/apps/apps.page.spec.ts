import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { RouteLocation } from "@openclaw/uirouter";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { i18n } from "@ui/i18n/index.ts";
import { onTestFinished } from "vitest";
import { createGatewayFixture, gatewayHello } from "../../core/adapters/testing/gateway-fixture";
import { APPLICATION_GATEWAY } from "../../core/gateway/gateway.service";
import { CONTROL_UI_BASE_PATH } from "../../core/routing/base-path";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../shared/carbon/testing/jsdom";
import { ROUTE_PAGE } from "../../shell/outlet/route-page";
import { createNativeDevice } from "../device/testing/native-device";
import { AppsPage } from "./apps.page";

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

function mountApps(
  options: {
    search?: string;
    phase?: ApplicationGatewaySnapshot["phase"];
    gatewayUrl?: string;
    scopes?: string[];
    nativeDeviceSettings?: ApplicationContext["nativeDeviceSettings"];
  } = {},
) {
  const { gateway, publish } = createGatewayFixture({
    phase: options.phase ?? "connected",
    hello: gatewayHello([], options.scopes),
  });
  Object.assign(gateway, {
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
          navigate,
          overlays: { openDevicePairSetup },
          nativeDeviceSettings: options.nativeDeviceSettings ?? null,
        } as unknown as ApplicationContext,
      },
      { provide: ROUTE_PAGE, useValue: { location, connect: () => {} } },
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

it("says that it cannot open the app of an MCP server, and leads to the gallery", () => {
  const { host, gallery, go } = mountApps({ search: "?server=parts&tool=library" });
  expect(gallery()).toBeNull();
  const status = host.querySelector('[role="status"]')?.textContent;
  expect(status).toContain("Not available in this version");
  expect(status).toContain("opens an app of an MCP server");
  expect([...host.querySelectorAll("a")].map((link) => link.getAttribute("href"))).toEqual([
    "/apps",
    "/chat",
  ]);
  go("");
  expect(gallery()).not.toBeNull();
  go("?tool=library");
  expect(gallery()).not.toBeNull();
});

it("explains that link in the language of the page", async () => {
  await i18n.setLocale("de");
  onTestFinished(() => i18n.setLocale("en"));
  await i18n.prepareLocale();
  const { host } = mountApps({ search: "?server=parts&tool=library" });
  expect(host.querySelector('[role="status"]')?.textContent).toContain("App eines MCP-Servers");
});
