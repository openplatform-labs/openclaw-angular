import { ChangeDetectionStrategy, Component, signal, viewChildren } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import {
  type BackgroundPreference,
  selectBackgroundSource,
} from "@openclaw/gateway-protocol/schema/background-preferences";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext, ApplicationGatewaySnapshot } from "@ui/app/context.ts";
import {
  resetProfileAppearancePrefs,
  seedProfileAppearancePrefs,
} from "@ui/app/server-prefs-profile.ts";
import { backgroundImageOpacityLimit } from "@ui/components/session-background-contrast.ts";
import { readBackgroundImage } from "@ui/components/session-background-image.ts";
import { afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { SessionBackground } from "./session-background";
import type { SessionBackgroundSurface } from "./background-activation";
import {
  SessionBackgroundLayoutScope,
  SessionBackgroundTarget,
  type SessionBackgroundLayoutTarget,
} from "./session-background-layout";

/** Port of ui/src/components/session-background.test.ts. */

const PROFILE = "profile-a";

function fixture(kind: "custom" | "theme" | "none" = "custom", resourceBasePath = "/control") {
  // SAFETY: a background only reads these members.
  let snapshot = {
    client: {},
    phase: "connected",
    sessionKey: "main",
    hello: null,
    selfUser: { id: PROFILE },
  } as unknown as ApplicationGatewaySnapshot;
  const state = snapshot;
  const gatewayListeners = new Set<() => void>();
  const themeListeners = new Set<() => void>();
  const follow = (listeners: Set<() => void>) => (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const settings: { background: BackgroundPreference } = {
    background: selectBackgroundSource(kind === "custom" ? { kind, assetId: "asset-a" } : { kind }),
  };
  const context = {
    resourceBasePath,
    gateway: {
      connectionRevision: 0,
      connection: {
        gatewayUrl: `${location.origin.replace(/^http/u, "ws")}/ws`,
        token: "test-credential",
        password: "",
      },
      get snapshot() {
        return snapshot;
      },
      subscribe: follow(gatewayListeners),
    },
    theme: { settings, resolvedMode: "dark", subscribe: follow(themeListeners) },
  } as unknown as ApplicationContext;
  return {
    context,
    settings,
    state,
    publish(next: ApplicationGatewaySnapshot) {
      snapshot = next;
      gatewayListeners.forEach((listener) => listener());
    },
    notify: () => themeListeners.forEach((listener) => listener()),
  };
}

@Component({
  imports: [SessionBackground],
  template: `
    @if (mounted()) {
      <div class="new-session-page">
        <openclaw-session-background
          [context]="context()"
          [surface]="surface()"
          [presented]="presented()"
          [layoutTargets]="layoutTargets()"
        />
      </div>
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Page {
  readonly mounted = signal(true);
  readonly context = signal<ApplicationContext | undefined>(undefined);
  readonly surface = signal<SessionBackgroundSurface>("new-session");
  readonly presented = signal(true);
  readonly layoutTargets = signal<readonly SessionBackgroundLayoutTarget[] | undefined>(undefined);
}

function mountBackground(
  context: ApplicationContext | undefined,
  surface: SessionBackgroundSurface = "new-session",
) {
  const page = TestBed.createComponent(Page);
  page.componentInstance.context.set(context);
  page.componentInstance.surface.set(surface);
  const root = page.nativeElement as HTMLElement;
  // TestBed removes the page before it when that still has its id.
  root.removeAttribute("id");
  document.body.append(root);
  page.autoDetectChanges();
  const background = root.querySelector<HTMLElement>("openclaw-session-background")!;
  return {
    page,
    background,
    parent: background.parentElement!,
    set: page.componentInstance,
    remove() {
      page.componentInstance.mounted.set(false);
      page.detectChanges();
    },
  };
}

async function settled(): Promise<void> {
  await vi.dynamicImportSettled();
  await new Promise((resolve) => setTimeout(resolve));
  TestBed.tick();
}

const eventually = (check: () => void) =>
  vi.waitFor(async () => {
    await settled();
    check();
  });

const image = (background: HTMLElement) => background.querySelector("img");
const imageSrc = (background: HTMLElement) => image(background)?.getAttribute("src");
const themeImage = (background: HTMLElement) =>
  background.querySelector<HTMLElement>(".session-background__image--theme");
const fadeEnd = (background: HTMLElement) =>
  background.style.getPropertyValue("--session-background-fade-end");
const imageResponse = () =>
  new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg" } });
const readImage = (context: ApplicationContext, assetId = "asset-a") =>
  readBackgroundImage(context, assetId, {
    signal: new AbortController().signal,
    isCurrent: () => true,
  });
const hydrate = () =>
  seedProfileAppearancePrefs(`${location.origin.replace(/^http/u, "ws")}/ws`, PROFILE, {});

const createObjectUrl = vi.fn<typeof URL.createObjectURL>();
const revokeObjectUrl = vi.fn<typeof URL.revokeObjectURL>();
const getCanvasContext = vi.fn(() => null);
let inherited: ReturnType<typeof fixture>;

beforeAll(async () => {
  await import("./session-background-content");
});

beforeEach(() => {
  hydrate();
  inherited = fixture("none");
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useFactory: () => inherited.context }],
  });
  createObjectUrl.mockReset().mockReturnValue("blob:background-a");
  revokeObjectUrl.mockReset();
  getCanvasContext.mockClear();
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => imageResponse());
  Object.assign(URL, { createObjectURL: createObjectUrl, revokeObjectURL: revokeObjectUrl });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(getCanvasContext);
});

afterEach(() => {
  TestBed.resetTestingModule();
  document.body.replaceChildren();
  resetProfileAppearancePrefs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("keeps the fade centered on the composer after resizing and releases its observer", async () => {
  const observe = vi.fn();
  const disconnect = vi.fn();
  let resize = () => {};
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe = observe;
      disconnect = disconnect;
    },
  );
  const source = fixture("none");
  const { background, parent, set, remove } = mountBackground(source.context);
  const composer = document.createElement("div");
  const scroll = document.createElement("div");
  scroll.scrollTop = 30;
  parent.append(composer, scroll);
  set.layoutTargets.set([
    { kind: "composer", element: composer },
    { kind: "scroll", element: scroll },
  ]);
  vi.spyOn(background, "getBoundingClientRect").mockReturnValue(
    DOMRect.fromRect({ y: 20, height: 1000 }),
  );
  const composerRect = vi.spyOn(composer, "getBoundingClientRect");
  composerRect.mockReturnValue(DOMRect.fromRect({ y: 100, height: 40 }));
  source.settings.background = selectBackgroundSource({ kind: "theme" });
  source.notify();
  await eventually(() => expect(fadeEnd(background)).toBe("130px"));
  expect(observe).toHaveBeenCalledWith(composer);
  composerRect.mockReturnValue(DOMRect.fromRect({ y: 150, height: 60 }));
  resize();
  expect(fadeEnd(background)).toBe("190px");
  disconnect.mockClear();
  remove();
  expect(disconnect).toHaveBeenCalledOnce();
});

@Component({
  imports: [SessionBackground, SessionBackgroundLayoutScope, SessionBackgroundTarget],
  template: `
    <div appSessionBackgroundLayout class="new-session-page">
      <div data-top="800"></div>
      <openclaw-session-background surface="new-session" [context]="context" />
      <div appSessionBackgroundLayout>
        <div data-top="50" appSessionBackgroundTarget="composer"></div>
      </div>
      @if (firstVisible()) {
        <div data-top="200" appSessionBackgroundTarget="composer"></div>
      }
      <div data-top="300" appSessionBackgroundTarget="composer"></div>
    </div>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ComposerPage {
  readonly context = fixture("theme").context;
  readonly firstVisible = signal(true);
  readonly targets = viewChildren(SessionBackgroundTarget);
}

it("uses registered composers in DOM order and releases a removed draft target", async () => {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement,
  ) {
    return DOMRect.fromRect({ y: Number(this.dataset["top"] ?? 0), height: 100 });
  });
  const page = TestBed.createComponent(ComposerPage);
  const root = page.nativeElement as HTMLElement;
  document.body.append(root);
  page.autoDetectChanges();
  const background = root.querySelector<HTMLElement>("openclaw-session-background")!;
  await eventually(() => expect(fadeEnd(background)).toBe("250px"));
  page.componentInstance.firstVisible.set(false);
  await eventually(() => expect(fadeEnd(background)).toBe("350px"));
  page.componentInstance.firstVisible.set(true);
  await eventually(() => expect(fadeEnd(background)).toBe("250px"));
});

it("tracks replaced theme owners without recreating the lazy background slot", async () => {
  const source = fixture("none");
  const { page, background: slot, set } = mountBackground(undefined);
  const slotNow = () => (page.nativeElement as HTMLElement).querySelector("openclaw-session-background");
  expect(slot.hidden).toBe(true);
  expect(slot.getAttribute("aria-hidden")).toBe("true");

  set.context.set(source.context);
  await settled();
  source.settings.background = selectBackgroundSource({ kind: "theme" });
  source.notify();
  await eventually(() => {
    expect(slotNow()).toBe(slot);
    expect(slot.hidden).toBe(false);
    expect(themeImage(slot)).not.toBeNull();
  });

  source.settings.background = selectBackgroundSource({ kind: "none" });
  source.notify();
  await eventually(() => expect(slot.hidden).toBe(true));
  source.settings.background = selectBackgroundSource({ kind: "theme" });
  source.notify();
  await eventually(() => expect(slot.hidden).toBe(false));

  const replacement = fixture("none");
  set.context.set(replacement.context);
  await eventually(() => expect(slot.hidden).toBe(true));
  source.notify();
  await settled();
  expect(slot.hidden).toBe(true);
  replacement.settings.background = selectBackgroundSource({ kind: "theme" });
  replacement.notify();
  await eventually(() => expect(slot.hidden).toBe(false));
  expect(slotNow()).toBe(slot);
});

it("inherits provider preferences and subscriptions until an explicit context overrides them", async () => {
  inherited = fixture();
  const { background, set } = mountBackground(undefined);
  await eventually(() => expect(imageSrc(background)).toBe("blob:background-a"));
  inherited.settings.background = selectBackgroundSource({ kind: "theme" });
  inherited.notify();
  await eventually(() => expect(themeImage(background)).not.toBeNull());
  expect(revokeObjectUrl).toHaveBeenCalledWith("blob:background-a");

  set.context.set(fixture("none").context);
  await eventually(() =>
    expect(background.querySelector(".session-background__image")).toBeNull(),
  );
  inherited.settings.background = selectBackgroundSource({ kind: "custom", assetId: "asset-b" });
  inherited.notify();
  await settled();
  expect(background.querySelector(".session-background__image")).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("does not read custom bytes or render theme URLs when accessibility suppresses artwork", async () => {
  vi.stubGlobal("matchMedia", () => ({
    matches: true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  const { context, settings, notify } = fixture();
  const { background } = mountBackground(context);
  await settled();
  expect(background.getAttribute("data-presentation")).toBe("faded");
  expect(fetch).not.toHaveBeenCalled();
  expect(createObjectUrl).not.toHaveBeenCalled();
  settings.background = selectBackgroundSource({ kind: "theme" });
  notify();
  await settled();
  expect(background.querySelector(".session-background__image")).toBeNull();
  expect(getCanvasContext).not.toHaveBeenCalled();
});

it("recomputes custom image contrast only when painted palette tokens change, not slider intent", async () => {
  const { context, settings, notify } = fixture();
  const { background } = mountBackground(context);
  await eventually(() => expect(getCanvasContext).toHaveBeenCalledTimes(1));
  settings.background = { ...settings.background, visibility: 0.8 };
  notify();
  await settled();
  expect(getCanvasContext).toHaveBeenCalledTimes(1);
  background.style.setProperty("--muted", "rgb(140 140 140)");
  notify();
  await settled();
  expect(getCanvasContext).toHaveBeenCalledTimes(2);
});

it.each(["same-origin", "remote", "development proxy"])(
  "reads authenticated uncached assets through the %s mount",
  async (route) => {
    const gatewayUrl =
      route === "same-origin"
        ? `${location.origin.replace(/^http/u, "ws")}/ws`
        : "wss://remote.example/control";
    const proxyPath = `/__openclaw_dev_gateway__/${encodeURIComponent(gatewayUrl)}`;
    const proxy = route === "development proxy";
    if (proxy) {
      vi.stubGlobal("OPENCLAW_UI_DEV_GATEWAY", { gatewayUrl, proxyPath });
    }
    const { context } = fixture("custom", proxy ? `${proxyPath}/control` : "/control");
    context.gateway.connection.gatewayUrl = gatewayUrl;
    const origin = route === "remote" ? "https://remote.example" : location.origin;
    const mount = route === "remote" ? "" : `${proxy ? proxyPath : ""}/control`;
    expect(await readImage(context)).toBe("blob:background-a");
    expect(fetch).toHaveBeenCalledWith(
      `${origin}${mount}/__openclaw__/users/background/asset-a`,
      expect.objectContaining({
        headers: { Authorization: "Bearer test-credential" },
        credentials: "include",
        cache: "no-store",
        redirect: "error",
      }),
    );
  },
);

it("does not request bytes before a profile is established or for a URL-shaped asset id", async () => {
  const { context, publish, state } = fixture();
  publish({ ...state, selfUser: null });
  await expect(readImage(context)).rejects.toMatchObject({ name: "AbortError" });
  publish(state);
  await expect(readImage(context, "https://external.invalid/a")).rejects.toMatchObject({
    name: "AbortError",
  });
  expect(fetch).not.toHaveBeenCalled();
});

it("discards a profile switch during response body reading", async () => {
  const { context, publish, state } = fixture();
  const body = Promise.withResolvers<Blob>();
  const response = imageResponse();
  const readBody = vi.spyOn(response, "blob").mockReturnValue(body.promise);
  vi.mocked(fetch).mockResolvedValue(response);
  const pending = readImage(context);
  const rejection = expect(pending).rejects.toMatchObject({ name: "AbortError" });
  await vi.waitFor(() => expect(readBody).toHaveBeenCalled());
  publish({ ...state, selfUser: { id: "profile-b" } });
  body.resolve(new Blob(["image"], { type: "image/jpeg" }));
  await rejection;
  expect(createObjectUrl).not.toHaveBeenCalled();
});

it("never retries an old credential after identity changed during a rejected fetch", async () => {
  const { context, publish, state } = fixture();
  context.gateway.connection.password = "fallback-credential";
  const deferred = Promise.withResolvers<Response>();
  vi.mocked(fetch).mockReturnValue(deferred.promise);
  const pending = readImage(context);
  const rejection = expect(pending).rejects.toMatchObject({ name: "AbortError" });
  publish({ ...state, selfUser: { id: "profile-b" } });
  deferred.resolve(new Response(null, { status: 401 }));
  await rejection;
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("revokes a mounted image immediately on logout and does not restore it on reconnect without identity", async () => {
  const { context, publish, state } = fixture();
  const { background, parent } = mountBackground(context);
  await eventually(() => expect(imageSrc(background)).toBe("blob:background-a"));
  await eventually(() => expect(background.hasAttribute("data-custom")).toBe(true));
  expect(parent.hasAttribute("data-background-custom")).toBe(true);
  publish({ ...state, selfUser: null, phase: "connecting" });
  expect(imageSrc(background)).toBeNull();
  expect(revokeObjectUrl).toHaveBeenCalledWith("blob:background-a");
  await settled();
  expect(image(background)).toBeNull();
  publish({ ...state, selfUser: null });
  await settled();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("retires the prior client even when the profile and gateway URL are unchanged", async () => {
  const { context, publish, state } = fixture();
  const { background } = mountBackground(context);
  await eventually(() => expect(image(background)).not.toBeNull());
  createObjectUrl.mockReturnValue("blob:background-new-client");
  publish({ ...state, client: {} as GatewayBrowserClient });
  expect(revokeObjectUrl).toHaveBeenCalledWith("blob:background-a");
  expect(imageSrc(background)).toBeNull();
  await eventually(() => expect(imageSrc(background)).toBe("blob:background-new-client"));
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("keeps a shared pane photo until its last owner leaves, including on profile retirement", async () => {
  const { context, publish, state } = fixture();
  const parked = mountBackground(context);
  await eventually(() => expect(imageSrc(parked.background)).toBe("blob:background-a"));
  parked.set.presented.set(false);
  await eventually(() => expect(image(parked.background)).toBeNull());
  const visible = mountBackground(context);
  await eventually(() => expect(imageSrc(visible.background)).toBe("blob:background-a"));
  expect(fetch).toHaveBeenCalledTimes(1);
  visible.remove();
  await settled();
  expect(revokeObjectUrl).not.toHaveBeenCalled();
  publish({ ...state, selfUser: null });
  expect(revokeObjectUrl).toHaveBeenCalledExactlyOnceWith("blob:background-a");
  parked.set.presented.set(true);
  await settled();
  expect(image(parked.background)).toBeNull();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("does not let an aborted disconnected pane publish a late image", async () => {
  const { context } = fixture();
  const deferred = Promise.withResolvers<Response>();
  vi.mocked(fetch).mockReturnValue(deferred.promise);
  const { remove } = mountBackground(context);
  await eventually(() => expect(fetch).toHaveBeenCalledOnce());
  remove();
  deferred.resolve(imageResponse());
  await settled();
  expect(createObjectUrl).not.toHaveBeenCalled();
});

it("does not read a picture again that the browser cannot show", async () => {
  const { context, notify } = fixture();
  const { background } = mountBackground(context);
  await eventually(() => expect(image(background)).not.toBeNull());
  image(background)!.dispatchEvent(new Event("error"));
  await settled();
  expect(image(background)).toBeNull();
  expect(revokeObjectUrl).toHaveBeenCalledWith("blob:background-a");
  notify();
  await settled();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("preserves the Beacon 7:1 contrast target at the brightest possible image pixel", () => {
  const surface = [12, 12, 12];
  const foreground = [180, 180, 180];
  const opacity = backgroundImageOpacityLimit(surface, [foreground], 7);
  const linear = (value: number) => {
    const channel = value / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  };
  const background = 12 * (1 - opacity) + 255 * opacity;
  expect((linear(180) + 0.05) / (linear(background) + 0.05)).toBeGreaterThanOrEqual(7);
  expect(opacity).toBeLessThan(backgroundImageOpacityLimit(surface, [foreground], 4.5));
});

it("caps equal-foreground palettes and preserves existing low contrast", () => {
  expect(backgroundImageOpacityLimit([128, 128, 128], [[128, 128, 128]])).toBeLessThanOrEqual(0.32);
  expect(backgroundImageOpacityLimit([20, 20, 20], [[70, 70, 70]])).toBe(0);
});

it("does not restore a private mirror before profile hydration, including unchanged values", async () => {
  resetProfileAppearancePrefs();
  const { context, notify } = fixture();
  const { background } = mountBackground(context);
  await settled();
  expect(fetch).not.toHaveBeenCalled();
  expect(background.hasAttribute("data-custom")).toBe(false);
  hydrate();
  notify();
  await eventually(() => expect(image(background)).not.toBeNull());
  resetProfileAppearancePrefs();
  notify();
  expect(imageSrc(background)).toBeNull();
  expect(revokeObjectUrl).toHaveBeenCalledWith("blob:background-a");
});

it.each([
  { artwork: "pre-dimmed plugin", plugin: true, visibility: 0.5, opacity: "1", dimmed: "0.5" },
  { artwork: "bundled", plugin: false, visibility: 1, opacity: "0.7", dimmed: "0.35" },
])(
  "paints $artwork Full bleed artwork beneath its overlay",
  async ({ plugin, visibility, opacity, dimmed }) => {
    const { context, settings, notify } = fixture();
    if (plugin) {
      document.documentElement.dataset["themeBackground"] = "plugin";
    }
    try {
      settings.background = {
        ...selectBackgroundSource({ kind: "theme" }),
        presentation: "full-bleed",
        visibility,
      };
      const { background } = mountBackground(context, "preview");
      await eventually(() => expect(themeImage(background)?.style.opacity).toBe(opacity));
      expect(background.getAttribute("data-presentation")).toBe("full-bleed");
      expect(background.getAttribute("data-surface")).toBe("preview");
      settings.background = { ...settings.background, visibility: visibility / 2 };
      notify();
      await eventually(() => expect(themeImage(background)?.style.opacity).toBe(dimmed));
    } finally {
      delete document.documentElement.dataset["themeBackground"];
    }
  },
);
