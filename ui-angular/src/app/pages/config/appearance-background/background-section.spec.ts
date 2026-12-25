import { TestBed } from "@angular/core/testing";
import {
  DEFAULT_BACKGROUND_PREFERENCE,
  USER_BACKGROUND_MAX_INPUT_BYTES,
  type BackgroundPreference,
} from "@openclaw/gateway-protocol/schema/background-preferences";
import type { UsersBackgroundResult } from "@openclaw/gateway-protocol/schema/users-background";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { createApplicationTheme } from "@ui/app/bootstrap-theme.ts";
import {
  rememberProfileAppearanceIdentity,
  resetProfileAppearancePrefs,
} from "@ui/app/server-prefs-profile.ts";
import { loadSettings, patchSettings } from "@ui/app/settings.ts";
import { createApplicationGateway } from "@ui/test-helpers/application-context-fixtures.ts";
import { createTestGatewayClient } from "@ui/test-helpers/gateway-client.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { SessionBackground } from "../../../shared/session-view/background/session-background";
import { flush, installToasts, waitForSettled } from "../../agents/state/testing/page-root";
import { completeConfigContext, publishConfigSource } from "../shell/testing/config-page-fixture";
import { BackgroundSection } from "./background-section";
import { By } from "@angular/platform-browser";

/**
 * Port of ui/src/pages/config/appearance-background.browser.test.tsx and
 * ui/src/pages/config/view-appearance-background.browser.test.tsx.
 */

const PROFILE = "background-demo";
const SAVED = { status: "ok", asset: null, preference: null } as const;
const NO_IDENTITY = { status: "no_durable_identity" } as const;
type Request = (
  method: string,
  params?: unknown,
  options?: { signal?: AbortSignal },
) => Promise<unknown>;

let toasts: ReturnType<typeof installToasts>;
const revokeObjectUrl = vi.fn<typeof URL.revokeObjectURL>();
let resizes: (() => void)[] = [];

beforeAll(async () => {
  await import("../../../shared/session-view/background/session-background-content");
});

beforeEach(() => {
  prepareJsdomForCarbon();
  localStorage.clear();
  toasts = installToasts();
  resizes = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(callback: () => void) {
        resizes.push(callback);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  revokeObjectUrl.mockReset();
  let urls = 0;
  Object.assign(URL, {
    createObjectURL: () => `blob:background-${(urls += 1)}`,
    revokeObjectURL: revokeObjectUrl,
  });
});

afterEach(() => {
  resetProfileAppearancePrefs();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function mount(preference: Partial<BackgroundPreference> = {}, request?: Request, write = true) {
  const gateway = createApplicationGateway();
  if (request) {
    const client: GatewayBrowserClient = createTestGatewayClient((method, params, options) =>
      request(method, params, options),
    );
    vi.spyOn(client, "connected", "get").mockReturnValue(true);
    rememberProfileAppearanceIdentity(gateway.gateway.connection.gatewayUrl, PROFILE);
    gateway.publish({
      ...gateway.gateway.snapshot,
      client,
      phase: "connected",
      selfUser: { id: PROFILE },
      // SAFETY: only the scopes are read.
      ...(write ? {} : { hello: { auth: { scopes: ["operator.read"] } } as never }),
    });
  }
  const settings = patchSettings({
    gatewayUrl: gateway.gateway.connection.gatewayUrl,
    themeMode: "dark",
    background: { ...DEFAULT_BACKGROUND_PREFERENCE, source: { kind: "theme" }, ...preference },
  });
  const theme = createApplicationTheme(settings, gateway.gateway);
  onTestFinished(() => theme.dispose());
  const context = completeConfigContext({
    gateway: gateway.gateway,
    runtimeConfig: { state: { connected: Boolean(request) }, canPatch: true },
    theme,
  });
  TestBed.configureTestingModule({
    providers: [{ provide: APPLICATION_CONTEXT, useValue: context }],
  });
  const page = document.createElement("div");
  page.className = "content";
  document.body.append(page);
  const fixture = TestBed.createComponent(BackgroundSection);
  const element: HTMLElement = fixture.nativeElement;
  page.append(element);
  onTestFinished(() => {
    fixture.destroy();
    page.remove();
  });
  flush();
  const find = <T extends Element = HTMLButtonElement>(selector: string): T => {
    const found = element.querySelector<T>(selector);
    if (!found) throw new Error(`Missing element: ${selector}`);
    return found;
  };
  const preview: SessionBackground = fixture.debugElement.query(
    By.directive(SessionBackground),
  ).componentInstance;
  return {
    context,
    destroy: () => fixture.destroy(),
    element,
    find,
    gateway,
    page,
    preview,
    range: find<HTMLInputElement>('input[type="range"]'),
    source: (kind: string) => find(`[data-background-source="${kind}"]`),
    mode: (kind: string) => find(`[data-test-id="background-presentation-${kind}"]`),
    row: (setting: string) => find<HTMLElement>(`[id="local.background.${setting}"]`),
    upload: find<HTMLElementTagNameMap["cds-button"]>("[data-background-upload]"),
    alert: () => element.querySelector('[role="alert"]')?.textContent?.trim(),
    status: () => element.querySelector('[role="status"]')?.textContent?.trim(),
    choose(file = new File(["image"], "background.png", { type: "image/png" })) {
      const input = find<HTMLInputElement>("[data-background-file]");
      Object.defineProperty(input, "files", { configurable: true, value: [file] });
      input.dispatchEvent(new Event("change", { bubbles: true }));
      flush();
    },
    nextProfile(id = "replacement-demo", name?: string) {
      gateway.publish({ ...gateway.gateway.snapshot, selfUser: { id, ...(name ? { name } : {}) } });
      flush();
    },
    changedElsewhere(keys?: string[]) {
      gateway.publishEvent({
        type: "event",
        event: "users.prefs.changed",
        payload: { keys: keys ?? ["ui.background"] },
      });
      flush();
    },
  };
}

const stored = () => ({ ...DEFAULT_BACKGROUND_PREFERENCE, ...loadSettings().background });

function pointer(target: Element, type: string, init: PointerEventInit = {}) {
  // jsdom has no PointerEvent with these members.
  const event = new MouseEvent(type, { button: 0, bubbles: true, ...init });
  Object.defineProperties(event, {
    pointerId: { value: init.pointerId ?? 1 },
    isPrimary: { value: init.isPrimary ?? true },
  });
  target.dispatchEvent(event);
  flush();
}

function key(target: Element, value: string) {
  target.dispatchEvent(new KeyboardEvent("keydown", { key: value, bubbles: true }));
  flush();
}

const fakeTimers = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
async function pass(milliseconds: number) {
  await vi.advanceTimersByTimeAsync(milliseconds);
  flush();
}

describe("choices", () => {
  it("keeps the source apart from where the picture is shown", () => {
    const { row, source } = mount();
    expect(source("theme").getAttribute("aria-pressed")).toBe("true");
    source("none").click();
    flush();
    expect(source("none").getAttribute("aria-pressed")).toBe("true");
    expect(stored()).toMatchObject({
      source: { kind: "none" },
      showOnNewSession: true,
      showInSessions: true,
    });
    source("theme").click();
    flush();
    row("showOnNewSession").click();
    flush();
    expect(stored()).toMatchObject({ showOnNewSession: false, showInSessions: true });
    row("showInSessions").click();
    flush();
    expect(stored()).toMatchObject({ showOnNewSession: false, showInSessions: false });
    expect(stored().source).toEqual({ kind: "theme" });
  });

  it("starts with Faded and changes the style without the other choices", () => {
    const { element, mode } = mount({ visibility: 0.7 });
    expect(mode("faded").getAttribute("aria-pressed")).toBe("true");
    expect(element.textContent).not.toContain("Edge-to-edge artwork");
    mode("full-bleed").click();
    flush();
    expect(mode("full-bleed").getAttribute("aria-pressed")).toBe("true");
    expect(element.textContent).toContain("Edge-to-edge artwork");
    expect(stored()).toMatchObject({
      presentation: "full-bleed",
      source: { kind: "theme" },
      visibility: 0.7,
    });
    mode("faded").click();
    flush();
    expect(stored().presentation).toBe("faded");
  });

  it("explains pages that are off apart from a visibility of zero", () => {
    const { element, range, row } = mount({ showOnNewSession: false, showInSessions: false });
    expect(element.textContent).toContain("Both pages are off");
    expect(range.disabled).toBe(false);
    row("showInSessions").click();
    range.value = "0";
    range.dispatchEvent(new Event("input", { bubbles: true }));
    flush();
    expect(stored().visibility).toBe(0);
    expect(element.textContent).toContain("At 0%, the artwork is hidden");
    expect(range.getAttribute("aria-valuetext")).toBe("0%");
  });

  it("turns the rest off without a picture and says that nothing is lost", () => {
    const { element, mode, range } = mount({
      source: { kind: "none" },
      presentation: "full-bleed",
    });
    expect(range.disabled).toBe(true);
    expect([mode("faded").disabled, mode("full-bleed").disabled]).toEqual([true, true]);
    expect(mode("full-bleed").getAttribute("aria-pressed")).toBe("true");
    const switches = [...element.querySelectorAll("cds-toggle")];
    expect(switches.map(({ disabled }) => disabled)).toEqual([true, true]);
    expect(element.textContent).toContain("without removing your saved image or choices");
  });

  it("keeps the plain choices without a profile and says where they are stored", () => {
    const { element, source, upload } = mount();
    expect([source("none").disabled, source("theme").disabled]).toEqual([false, false]);
    expect([source("custom").disabled, upload.disabled]).toEqual([true, true]);
    expect(element.textContent).toContain("Connect with a personal profile to upload an image.");
  });

  it("says that the profile may not be edited", async () => {
    const { element, source, upload } = mount({}, async () => SAVED, false);
    await waitForSettled(() =>
      expect(element.textContent).toContain("You need permission to edit your profile"),
    );
    expect([source("custom").disabled, upload.disabled]).toEqual([true, true]);
    expect(source("theme").disabled).toBe(false);
  });
});

describe("preview", () => {
  it("holds during a drag and ends 1.2 seconds after the release", async () => {
    const preference = {
      showOnNewSession: false,
      showInSessions: false,
      presentation: "full-bleed",
    } as const;
    const { element, page, preview, range } = mount(preference);
    fakeTimers();
    range.focus();
    pointer(range, "pointerdown");
    expect(preview.surface()).toBe("preview");
    expect(preview.presented()).toBe(true);
    expect(preview.preferenceOverride()).toMatchObject(preference);
    expect(element.hasAttribute("data-background-preview")).toBe(true);
    expect(page.hasAttribute("data-background-preview")).toBe(true);
    expect(element.style.getPropertyValue("--settings-background-preview-width")).toBe("0px");
    await pass(2500);
    expect(preview.presented()).toBe(true);
    pointer(range, "pointerup");
    await pass(1199);
    expect(preview.presented()).toBe(true);
    await pass(1);
    expect(preview.presented()).toBe(false);
    expect(element.hasAttribute("data-background-preview")).toBe(false);
    expect(page.hasAttribute("data-background-preview")).toBe(false);
    expect(element.style.getPropertyValue("--settings-background-preview-width")).toBe("");
    expect(document.activeElement).toBe(range);
  });

  it("shows changes by key, not the focus alone, and starts the short time again", async () => {
    const { preview, range } = mount();
    fakeTimers();
    range.focus();
    key(range, "Tab");
    expect(preview.presented()).toBe(false);
    key(range, "ArrowRight");
    expect(preview.presented()).toBe(true);
    await pass(1000);
    key(range, "End");
    await pass(1000);
    expect(preview.presented()).toBe(true);
    await pass(200);
    expect(preview.presented()).toBe(false);
  });

  it.each(["drag", "keyboard"])("opens again after Escape from a %s", (gesture) => {
    const { preview, range } = mount();
    if (gesture === "drag") pointer(range, "pointerdown");
    else key(range, "ArrowRight");
    key(range, "Escape");
    expect(preview.presented()).toBe(false);
    if (gesture === "drag") {
      range.dispatchEvent(new Event("input", { bubbles: true }));
      flush();
      expect(preview.presented()).toBe(false);
      pointer(range, "pointerup");
    }
    key(range, "ArrowLeft");
    expect(preview.presented()).toBe(true);
  });

  type View = ReturnType<typeof mount>;
  it.each([
    ["leaving the control", ({ range }) => range.blur()],
    ["leaving the window", () => window.dispatchEvent(new Event("blur"))],
    ["another window size", () => window.dispatchEvent(new Event("resize"))],
    ["a cancelled pointer", ({ range }) => pointer(range, "pointercancel")],
    ["a navigation", ({ context }) => publishConfigSource(context.router)],
    ["another profile", ({ nextProfile }) => nextProfile()],
    ["no picture", ({ source }) => source("none").click()],
    ["the end of the page", ({ destroy }) => destroy()],
  ] satisfies [string, (view: View) => void][])(
    "ends with %s and leaves nothing behind",
    async (_reason, end) => {
      const view = mount();
      const { element, page, preview, range } = view;
      fakeTimers();
      range.focus();
      key(range, "Home");
      expect(preview.presented()).toBe(true);
      end(view);
      expect(element.hasAttribute("data-background-preview")).toBe(false);
      expect(page.hasAttribute("data-background-preview")).toBe(false);
      await pass(1500);
      expect(page.hasAttribute("data-background-preview")).toBe(false);
    },
  );

  it("ends when the page gets another size", () => {
    const { page, range } = mount();
    key(range, "Home");
    resizes.forEach((notify) => notify());
    expect(page.hasAttribute("data-background-preview")).toBe(true);
    Object.defineProperty(page, "clientWidth", { value: 640 });
    resizes.forEach((notify) => notify());
    expect(page.hasAttribute("data-background-preview")).toBe(false);
  });

  it("follows the preference while the picture is off everywhere", () => {
    const { preview, range } = mount({
      showOnNewSession: false,
      showInSessions: false,
      visibility: 0,
    });
    pointer(range, "pointerdown");
    expect(preview.preferenceOverride()?.visibility).toBe(0);
    patchSettings({ background: { ...stored(), visibility: 0.8 } });
    flush();
    expect(preview.preferenceOverride()).toMatchObject({
      showOnNewSession: false,
      showInSessions: false,
      visibility: 0.8,
    });
    expect(range.getAttribute("aria-valuetext")).toBe("80%");
    expect(range.value).toBe("80");
    patchSettings({ background: { ...stored(), source: { kind: "none" } } });
    flush();
    expect(preview.presented()).toBe(false);
  });
});

const PREPARING = "Preparing your image…";
const UPDATE_FAILED = "There was a problem updating your background.";

describe("stored image", () => {
  it("stops for the page without a message while an upload is still running", async () => {
    const pending = Promise.withResolvers<UsersBackgroundResult>();
    const request = vi.fn<Request>(async (method) =>
      method === "users.background.upload" ? pending.promise : SAVED,
    );
    const { choose, destroy, status } = mount({}, request);
    choose();
    await waitForSettled(() => {
      expect(request.mock.calls.map(([method]) => method)).toContain("users.background.upload");
      expect(status()).toBe(PREPARING);
    });
    destroy();
    pending.reject(new Error("Too late"));
    await Promise.resolve();
    expect(toasts()).toHaveLength(0);
  });

  it("reports a refused upload once and keeps the controls for another one", async () => {
    const first = Promise.withResolvers<UsersBackgroundResult>();
    const second = Promise.withResolvers<UsersBackgroundResult>();
    let uploads = 0;
    let failing = false;
    const request = vi.fn<Request>(async (method) => {
      if (method === "users.background.upload") {
        return uploads++ === 0 ? first.promise : second.promise;
      }
      if (failing) throw new Error("Synthetic metadata failure after saving");
      return SAVED;
    });
    const { alert, changedElsewhere, choose, find, status, upload } = mount({}, request);
    const input = find<HTMLInputElement>("[data-background-file]");
    await waitForSettled(() => expect(upload.disabled).toBe(false));
    upload.focus();
    choose();
    await waitForSettled(() => {
      expect(uploads).toBe(1);
      expect(upload.disabled).toBe(true);
      expect(status()).toBe(PREPARING);
    });
    expect(find("[data-background-source='theme']").disabled).toBe(true);
    first.reject(new Error("Synthetic upload failure token=fakeValueForLocalRedactionOnly"));
    await waitForSettled(() => {
      expect(toasts()).toMatchObject([
        {
          severity: "error",
          message: UPDATE_FAILED,
          description: "Synthetic upload failure token=[redacted]",
        },
      ]);
      expect(alert()).toBeUndefined();
      expect(upload.disabled).toBe(false);
    });
    const reads = request.mock.calls.length;
    changedElsewhere();
    await waitForSettled(() => expect(request.mock.calls.length).toBeGreaterThan(reads));
    expect(toasts()).toHaveLength(1);
    choose();
    await waitForSettled(() => {
      expect(uploads).toBe(2);
      expect(toasts()).toHaveLength(0);
      expect(status()).toBe(PREPARING);
    });
    second.resolve(SAVED);
    await waitForSettled(() => {
      expect(status()).toBeUndefined();
      expect(alert()).toBeUndefined();
      expect(upload.disabled).toBe(false);
    });
    expect(find("[data-background-file]")).toBe(input);
    failing = true;
    changedElsewhere(["ui.theme"]);
    await Promise.resolve();
    expect(alert()).toBeUndefined();
    changedElsewhere();
    await waitForSettled(() => {
      expect(alert()).toBe("Synthetic metadata failure after saving");
      expect(toasts()).toHaveLength(0);
    });
  });

  it("gives the focus back to the button that a running change turned off", async () => {
    const pending = Promise.withResolvers<UsersBackgroundResult>();
    const { choose, upload } = mount({}, async (method) =>
      method === "users.background.upload" ? pending.promise : SAVED,
    );
    await waitForSettled(() => expect(upload.disabled).toBe(false));
    upload.tabIndex = -1;
    upload.focus();
    expect(document.activeElement).toBe(upload);
    choose();
    await waitForSettled(() => expect(upload.disabled).toBe(true));
    // What a browser does with a control that is turned off.
    upload.blur();
    pending.resolve(SAVED);
    await waitForSettled(() => {
      expect(upload.disabled).toBe(false);
      expect(document.activeElement).toBe(upload);
    });
  });

  it("gives up the upload of a former profile before it takes one of the next", async () => {
    const abandoned = Promise.withResolvers<UsersBackgroundResult>();
    let uploads = 0;
    const { alert, choose, nextProfile, status, upload } = mount({}, async (method) => {
      if (method === "users.background.upload" && ++uploads === 1) return abandoned.promise;
      return SAVED;
    });
    choose();
    await waitForSettled(() => expect(uploads).toBe(1));
    nextProfile();
    await waitForSettled(() => expect(upload.disabled).toBe(false));
    choose();
    await waitForSettled(() => {
      expect(uploads).toBe(2);
      expect(status()).toBeUndefined();
      expect(upload.disabled).toBe(false);
    });
    abandoned.reject(new Error("Retired upload failure"));
    await waitForSettled(() => expect(alert()).toBeUndefined());
    choose();
    await waitForSettled(() => expect(uploads).toBe(3));
    expect(toasts()).toHaveLength(0);
  });

  it("keeps the upload of the profile while what it stores is read again", async () => {
    const failed = Promise.withResolvers<UsersBackgroundResult>();
    const running = Promise.withResolvers<UsersBackgroundResult>();
    const metadata = Promise.withResolvers<UsersBackgroundResult>();
    let uploads = 0;
    let holding = false;
    const { choose, nextProfile, status, upload } = mount({}, async (method, _params, options) => {
      if (method === "users.background.upload") {
        return uploads++ === 0 ? failed.promise : running.promise;
      }
      return holding && options?.signal ? metadata.promise : SAVED;
    });
    choose();
    await waitForSettled(() => expect(uploads).toBe(1));
    failed.reject(new Error("Previous profile's upload failed"));
    await waitForSettled(() => expect(toasts()).toHaveLength(1));
    holding = true;
    nextProfile();
    await waitForSettled(() => expect(toasts()).toHaveLength(0));
    choose();
    await waitForSettled(() => expect(uploads).toBe(2));
    nextProfile("replacement-demo", "Updated display name");
    expect(upload.disabled).toBe(true);
    expect(status()).toBe(PREPARING);
    running.resolve(SAVED);
    await waitForSettled(() => {
      expect(status()).toBeUndefined();
      expect(upload.disabled).toBe(false);
    });
    metadata.resolve(SAVED);
  });

  it("refuses files that are no picture, empty or too large, until a valid one comes", async () => {
    const metadata = Promise.withResolvers<UsersBackgroundResult>();
    const completion = Promise.withResolvers<UsersBackgroundResult>();
    const request = vi.fn<Request>(async (method, _params, options) => {
      if (method === "users.background.get" && options?.signal) return metadata.promise;
      return method === "users.background.upload" ? completion.promise : SAVED;
    });
    const { alert, choose, status, upload } = mount({}, request);
    metadata.reject(new Error("Synthetic metadata failure before upload"));
    await waitForSettled(() => expect(alert()).toBe("Synthetic metadata failure before upload"));
    const large = new File(["x"], "large.png", { type: "image/png" });
    Object.defineProperty(large, "size", { value: USER_BACKGROUND_MAX_INPUT_BYTES + 1 });
    for (const file of [
      new File(["text"], "background.txt", { type: "text/plain" }),
      new File([], "empty.png", { type: "image/png" }),
      large,
    ]) {
      choose(file);
      expect(alert()).toBe("Choose a nonempty JPEG, PNG, or WebP image up to 8 MiB.");
      expect(upload.disabled).toBe(false);
    }
    expect(request.mock.calls.some(([method]) => method === "users.background.upload")).toBe(false);
    choose();
    await waitForSettled(() => {
      expect(status()).toBe(PREPARING);
      expect(alert()).toBeUndefined();
    });
    completion.resolve(SAVED);
    await waitForSettled(() => {
      expect(upload.disabled).toBe(false);
      expect(status()).toBeUndefined();
      expect(alert()).toBeUndefined();
    });
  });

  it.each([
    [NO_IDENTITY, SAVED, "Connect with a personal profile to add, replace, or remove"],
    [SAVED, { ...SAVED, status: "conflict" }, "Your background changed elsewhere."],
  ])("reports why nothing was stored: %o %o", async (current, result, description) => {
    const { choose, upload, alert } = mount({}, async (method, _params, options) => {
      if (method === "users.background.upload") return result;
      return options?.signal ? SAVED : current;
    });
    choose();
    await waitForSettled(() => {
      expect(toasts()).toMatchObject([{ severity: "error", message: UPDATE_FAILED }]);
      expect(toasts()[0]?.description).toContain(description);
      expect(alert()).toBeUndefined();
      expect(upload.disabled).toBe(false);
    });
  });

  it("forgets a failed read with the next choice and with the next profile", async () => {
    const first = Promise.withResolvers<UsersBackgroundResult>();
    const abandoned = Promise.withResolvers<UsersBackgroundResult>();
    let reads = 0;
    const { alert, nextProfile, range, source } = mount(
      { source: { kind: "custom", assetId: "metadata-old" } },
      async () => {
        reads += 1;
        return reads === 1 ? first.promise : reads === 2 ? abandoned.promise : SAVED;
      },
    );
    await waitForSettled(() => expect(reads).toBe(1));
    first.reject(new Error("Synthetic metadata failure"));
    await waitForSettled(() => expect(alert()).toBe("Synthetic metadata failure"));
    source("theme").click();
    await waitForSettled(() => {
      expect(reads).toBe(2);
      expect(alert()).toBeUndefined();
    });
    nextProfile();
    patchSettings({ background: { ...stored(), visibility: 0.8 } });
    await waitForSettled(() => {
      expect(reads).toBe(3);
      expect(range.getAttribute("aria-valuetext")).toBe("80%");
    });
    abandoned.reject(new Error("Retired metadata failure"));
    await waitForSettled(() => expect(alert()).toBeUndefined());
  });

  const ASSET = {
    assetId: "thumbnail-demo",
    width: 2,
    height: 2,
    mime: "image/jpeg",
    byteLength: 3,
  } as const;

  it("shows the picture again after a failure and lets go of it with the connection", async () => {
    const first = Promise.withResolvers<Response>();
    const abandoned = Promise.withResolvers<Response>();
    let images = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => {
      images += 1;
      if (images < 3) return images === 1 ? first.promise : abandoned.promise;
      return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg" } });
    });
    const { alert, changedElsewhere, element, gateway, source } = mount({}, async () => ({
      ...SAVED,
      asset: ASSET,
    }));
    const picture = () => source("custom").querySelector("img")?.getAttribute("src");
    await waitForSettled(() => expect(images).toBe(1));
    first.reject(new Error("Synthetic thumbnail failure"));
    await waitForSettled(() =>
      expect(alert()).toContain("Couldn’t load the background image preview"),
    );
    source("theme").click();
    await waitForSettled(() => expect(alert()).toBeUndefined());
    changedElsewhere();
    await waitForSettled(() => expect(images).toBe(2));
    changedElsewhere();
    await waitForSettled(() => expect(picture()).toMatch(/^blob:/u));
    const url = picture();
    abandoned.reject(new Error("Retired thumbnail failure"));
    await waitForSettled(() => {
      expect(alert()).toBeUndefined();
      expect(picture()).toBe(url);
    });
    gateway.publish({ ...gateway.gateway.snapshot, phase: "stopped", client: null });
    await waitForSettled(() => expect(element.querySelector("img")).toBeNull());
    expect(revokeObjectUrl).toHaveBeenCalledWith(url);
  });

  it("selects the stored picture, replaces and removes it with what is stored now", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg" } }),
    );
    const custom = { ...DEFAULT_BACKGROUND_PREFERENCE, source: { kind: "custom" } };
    let stored: object | null = ASSET;
    const request = vi.fn<Request>(async (method) => {
      if (method === "users.background.remove") stored = null;
      return { status: "ok", asset: stored, preference: stored ? custom : null };
    });
    const { element, find, source, upload } = mount({}, request);
    await waitForSettled(() => expect(upload.textContent?.trim()).toBe("Replace…"));
    source("custom").click();
    flush();
    expect(loadSettings().background?.source).toEqual({
      kind: "custom",
      assetId: "thumbnail-demo",
    });
    find("[data-background-remove]").click();
    await waitForSettled(() => {
      expect(element.querySelector("[data-background-remove]")).toBeNull();
      expect(upload.textContent?.trim()).toBe("Choose image…");
    });
    expect(request).toHaveBeenCalledWith(
      "users.background.remove",
      { expectedAssetId: "thumbnail-demo", expectedPreference: custom },
      undefined,
    );
    expect(toasts()).toHaveLength(0);
  });
});
