import { ChangeDetectionStrategy, Component, signal } from "@angular/core";
import { TestBed, type ComponentFixture } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import type { SessionsSearchResult } from "@openclaw/gateway-protocol";
import type { SessionsListResult } from "@ui/api/types.ts";
import { createAgentSelectionCapability } from "@ui/app/agent-selection.ts";
import { createApplicationConfigCapability } from "@ui/app/config.ts";
import type { ApplicationContext, ApplicationGateway } from "@ui/app/context.ts";
import { createWebPushCapability } from "@ui/app/web-push.ts";
import type { CommandPaletteProperties } from "@ui/components/command-palette-state.ts";
import { createAgentIdentityCapability } from "@ui/lib/agents/identity.ts";
import { createAgentCapability } from "@ui/lib/agents/index.ts";
import { invalidateChatMetadataStore } from "@ui/lib/chat/chat-metadata-cache.ts";
import {
  clearCronInventory,
  receiveCronInventoryEvent,
} from "@ui/lib/cron/inventory-connection.ts";
import { modelCatalogEventInvalidation } from "@ui/lib/model-catalog-cache.ts";
import {
  createApplicationGateway,
  createApplicationGatewaySnapshot,
  normalizeApplicationContext,
} from "@ui/test-helpers/application-context-fixtures.ts";
import {
  createTestGatewayClient,
  type GatewayRequestHandler,
} from "@ui/test-helpers/gateway-client.ts";
import { installDialogPolyfill } from "@ui/test-helpers/modal-dialog.ts";
import { createStorageMock } from "@ui/test-helpers/storage.ts";
import { afterEach, beforeEach, expect, onTestFinished, vi } from "vitest";
import { ToastHostElement } from "../../../core/toasts/toast-host.element";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../../shared/carbon/testing/jsdom";
import { CommandPalette } from "../command-palette";
import { CommandPaletteElement } from "../command-palette.element";

// ui/src/components/command-palette.test-support.ts, which mounts the Solid element.

@Component({
  imports: [CommandPalette],
  template: `
    <openclaw-command-palette
      [desktopAvailable]="desktopAvailable()"
      [custodianAvailable]="custodianAvailable()"
      [onNavigate]="onNavigate()"
      [onSelectSession]="onSelectSession()"
      [onSlashCommand]="onSlashCommand()"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class TestPage {
  readonly desktopAvailable = signal(false);
  readonly custodianAvailable = signal(false);
  readonly onNavigate = signal<CommandPaletteProperties["onNavigate"]>(undefined);
  readonly onSelectSession = signal<CommandPaletteProperties["onSelectSession"]>(undefined);
  readonly onSlashCommand = signal<CommandPaletteProperties["onSlashCommand"]>(undefined);
}

/** The mounted palette, with the names that the tests of ui/src use for its element. */
export class PaletteHarness {
  readonly onNavigate = vi.fn<NonNullable<CommandPaletteProperties["onNavigate"]>>();
  private selectSession: CommandPaletteProperties["onSelectSession"] =
    vi.fn<NonNullable<CommandPaletteProperties["onSelectSession"]>>();
  private mounted!: CommandPaletteElement;
  private fixture: ComponentFixture<TestPage>;

  constructor(private context: ApplicationContext) {
    this.fixture = this.mount(context);
  }

  get element(): CommandPaletteElement {
    return this.mounted;
  }

  get onSelectSession(): CommandPaletteProperties["onSelectSession"] {
    return this.selectSession;
  }

  set onSelectSession(select) {
    this.selectSession = select;
    this.fixture.componentInstance.onSelectSession.set(select);
  }

  get updateComplete(): Promise<void> {
    return this.update();
  }

  get isOpen(): boolean {
    return this.element.isOpen;
  }

  get textContent(): string {
    return this.root.textContent ?? "";
  }

  /** Empty once the palette left the page, as Angular keeps the nodes of a removed element. */
  private get root(): ParentNode & Node {
    return this.element.isConnected ? this.element : document.createDocumentFragment();
  }

  set desktopAvailable(available: boolean) {
    this.fixture.componentInstance.desktopAvailable.set(available);
  }

  set custodianAvailable(available: boolean) {
    this.fixture.componentInstance.custodianAvailable.set(available);
  }

  set onSlashCommand(run: CommandPaletteProperties["onSlashCommand"]) {
    this.fixture.componentInstance.onSlashCommand.set(run);
  }

  readonly openPalette: CommandPaletteElement["openPalette"] = (input) =>
    this.element.openPalette(input);
  readonly togglePalette = () => this.element.togglePalette();
  readonly querySelector = <T extends Element = Element>(selector: string) =>
    this.root.querySelector<T>(selector);
  readonly querySelectorAll = <T extends Element = Element>(selector: string) =>
    this.root.querySelectorAll<T>(selector);

  readonly remove = () => {
    this.fixture.destroy();
    this.mounted.remove();
  };

  /** Another palette in its place. A context lasts as long as the app, so a new one needs it. */
  remount(context = this.context): void {
    this.context = context;
    TestBed.resetTestingModule();
    this.fixture = this.mount(context);
  }

  private mount(context: ApplicationContext): ComponentFixture<TestPage> {
    TestBed.configureTestingModule({
      providers: [{ provide: APPLICATION_CONTEXT, useValue: normalizeApplicationContext(context) }],
    });
    const fixture = TestBed.createComponent(TestPage);
    fixture.componentInstance.onNavigate.set(this.onNavigate);
    fixture.componentInstance.onSelectSession.set(this.selectSession);
    TestBed.tick();
    const element: unknown = fixture.debugElement.query(By.directive(CommandPalette)).nativeElement;
    if (!(element instanceof CommandPaletteElement)) {
      throw new Error("The palette has no element.");
    }
    this.mounted = element;
    return fixture;
  }

  private readonly update = () => render();
}

/** Lets promises that follow each other end, and shows what they changed. */
async function render(): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) {
    TestBed.tick();
    await Promise.resolve();
  }
  TestBed.tick();
}

/** Angular renders in a task of its own, which stands still between two steps of a fake clock. */
export async function passTime(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await render();
}

export function registerCommandPaletteTestHooks({ mockScroll = true } = {}) {
  let restoreDialogPolyfill: () => void;
  let scrollIntoViewDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    vi.stubGlobal("localStorage", createStorageMock());
    vi.useFakeTimers();
    prepareJsdomForCarbon();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(private readonly notify: IntersectionObserverCallback) {}
        observe(target: Element): void {
          // Everything is in view.
          const entry = { target, isIntersecting: true } as IntersectionObserverEntry;
          queueMicrotask(() => this.notify([entry], this as unknown as IntersectionObserver));
        }
        unobserve(): void {}
        disconnect(): void {}
      },
    );
    restoreDialogPolyfill = installDialogPolyfill();
    scrollIntoViewDescriptor = Object.getOwnPropertyDescriptor(Element.prototype, "scrollIntoView");
    if (mockScroll) {
      Object.defineProperty(Element.prototype, "scrollIntoView", {
        configurable: true,
        value: vi.fn(),
      });
    }
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    document.body.replaceChildren();
    restoreDialogPolyfill();
    if (scrollIntoViewDescriptor) {
      Object.defineProperty(Element.prototype, "scrollIntoView", scrollIntoViewDescriptor);
    } else {
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
}

export function createGateway(
  connected: boolean,
  options: { methods?: string[]; request?: GatewayRequestHandler } = {},
) {
  const request =
    options.request ??
    ((method: string) =>
      method === "sessions.search" ? { results: [], sessions: [] } : { models: [] });
  const client = createTestGatewayClient((...args) => {
    if (args[0] === "agent.identity.get") {
      return null;
    }
    if (args[0] === "environments.list") {
      return { environments: [], profiles: [] };
    }
    if (
      args[0] === "agents.list" &&
      args[1] &&
      typeof args[1] === "object" &&
      "includeSessionPlacement" in args[1] &&
      args[1].includeSessionPlacement === true
    ) {
      return { agents: [], sessionPlacement: {} };
    }
    return request(...args);
  });
  const { gateway, publish, publishEvent } = createApplicationGateway(
    createApplicationGatewaySnapshot({
      client,
      phase: connected ? "connected" : "reconnecting",
      hello: options.methods ? ({ features: { methods: options.methods } } as never) : null,
      assistantAgentId: "main",
      sessionKey: "main",
    }),
  );
  Object.assign(gateway, {
    connection: { gatewayUrl: "ws://localhost", token: "", bootstrapToken: "", password: "" },
    setSessionKey: () => undefined,
  });
  return {
    gateway,
    emit(this: void, event: string, payload: unknown = {}) {
      receiveCronInventoryEvent(client, { type: "event", event, payload });
      const invalidation = modelCatalogEventInvalidation({ event, payload });
      if (invalidation) {
        invalidateChatMetadataStore(client, undefined, undefined, invalidation);
      }
      publishEvent({ type: "event", event, payload });
    },
    setConnected(this: void, nextConnected: boolean) {
      if (!nextConnected) {
        clearCronInventory(client);
        invalidateChatMetadataStore(client);
      }
      publish({
        ...gateway.snapshot,
        phase: nextConnected ? "connected" : "reconnecting",
      });
    },
  };
}

export function createContext(
  gateway: ApplicationGateway,
  list: ApplicationContext["sessions"]["list"] = vi.fn(async () => null),
): ApplicationContext {
  const agents = createAgentCapability(gateway);
  agents.ensureList = async () => null;
  const agentSelection = createAgentSelectionCapability(gateway, agents);
  onTestFinished(() => {
    agentSelection.dispose();
    agents.dispose();
  });
  return {
    gateway,
    config: createApplicationConfigCapability({ resourceBasePath: "" }),
    agentSelection,
    agents,
    agentIdentity: createAgentIdentityCapability(gateway),
    sessions: {
      list: (options: Parameters<ApplicationContext["sessions"]["list"]>[0]) =>
        options?.archivedFilter === "archived" ? Promise.resolve(null) : list(options),
      state: { result: null },
      subscribe: () => () => undefined,
    },
  } as unknown as ApplicationContext;
}

export function liveSessionSearches(list: ApplicationContext["sessions"]["list"]) {
  return vi
    .mocked(list)
    .mock.calls.map(([options]) => options)
    .filter((options) => options?.archivedFilter !== "archived");
}

export function createSessionResult(key: string, displayName: string): SessionsListResult {
  return {
    ts: 1,
    path: "",
    count: 1,
    defaults: {},
    sessions: [{ key, kind: "direct", displayName, updatedAt: 1 }],
  } as SessionsListResult;
}

export function transcriptResult(
  roster: SessionsListResult,
  snippet: string,
): SessionsSearchResult {
  const sessionKey = roster.sessions[0]!.key;
  return {
    sessions: roster.sessions,
    results: [
      {
        sessionKey,
        sessionId: sessionKey.split(":").at(-1)!,
        messageId: "message",
        role: "assistant",
        timestamp: 1,
        score: 1,
        snippet,
      },
    ],
  };
}

export async function mountPalette(context = createContext(createGateway(true).gateway)) {
  const palette = new PaletteHarness(context);
  await palette.updateComplete;
  return {
    palette,
    query: palette.querySelector,
    queryAll: palette.querySelectorAll,
    /** The provider around the element, in the tests of ui/src. */
    provider: {
      append: (_: PaletteHarness) => palette.remount(),
      setContext: (next: ApplicationContext) => palette.remount(next),
    },
  };
}

export async function mountSearch(
  options: Parameters<typeof createGateway>[1] = {},
  list: ApplicationContext["sessions"]["list"] = vi.fn(async () => null),
) {
  const harness = createGateway(true, options);
  const context = createContext(harness.gateway, list);
  return { ...harness, context, ...(await mountPalette(context)) };
}

export function prepareDraftContext(context: ApplicationContext) {
  const connection = createApplicationGateway(context.gateway.snapshot);
  Object.assign(connection.gateway, {
    connectionRevision: 1,
    connection: context.gateway.connection,
    setSessionKey: context.gateway.setSessionKey,
  });
  const webPush = createWebPushCapability(connection.gateway);
  onTestFinished(() => webPush.dispose());
  Object.assign(context, {
    gateway: connection.gateway,
    webPush,
    navigate: vi.fn(),
    agentIdentity: {
      subscribe: () => () => {},
      ensure: vi.fn(async () => {}),
      get: () => undefined,
    },
  });
  Object.assign(context.agentSelection, { subscribe: () => () => {} });
  Object.assign(context.agents.state, { connected: true, client: context.gateway.snapshot.client });
  Object.assign(context.sessions, { list: vi.fn(async () => null) });
  return () => connection.publish(context.gateway.snapshot);
}

export async function enterQuery(palette: PaletteHarness, query: string) {
  await openPalette(palette);
  setInputValue(paletteInput(palette), query, true);
  await palette.updateComplete;
}

export async function openPalette(palette: PaletteHarness) {
  palette.openPalette();
  await palette.updateComplete;
}

export async function searchPalette(palette: PaletteHarness, query: string) {
  await enterQuery(palette, query);
  await settlePalette(palette);
}

export const paletteInput = (palette: PaletteHarness) =>
  palette.querySelector<HTMLTextAreaElement>(".cmd-palette__input")!;

export function setInputValue(input: HTMLTextAreaElement, value: string, composed = false) {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true, composed }));
}

export function pressKey(input: HTMLTextAreaElement, key: string, init: KeyboardEventInit = {}) {
  const event = new KeyboardEvent("keydown", { bubbles: true, key, ...init });
  input.dispatchEvent(event);
  return event;
}

export async function settlePalette(palette: PaletteHarness, ms = 200) {
  await passTime(ms);
  await palette.updateComplete;
}

export function expectPalettePromptMode(palette: PaletteHarness) {
  const searchPanel = palette.querySelector('[inert][aria-hidden="true"]');
  expect(searchPanel).not.toBeNull();
  const input = palette.querySelector<HTMLTextAreaElement>(".cmd-palette__input")!;
  expect(input.hasAttribute("aria-controls")).toBe(false);
  expect(input.hasAttribute("aria-activedescendant")).toBe(false);
  expect(input.closest("[inert]")).toBeNull();
  for (const searchElement of palette.querySelectorAll(
    ".cmd-palette__filters, .cmd-palette__results, .cmd-palette__source-error, .cmd-palette__no-results",
  )) {
    expect(searchElement.closest('[inert][aria-hidden="true"]')).toBe(searchPanel);
  }
}

export function findPaletteOption(palette: PaletteHarness, label: string, exact = false) {
  return [...palette.querySelectorAll<HTMLElement>('[role="option"]')].find((item) => {
    const text = item.textContent?.replace(/\s+/g, " ").trim();
    return exact ? text === label : text?.includes(label);
  });
}

/** Waits for something that needs real time, or timers that are not faked. */
export function waitForPalette<T>(assertion: () => T | Promise<T>): Promise<T> {
  return vi.waitFor(() => {
    TestBed.tick();
    return assertion();
  });
}

/** The toasts that the page shows. Stands for the app's toast host. */
export function installToastRecorder() {
  // jsdom has no popover API.
  Object.assign(HTMLElement.prototype, { showPopover: vi.fn(), hidePopover: vi.fn() });
  const host = new ToastHostElement();
  document.body.append(host);
  return {
    shown: () =>
      host.toasts.map(({ options: { message, placement, severity } }) => ({
        message,
        placement,
        severity,
      })),
    remove: () => {
      host.remove();
      Reflect.deleteProperty(HTMLElement.prototype, "showPopover");
      Reflect.deleteProperty(HTMLElement.prototype, "hidePopover");
    },
  };
}
