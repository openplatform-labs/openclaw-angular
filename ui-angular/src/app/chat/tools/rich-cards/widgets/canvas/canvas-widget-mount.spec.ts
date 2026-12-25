import { ChangeDetectionStrategy, Component, input, signal } from "@angular/core";
import { GatewayProtocolRequestError } from "@openclaw/gateway-client/browser";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { createSessionScopedOperations } from "@ui/lib/sessions/session-scoped-operations.ts";
import { createApplicationGateway } from "@ui/test-helpers/application-context-fixtures.ts";
import { gatewayHelloForMethods } from "@ui/test-helpers/gateway-methods.ts";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { TranscriptRowContext } from "../../../../transcript/engine/transcript-row-context";
import { flush } from "../../../cards/testing/settle";
import { mountView } from "../../testing/mount-view";
import { connectedGateway, withContext } from "../../testing/widget-cards";
import { CanvasWidgetMount } from "./canvas-widget-mount";
import type { CanvasWidgetElement } from "./canvas-widget-view";
import { WIDGET_ROW_REMOVAL } from "./widget-row-removal";

const properties = {
  docId: "cv_counter",
  sessionKey: "agent:main:dashboard:counter",
  messageTimestamp: 1_000,
  title: "Counter",
  preferredHeight: 240,
  allowScripts: true,
  connectionGeneration: 1,
};
const widget = (host: ParentNode) =>
  host.querySelector<CanvasWidgetElement>("openclaw-canvas-widget-view");
const context = (): Partial<ApplicationContext> => ({
  gateway: connectedGateway(),
  sessions: {
    subscribeMessages: async (key: string) => ({ key }),
    unsubscribeMessages: async () => undefined,
  } as unknown as ApplicationContext["sessions"],
});

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("Where a canvas widget stands", () => {
  it("updates a mounted widget and replaces it when its session or document changes", () => {
    const onElement = vi.fn();
    const { host, set, unmount } = mountView(
      CanvasWidgetMount,
      { ...properties, onElement },
      { providers: withContext(context()) },
    );
    const element = widget(host)!;
    expect(onElement).toHaveBeenLastCalledWith(element);

    const updated = {
      messageTimestamp: 2_000,
      title: "Updated counter",
      preferredHeight: 320,
      allowScripts: false,
      connectionGeneration: 2,
    };
    set(updated);
    expect(widget(host)).toBe(element);

    for (const changed of [{ sessionKey: "agent:main:other" }, { docId: "cv_other" }]) {
      const previous = widget(host)!;
      set(changed);
      expect(previous.isConnected).toBe(false);
      expect(widget(host)).not.toBe(previous);
      expect(onElement).toHaveBeenLastCalledWith(widget(host));
    }
    unmount();
    expect(widget(host)).toBeNull();
    expect(onElement).toHaveBeenLastCalledWith(undefined);
  });

  it("pauses a retained widget while its transcript is hidden and resumes the same element", () => {
    const presented = signal(true);
    const { host, set } = mountView(CanvasWidgetMount, properties, {
      providers: [
        ...withContext(context()),
        { provide: TranscriptRowContext, useValue: { presented, key: signal("row") } },
      ],
    });
    const element = widget(host)!;
    const active = () => element.presentationActive;
    expect(active()).toBe(true);
    presented.set(false);
    flush();
    expect(active()).toBe(false);
    set({ allowScripts: false, connectionGeneration: 2 });
    expect(active()).toBe(false);
    presented.set(true);
    flush();
    expect(widget(host)).toBe(element);
    expect(active()).toBe(true);
    expect(element.isConnected).toBe(true);
  });
});

@Component({
  selector: "app-test-rows",
  imports: [CanvasWidgetMount],
  template: `
    @for (row of rows(); track row) {
      <app-canvas-widget-mount
        docId="cv_parked"
        sessionKey="agent:main:shared-widget"
        title="Shared widget"
        [allowScripts]="false"
        [connectionGeneration]="0"
        [onElement]="onElement()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Rows {
  readonly rows = input<readonly string[]>([]);
  readonly onElement = input<(element: CanvasWidgetElement | undefined) => void>();
}

/** The owner of the rows announces the end of a row, as the transcript will. */
function rowRemoval() {
  const releases = new Set<() => void>();
  return {
    removeRows: () => releases.forEach((release) => release()),
    provider: {
      provide: WIDGET_ROW_REMOVAL,
      useValue: {
        onRemove: (release: () => void) => {
          releases.add(release);
          return () => releases.delete(release);
        },
      },
    },
  };
}

/** jsdom has no moveBefore(). Its frames load again, which these tests do not look at. */
function allowMoves(): void {
  Element.prototype.moveBefore = function (this: Element, node: Node, child: Node | null) {
    this.insertBefore(node, child);
  } as Element["moveBefore"];
  onTestFinished(() => {
    Reflect.deleteProperty(Element.prototype, "moveBefore");
  });
}

describe("A canvas widget that goes to another row", () => {
  it("starts again when atomic moves are unavailable", () => {
    expect(typeof Element.prototype.moveBefore).toBe("undefined");
    const { host, set } = mountView(
      Rows,
      { rows: ["live-tool-output"], onElement: undefined },
      { providers: withContext(context()) },
    );
    const original = widget(host)!;
    set({ rows: ["final-reply"] });
    expect(original.isConnected).toBe(false);
    expect(host.querySelectorAll("openclaw-canvas-widget-view")).toHaveLength(1);
    expect(widget(host)).not.toBe(original);
  });

  it.each(["commit", "retirement"])(
    "keeps a parked shared-reader widget subscribed until %s",
    async (outcome) => {
      allowMoves();
      const key = "agent:main:shared-widget";
      const subscriptions = new Set<string>();
      let committed = false;
      const documentView = {
        html: "<p>Committed widget</p>",
        sandboxUrl: "/mcp-app-sandbox?frames=none",
        sandboxPort: 8444,
      };
      const request = vi.fn(async (method: string, params?: Record<string, unknown>) => {
        if (method === "sessions.messages.subscribe") {
          subscriptions.add(String(params?.["subscriptionId"]));
          return { key };
        }
        if (method === "sessions.messages.unsubscribe") {
          subscriptions.delete(String(params?.["subscriptionId"]));
          return {};
        }
        if (method === "canvas.document.view") {
          if (committed) {
            return documentView;
          }
          throw new GatewayProtocolRequestError({
            code: "UNAVAILABLE",
            message: "Waiting for the widget result…",
            retryable: true,
            details: { type: "canvas_widget_pending" },
          });
        }
        throw new Error(`Unexpected request: ${method}`);
      });
      const client = { request } as unknown as GatewayBrowserClient;
      const gateway = createApplicationGateway();
      gateway.publish({
        ...gateway.gateway.snapshot,
        client,
        phase: "connected",
        hello: gatewayHelloForMethods(["canvas.document.view"], ["operator.sessions.read"]),
      });
      const scope = { client, epoch: 0 };
      const sessions = createSessionScopedOperations({
        gateway: gateway.gateway,
        connection: { capture: () => scope, isCurrent: (captured) => captured === scope },
        reconcileMutation: async () => ({ status: "stale" }),
      });
      onTestFinished(() => sessions.dispose());
      const paneSubscription = await sessions.subscribeMessages(key);
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const onElement = vi.fn();
      const removal = rowRemoval();
      const { host, set } = mountView(
        Rows,
        { rows: ["pending"], onElement },
        {
          providers: [
            ...withContext({
              gateway: gateway.gateway,
              sessions: sessions as unknown as ApplicationContext["sessions"],
            }),
            removal.provider,
          ],
        },
      );
      const element = widget(host)!;
      expect(onElement).toHaveBeenLastCalledWith(element);
      const later = async (time: number) => {
        await vi.advanceTimersByTimeAsync(time);
        flush();
        await vi.advanceTimersByTimeAsync(0);
        flush();
      };
      await later(0);
      expect(element.textContent).toContain("Waiting for the widget result");

      removal.removeRows();
      set({ rows: [] });
      expect(onElement).toHaveBeenLastCalledWith(undefined);
      expect(element.isConnected).toBe(true);
      expect(element.presentationActive).toBe(false);
      expect(host.contains(element)).toBe(false);
      await sessions.unsubscribeMessages(paneSubscription);
      expect(subscriptions.size).toBe(1);
      if (outcome === "retirement") {
        await later(1_001);
        expect(element.isConnected).toBe(false);
        await later(0);
        expect(subscriptions.size).toBe(0);
        return;
      }
      committed = true;
      gateway.publishEvent({
        type: "event",
        event: "session.message",
        payload: { sessionKey: key, message: { role: "toolResult", toolName: "show_widget" } },
      });
      await later(0);
      const views = () =>
        request.mock.calls.filter(([method]) => method === "canvas.document.view");
      expect(views()).toHaveLength(1);
      set({ rows: ["committed"] });
      expect(onElement.mock.calls).toEqual([[element], [undefined], [element]]);
      expect(widget(host)).toBe(element);
      await later(1_000);
      expect(element.documentHtml).toBe(documentView.html);
      expect(subscriptions.size).toBe(0);
      expect(element.querySelector("iframe")?.srcdoc).toBe(documentView.html);
      expect(views()).toHaveLength(2);
    },
  );
});
