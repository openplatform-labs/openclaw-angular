import {
  ApplicationRef,
  createComponent,
  EnvironmentInjector,
  Injector,
  inputBinding,
  signal,
  type WritableSignal,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { CanvasDocumentViewResult } from "@openclaw/gateway-protocol";
import type { GatewayEventListener } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import type { CanvasWidgetViewProps } from "@ui/components/canvas-widget-view.types.ts";
import {
  bumpCanvasWidgetFrameConnectionGeneration,
  getCanvasWidgetFrameConnectionGeneration,
} from "@ui/lib/chat/canvas-widget-frame-generation.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { afterEach, beforeEach, expect, onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { prepareJsdomForCarbon } from "../../../../shared/carbon/testing/jsdom";
import { flush } from "../../cards/testing/settle";
import { type CanvasWidgetElement, CanvasWidgetView } from "../widgets/canvas/canvas-widget-view";

prepareJsdomForCarbon();

type WidgetClient = {
  request: ReturnType<typeof vi.fn<(...args: unknown[]) => Promise<unknown>>>;
};
type WidgetGatewaySnapshot = Omit<Partial<ApplicationGatewaySnapshot>, "client"> & {
  client: WidgetClient;
};
type WidgetInputs = {
  docId: string;
  sessionKey: string;
  messageTimestamp: number | undefined;
  title: string;
  preferredHeight: number | undefined;
  onHeightChange: CanvasWidgetViewProps["onHeightChange"];
  connectionGeneration: number;
  presentationActive: boolean;
  allowScripts: boolean;
  inputPreview: CanvasWidgetViewProps["inputPreview"];
};

/** The element of a widget, on which a test sets the inputs of the component. */
export type TestWidget = Omit<CanvasWidgetElement, "title" | "presentationActive"> &
  WidgetInputs & { readonly gateway: TestGateway };

type TestGateway = {
  readonly snapshot: WidgetGatewaySnapshot;
  connectionRevision: number;
  notify: () => void;
  readonly emit: GatewayEventListener;
  readonly eventListeners: Set<GatewayEventListener>;
};

export const documentView: CanvasDocumentViewResult = {
  html: "<p>Widget ready</p>",
  sandboxUrl: "/mcp-app-sandbox?frames=none",
  sandboxPort: 8444,
};
export let client: WidgetClient;

export async function settle(): Promise<void> {
  for (let round = 0; round < 10; round += 1) {
    flush();
    await Promise.resolve();
  }
  flush();
}

export function connection(
  view: TestWidget,
  phase: ApplicationGatewaySnapshot["phase"],
  patch: Partial<ApplicationGatewaySnapshot> = {},
): void {
  bumpCanvasWidgetFrameConnectionGeneration();
  Object.assign(view.gateway.snapshot, { phase }, patch);
  view.connectionGeneration = getCanvasWidgetFrameConnectionGeneration();
  view.gateway.notify();
}

export async function transition(
  view: TestWidget,
  phase: ApplicationGatewaySnapshot["phase"],
  patch?: Partial<ApplicationGatewaySnapshot>,
): Promise<void> {
  connection(view, phase, patch);
  await settle();
}

function createWidgetGateway(widgetClient: WidgetClient, operatorScopes?: string[]) {
  const eventListeners = new Set<GatewayEventListener>();
  const subscribers = new Set<() => void>();
  return {
    snapshot: {
      client: widgetClient,
      phase: "connected",
      hello: gatewayHelloForMethods(["canvas.document.view", "wake"], operatorScopes),
    } as WidgetGatewaySnapshot,
    connection: { gatewayUrl: "ws://gateway.example:8443" },
    connectionRevision: 0,
    eventListeners,
    notify: () => {
      for (const subscriber of [...subscribers]) {
        subscriber();
      }
    },
    emit: ((event) => {
      for (const listener of [...eventListeners]) {
        listener(event);
      }
    }) as GatewayEventListener,
    subscribeEvents: (listener: GatewayEventListener) => {
      eventListeners.add(listener);
      return () => {
        eventListeners.delete(listener);
      };
    },
    subscribe: (subscriber: () => void) => {
      subscribers.add(subscriber);
      return () => {
        subscribers.delete(subscriber);
      };
    },
  };
}

const widgets = new WeakMap<TestWidget, () => void>();
const widgetInputs = new WeakMap<TestWidget, Record<string, WritableSignal<unknown>>>();

/** Sets several inputs in one step. */
export function update(view: TestWidget, values: Partial<WidgetInputs>): void {
  for (const [name, value] of Object.entries(values)) {
    widgetInputs.get(view)![name]!.set(value);
  }
  flush();
}

/** Destroys the component of a widget, as a page does when its message goes away. */
export function remove(view: TestWidget): void {
  widgets.get(view)?.();
}

export function mount(
  widgetClient: WidgetClient = client,
  docId = "cv_inline",
  parent: Element | ShadowRoot = document.body,
  operatorScopes?: string[],
  initial: Partial<WidgetInputs> = {},
): TestWidget {
  const gateway = createWidgetGateway(widgetClient, operatorScopes);
  const context = {
    gateway,
    sessions: {
      subscribeMessages: async (key: string) => ({ key }),
      unsubscribeMessages: async () => undefined,
    },
  } as unknown as ApplicationContext;
  const inputs: { [Name in keyof WidgetInputs]: WritableSignal<WidgetInputs[Name]> } = {
    docId: signal(docId),
    sessionKey: signal("agent:main:widget-test"),
    messageTimestamp: signal<number | undefined>(Date.now()),
    title: signal(""),
    preferredHeight: signal<number | undefined>(undefined),
    onHeightChange: signal<WidgetInputs["onHeightChange"]>(undefined),
    connectionGeneration: signal(getCanvasWidgetFrameConnectionGeneration()),
    presentationActive: signal(true),
    allowScripts: signal(true),
    inputPreview: signal<WidgetInputs["inputPreview"]>(undefined),
  };
  for (const [name, value] of Object.entries(initial)) {
    (inputs[name as keyof WidgetInputs] as WritableSignal<unknown>).set(value);
  }
  const app = TestBed.inject(ApplicationRef);
  const component = createComponent(CanvasWidgetView, {
    environmentInjector: TestBed.inject(EnvironmentInjector),
    elementInjector: Injector.create({
      providers: [{ provide: APPLICATION_CONTEXT, useValue: context }],
    }),
    bindings: Object.entries(inputs).map(([name, value]) => inputBinding(name, value)),
  });
  const element = component.location.nativeElement as HTMLElement;
  const properties = Object.entries(inputs).map(([name, value]) => [
    name,
    {
      configurable: true,
      get: value as () => unknown,
      // The owner of the widget draws it again at once, so that the next line sees the change.
      set: (next: unknown) => {
        (value as WritableSignal<unknown>).set(next);
        flush();
      },
    },
  ]);
  const view = Object.defineProperties(element, {
    ...Object.fromEntries(properties),
    gateway: { value: gateway },
  }) as unknown as TestWidget;
  parent.append(element);
  app.attachView(component.hostView);
  const destroy = () => {
    widgets.delete(view);
    component.destroy();
    element.remove();
  };
  widgets.set(view, destroy);
  widgetInputs.set(view, inputs as unknown as Record<string, WritableSignal<unknown>>);
  onTestFinished(() => remove(view));
  flush();
  return view;
}

export async function frameFor(view: TestWidget): Promise<HTMLIFrameElement> {
  await vi.waitFor(
    () => {
      flush();
      expect(view.querySelector("iframe")).not.toBeNull();
    },
    { interval: 1 },
  );
  return view.querySelector("iframe")!;
}

export function message(
  frame: HTMLIFrameElement,
  data: unknown,
  ports: MessagePort[] = [],
  origin?: string,
  source: MessageEventSource | null = frame.contentWindow,
): void {
  window.dispatchEvent(
    new MessageEvent("message", {
      source,
      origin: origin ?? new URL(frame.src).origin,
      data,
      ports,
    }),
  );
}

export async function loaded(
  docId = "cv_inline",
  parent: Element | ShadowRoot = document.body,
): Promise<{ readonly view: TestWidget; readonly frame: HTMLIFrameElement }> {
  const view = mount(client, docId, parent);
  const frame = await frameFor(view);
  await settle();
  return { view, frame };
}

export function proxyReady(frame: HTMLIFrameElement): void {
  message(frame, {
    method: "ui/notifications/sandbox-proxy-ready",
    params: { sandboxUrl: frame.src },
  });
}

export function expectRead(widgetClient: WidgetClient, docId: string): void {
  expect(widgetClient.request).toHaveBeenLastCalledWith(
    "canvas.document.view",
    { docId },
    { timeoutMs: 30_000 },
  );
}

export const alert = (view: Element) => view.querySelector('[role="alert"]');
export const notice = (view: Element) => view.querySelector('[role="status"]')?.textContent?.trim();

export function expectRecovering(view: TestWidget): void {
  expect(alert(view)).toBeNull();
  expect(notice(view)).toContain("reconnects automatically");
}

export function commitWidget(view: TestWidget, sessionKey = view.sessionKey): void {
  view.gateway.emit({
    type: "event",
    event: "session.message",
    payload: { sessionKey, message: { role: "toolResult", toolName: "show_widget" } },
  } as Parameters<GatewayEventListener>[0]);
}

export function setupCanvasWidgetTests(): void {
  beforeEach(() => {
    client = { request: vi.fn().mockResolvedValue(documentView) };
  });
  afterEach(() => {
    document.body.replaceChildren();
    Reflect.deleteProperty(document, "activeElement");
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
}
