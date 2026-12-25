import { Component, input, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { ApplicationContext } from "@ui/app/context.ts";
import { GatewayService } from "../../../core/gateway/gateway.service";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { FocusDocumentService } from "../../../shell/root/focus-document.service";
import { ReadinessService } from "../../../shell/root/readiness.service";
import { ToastHost } from "../../dialogs/toast-host";
import { BoardDocument } from "./board-document";
import { FocusDashboard } from "./focus-dashboard";

@Component({ selector: "openclaw-board-document", template: "{{ sessionKey() }}" })
class Document {
  readonly gatewaySnapshot = input<unknown>();
  readonly sessions = input<unknown>();
  readonly sessionKey = input<string>();
  readonly preparedSession = input<unknown>();
  readonly onDocumentClose = input<(() => void) | null>();
}

function mount(offersClose = true) {
  const dashboard = signal<unknown>({ kind: "loading" });
  const [close, invalidate] = [vi.fn(), vi.fn()];
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useValue: { sessions: {} } as ApplicationContext },
      { provide: GatewayService, useValue: { snapshot: signal(undefined) } },
      { provide: ReadinessService, useValue: { invalidate } },
      { provide: FocusDocumentService, useValue: { close, dashboard, offersClose } },
    ],
  });
  TestBed.overrideComponent(FocusDashboard, {
    remove: { imports: [BoardDocument, ToastHost] },
    add: { imports: [Document] },
  });
  TestBed.overrideComponent(FocusDashboard, {
    set: {
      template: `
        @if (session(); as session) {
          <openclaw-board-document
            [sessionKey]="session.sessionKey"
            [preparedSession]="session.preparedSession"
            [onDocumentClose]="close"
          />
        }
      `,
    },
  });
  const fixture = TestBed.createComponent(FocusDashboard);
  const document = () =>
    fixture.debugElement.children[0]?.componentInstance as Document | undefined;
  return { close, dashboard, document, fixture, invalidate };
}

it("waits for the session, and gives its board the agent that was found for it", async () => {
  const { close, dashboard, document, fixture, invalidate } = mount();
  await fixture.whenStable();
  expect(document()).toBeUndefined();
  expect(invalidate).toHaveBeenCalledOnce();

  dashboard.set({ kind: "session", data: { sessionKey: "global", agentId: "writer" } });
  await fixture.whenStable();
  expect(document()?.sessionKey()).toBe("global");
  expect(document()?.preparedSession()).toEqual({ sessionKey: "global", agentId: "writer" });
  document()?.onDocumentClose()?.();
  expect(close).toHaveBeenCalledOnce();

  dashboard.set({ kind: "not-found" });
  await fixture.whenStable();
  expect(document()).toBeUndefined();
  fixture.destroy();
  expect(invalidate).toHaveBeenCalledTimes(2);
});

it("has no button to close a window that it cannot close", async () => {
  const { dashboard, document, fixture } = mount(false);
  dashboard.set({ kind: "session", data: { sessionKey: "agent:main:main" } });
  await fixture.whenStable();
  expect(document()?.preparedSession()).toBeNull();
  expect(document()?.onDocumentClose()).toBeNull();
});
