import {
  ApplicationRef,
  createComponent,
  createEnvironmentInjector,
  EnvironmentInjector,
  type Provider,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { createBareContext } from "../../terminal/testing/bare-context";
import type { BrowserPanelInputs } from "../browser-panel";
import { type BrowserPanelComponentInputs, BrowserPanelHost } from "../browser-panel-host";

// Test support only.

export type BrowserCall = {
  readonly method: string;
  readonly path: string;
  readonly target?: string;
  readonly query?: Record<string, unknown>;
  readonly body?: Record<string, unknown>;
  readonly tabScope?: { readonly sessionKey: string; readonly referencedTabs?: readonly unknown[] };
};

export type BrowserAnswers = Record<string, (call: BrowserCall) => unknown>;

export const PAGE_URL = "https://example.test/page";
export const PAGE = { tabId: "page-tab", targetId: "raw-page", title: "Page", url: PAGE_URL };

/** A Gateway whose browser has one page, unless `answers` says otherwise. */
export function createBrowserGateway(answers: BrowserAnswers = {}) {
  const all: BrowserAnswers = {
    "/tabs": () => ({ running: true, tabs: [PAGE] }),
    "/screenshot": () => ({ path: "/shot.png", targetId: PAGE.targetId, url: PAGE_URL }),
    "/act": () => ({ result: { cssWidth: 100, cssHeight: 100, title: "Page", url: PAGE_URL } }),
    "/screencast": () => {
      throw new Error("Screencast unavailable");
    },
    ...answers,
  };
  const request = vi.fn(async (method: string, params?: unknown): Promise<unknown> => {
    if (method !== "browser.request") {
      throw new Error(`Unexpected Gateway method: ${method}`);
    }
    // SAFETY: the browser client sends nothing else with this method.
    const call = params as BrowserCall;
    return (await all[call.path]?.(call)) ?? { ok: true };
  });
  return {
    // SAFETY: the panel only asks, and reads the address of the Gateway.
    client: { request, gatewayUrl: "https://gateway.test" } as unknown as GatewayBrowserClient,
    request,
    answers: all,
    calls: (path: string) =>
      // SAFETY: as above.
      request.mock.calls
        .map(([, call]) => call as BrowserCall)
        .filter((call) => call.path === path),
  };
}

/** jsdom loads no pictures. */
export function stubPictures(): void {
  class LoadedImage extends EventTarget {
    naturalWidth = 100;
    naturalHeight = 100;
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    #src = "";
    get src() {
      return this.#src;
    }
    set src(value: string) {
      this.#src = value;
      queueMicrotask(() => {
        this.onload?.();
        this.dispatchEvent(new Event("load"));
      });
    }
    async decode(): Promise<void> {}
  }
  vi.stubGlobal("Image", LoadedImage);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: true, blob: async () => new Blob(["x"], { type: "image/png" }) })),
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
}

/** What a panel remembers in the browser, and how much room it takes. */
export function forgetPanels(): void {
  localStorage.clear();
  sessionStorage.clear();
  document.documentElement.removeAttribute("style");
}

export const settled = () => TestBed.inject(ApplicationRef).whenStable();

export function mountPanel(
  inputs: BrowserPanelInputs = {},
  options: {
    gateway?: ReturnType<typeof createBrowserGateway>;
    mounted?: BrowserPanelComponentInputs["mounted"];
    providers?: Provider[];
  } = {},
) {
  const gateway = options.gateway ?? createBrowserGateway();
  const environmentInjector = createEnvironmentInjector(
    [
      { provide: APPLICATION_CONTEXT, useFactory: () => createBareContext() },
      ...(options.providers ?? []),
    ],
    TestBed.inject(EnvironmentInjector),
  );
  const hostElement = document.body.appendChild(document.createElement("openclaw-browser-panel"));
  const component = createComponent(BrowserPanelHost, { environmentInjector, hostElement });
  const all = (next: BrowserPanelInputs) =>
    Object.create(
      { available: true, client: gateway.client },
      Object.getOwnPropertyDescriptors(next),
    ) as BrowserPanelInputs;
  component.setInput("inputs", all(inputs));
  component.setInput("mounted", options.mounted);
  TestBed.inject(ApplicationRef).attachView(component.hostView);
  let destroyed = false;
  const destroy = () => {
    if (!destroyed) {
      destroyed = true;
      component.destroy();
      environmentInjector.destroy();
      hostElement.remove();
    }
  };
  onTestFinished(destroy);
  const { panel } = component.instance;
  const find = (selector: string) => hostElement.querySelector<HTMLElement>(selector);
  return {
    panel,
    element: panel.element,
    gateway,
    destroy,
    find,
    setInputs: (next: BrowserPanelInputs) => component.setInput("inputs", all(next)),
    button(label: string): HTMLButtonElement {
      const found = [...hostElement.querySelectorAll("button")].find(
        (button) => (button.getAttribute("aria-label") ?? button.textContent.trim()) === label,
      );
      if (!found) {
        throw new Error(`Missing the button "${label}"`);
      }
      return found;
    },
    /** Waits for the picture of the page. */
    async page() {
      await vi.waitFor(() => expect(find(".bp-shot")).not.toBeNull());
      await settled();
    },
  };
}
