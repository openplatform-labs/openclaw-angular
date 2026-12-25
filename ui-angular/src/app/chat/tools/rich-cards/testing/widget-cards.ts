import type { Provider } from "@angular/core";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { ValueSignal } from "@ui/lib/board/provider-signals.ts";
import type { BoardProvider } from "@ui/lib/board/provider.ts";
import type { ToolPreview as ToolPreviewModel } from "@ui/lib/chat/tool-cards.ts";
import { createApplicationGateway } from "@ui/test-helpers/application-context-fixtures.ts";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { waitFor } from "../../cards/testing/settle";
import { ToolPreview } from "../widgets/tool-preview";
import type { WidgetCardOptions } from "../widgets/widget-card-types";
import { type MountedView, mountView } from "./mount-view";

export type CanvasUrlPreview = Extract<
  ToolPreviewModel,
  { kind: "canvas"; render: "url" }
>;

export const canvasPreview = {
  kind: "canvas",
  surface: "assistant_message",
  render: "url",
} as const;

/** A document that the gateway hosts. */
export function documentPreview(
  id: string,
  overrides: Partial<CanvasUrlPreview> = {},
): CanvasUrlPreview {
  return {
    ...canvasPreview,
    url: `/__openclaw__/canvas/documents/${id}/index.html`,
    sandbox: "scripts",
    ...overrides,
  };
}

export type MountedCard = MountedView & {
  readonly show: (preview: ToolPreviewModel | undefined, options?: WidgetCardOptions) => void;
};

export const withContext = (context: Partial<ApplicationContext> | null): Provider[] => [
  { provide: APPLICATION_CONTEXT, useValue: context },
];

/** A gateway that is connected and answers nothing. */
export function connectedGateway() {
  const fixture = createApplicationGateway();
  fixture.publish({
    ...fixture.gateway.snapshot,
    client: { request: vi.fn(() => new Promise(() => {})) } as unknown as GatewayBrowserClient,
    phase: "connected",
  });
  return fixture.gateway;
}

/** Without `providers` there is no application around the card. */
export function mountWidgetCard(
  preview: ToolPreviewModel | undefined,
  options?: WidgetCardOptions,
  providers: Provider[] = withContext(null),
): MountedCard {
  const view = mountView(ToolPreview, { preview, options, surface: "chat_message" }, { providers });
  return {
    ...view,
    show: (nextPreview, nextOptions) => view.set({ preview: nextPreview, options: nextOptions }),
  };
}

export const actionButton = (host: HTMLElement) =>
  host.querySelector<HTMLButtonElement>('button[aria-label="Widget actions"]');

export const menuItems = (host: HTMLElement) => [
  ...host.querySelectorAll<HTMLElement>('[role="menuitem"]'),
];

export async function openActions(host: HTMLElement): Promise<void> {
  actionButton(host)!.click();
  await waitFor(() => {
    if (menuItems(host).length === 0) {
      throw new Error("The menu is not open.");
    }
  });
}

export function boardProvider(overrides: Partial<BoardProvider> = {}) {
  const snapshot = new ValueSignal<{ widgets: { name: string }[] }>({ widgets: [] });
  const provider = {
    sessionKey: "agent:main:main",
    canPinWidgets: true,
    pinWidget: vi.fn(async () => undefined),
    snapshot$: snapshot,
    ...overrides,
  } as unknown as BoardProvider;
  return { provider, snapshot };
}

export const pinButton = (host: HTMLElement) =>
  host.querySelector<HTMLButtonElement>("[data-pin-widget]");

/** The page in a frame offers its port, and then has loaded. */
export function initializeWidgetFrame(frame: HTMLIFrameElement, loaded = false): MessageChannel {
  const channel = new MessageChannel();
  onTestFinished(() => {
    channel.port1.close();
    channel.port2.close();
  });
  window.dispatchEvent(
    new MessageEvent("message", {
      data: { type: "openclaw:widget-prompt-offer" },
      origin: "null",
      source: frame.contentWindow,
      ports: [channel.port2],
    }),
  );
  if (!loaded) {
    frame.dispatchEvent(new Event("load"));
  }
  return channel;
}
