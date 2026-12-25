import type { Provider, Type } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ChannelsStatusSnapshot } from "@ui/api/types.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { type ChannelsState, createChannelCapability } from "@ui/lib/channels/index.ts";
import { CustodianSessionStore } from "@ui/pages/custodian/custodian-session-store.ts";
import { normalizeApplicationContext } from "@ui/test-helpers/application-context-fixtures.ts";
import { onTestFinished, vi, type Mock } from "vitest";
import { APPLICATION_GATEWAY, GatewayService } from "../../../../core/gateway/gateway.service";
import {
  APPLICATION_CONTEXT,
  APPLICATION_CONTEXT_OWNER,
} from "../../../../core/runtime/application-context.token";
import { flush } from "../../../agents/state/testing/page-root";
import { createCustodianContext } from "../../surface/testing/custodian-fixture";
import { CustodianPageContent } from "../custodian-page-content";

type ContextOptions = Parameters<typeof createCustodianContext>[2] & {
  channelsSnapshot?: ChannelsStatusSnapshot | null;
};

/** The conversation's application with messaging apps, as in custodian-page.test-harness.ts. */
export function createPageContext(
  request: Mock,
  methods: string[] = ["openclaw.chat"],
  options: ContextOptions = {},
) {
  const harness = createCustodianContext(request, methods, options);
  const listeners = new Set<(state: ChannelsState) => void>();
  const capability = createChannelCapability(harness.context.gateway);
  const state: ChannelsState = {
    ...capability.state,
    channelsSnapshot: options.channelsSnapshot ?? null,
  };
  capability.dispose();
  const publish = (patch: Partial<ChannelsState>) => {
    Object.assign(state, patch);
    listeners.forEach((listener) => listener(state));
  };
  const channels = {
    state,
    refresh: vi.fn(async () => publish({ channelsLoading: true })),
    subscribe: (listener: (state: ChannelsState) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  normalizeApplicationContext(
    Object.assign(harness.context, {
      acquireChannels: () => channels,
      agentIdentity: {
        get: () => null,
        entries: () => [],
        ensure: async () => undefined,
        invalidate: () => undefined,
        subscribe: () => () => undefined,
      },
      // Without a voice for reading aloud.
      runtimeConfig: {
        state: { configSnapshot: null, configLoading: false, lastError: null },
        ensureLoaded: async () => undefined,
        ensureDisplayLoaded: async () => undefined,
        subscribe: () => () => undefined,
      },
      overlays: {
        snapshot: { approvalQueue: [], approvalErrors: new Map(), updateRunning: false },
        subscribe: () => () => undefined,
      },
    }),
  );
  return {
    ...harness,
    channels,
    setChannelsConnected: (connected: boolean) =>
      publish({ connected, channelsLoading: false, channelsError: null }),
    setChannelsSnapshot: (channelsSnapshot: ChannelsStatusSnapshot | null) =>
      publish({ channelsSnapshot, channelsLoading: false, channelsError: null }),
    setChannelsError: (channelsError: string | null) =>
      publish({ channelsError, channelsLoading: false }),
  };
}

type Inputs = {
  store: CustodianSessionStore;
  onboarding: boolean;
  newAgentIntent: boolean;
  compact?: boolean;
};

export const pageProviders = (context: ApplicationContext): Provider[] => [
  { provide: APPLICATION_CONTEXT, useValue: context },
  { provide: APPLICATION_CONTEXT_OWNER, useValue: { context, setShell: () => undefined } },
  { provide: APPLICATION_GATEWAY, useValue: context.gateway },
  GatewayService,
];

/** Test support only. The page, or another component with its inputs, on screen. */
export async function mountPage(
  context: ApplicationContext,
  options: Partial<Inputs> = {},
  component: Type<unknown> = CustodianPageContent,
) {
  TestBed.resetTestingModule().configureTestingModule({ providers: pageProviders(context) });
  const fixture = TestBed.createComponent(component);
  const root: HTMLElement = fixture.nativeElement;
  document.body.append(root);
  let destroyed = false;
  const destroy = () => {
    if (!destroyed) {
      destroyed = true;
      fixture.destroy();
      root.remove();
    }
  };
  onTestFinished(destroy);
  const inputs: Inputs = {
    store: new CustodianSessionStore(),
    onboarding: true,
    newAgentIntent: false,
    ...options,
  };
  const page = {
    root,
    destroy,
    get store() {
      return inputs.store;
    },
    async set(next: Partial<Inputs>) {
      Object.assign(inputs, next);
      Object.entries(next).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
      await page.settle();
    },
    /** Lets answers and lazy parts arrive. */
    async settle() {
      for (let round = 0; round < 3; round += 1) {
        flush();
        await vi.dynamicImportSettled();
        await new Promise((resolve) => setTimeout(resolve));
      }
      flush();
    },
    find: <E extends HTMLElement = HTMLElement>(selector: string) =>
      root.querySelector<E>(selector),
    get<E extends HTMLElement = HTMLElement>(selector: string): E {
      const found = root.querySelector<E>(selector);
      if (!found) {
        throw new Error(`Nothing matches ${selector}`);
      }
      return found;
    },
    all: (selector: string) => [...root.querySelectorAll<HTMLElement>(selector)],
    text: (node: Element | null = root) => node?.textContent?.replaceAll(/\s+/gu, " ").trim() ?? "",
    /** By its name for assistive technology or, without one, its text. */
    button(name: string): HTMLButtonElement {
      const found = page
        .all("button, cds-button")
        .find((node) => (node.getAttribute("aria-label") ?? page.text(node)) === name);
      if (!found) {
        throw new Error(`No button ${name}`);
      }
      // SAFETY: Carbon's button has the same `disabled` and `click()`.
      return found as HTMLButtonElement;
    },
    async click(target: string | HTMLElement) {
      (typeof target === "string" ? page.get(target) : target).click();
      await page.settle();
    },
    async fill(selector: string, value: string) {
      const field = page.get<HTMLInputElement | HTMLTextAreaElement>(selector);
      field.value = value;
      field.dispatchEvent(new InputEvent("input", { bubbles: true }));
      await page.settle();
      return field;
    },
  };
  await page.set(inputs);
  return page;
}

export type CustodianTestPage = Awaited<ReturnType<typeof mountPage>>;
