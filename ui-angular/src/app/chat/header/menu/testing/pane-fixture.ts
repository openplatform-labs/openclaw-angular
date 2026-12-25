import { ChangeDetectionStrategy, Component, input, signal, type Signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { onTestFinished, vi } from "vitest";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import type { ChatSessionFeatures } from "../../../../pages/chat/session-features";
import {
  createPaneDouble,
  type PaneDoubleInit,
  SELF,
} from "../../../../pages/chat/session-features/testing/pane-double";
import { sessionRow } from "../../../../pages/chat/live-events/testing/live-chat-fixture";
import { PANE_CORE } from "../../../contracts/pane-core";
import { PANE_PANELS, type PaneMobileHost } from "../../../contracts/pane-panels";
import { PaneViewOutlet } from "../../../side-panel/region/pane-view-outlet";
import { PaneHeader } from "../pane-header";
import { mobileHostDouble, settle } from "./header-fixture";

/** The header with a sheet that only draws the open page. Test support only. */
@Component({
  imports: [PaneHeader, PaneViewOutlet],
  template: `
    <app-pane-header [features]="features()" [slots]="{ peopleGrid, peoplePage, machinePage }" />
    @if (host()?.open && host()?.destination?.page; as page) {
      <div class="sheet" [attr.data-page]="page.key">
        <h2>{{ page.title }}</h2>
        <div class="sheet-actions"><ng-container [appPaneView]="page.actionsView" /></div>
        <div class="sheet-page"><ng-container [appPaneView]="page.view" /></div>
      </div>
    }
    <ng-template #peopleGrid let-people>
      <button
        class="people-grid"
        [attr.aria-expanded]="people.expanded"
        (click)="open(people, $event)"
      >
        {{ people.people.header.length }}
      </button>
    </ng-template>
    <ng-template #peoplePage let-people>
      <div class="people-page" [id]="people.controls">
        <button class="people-sharing" (click)="people.onOpenSharing()">Sharing</button>
      </div>
    </ng-template>
    <ng-template #machinePage let-machine>
      <div class="machine-page">
        {{ machine.machineName }}
        <button class="machine-move" (click)="machine.onPlacementMove?.()">Move</button>
        <button class="machine-stop" (click)="machine.onPlacementReclaim?.()">Stop</button>
      </div>
    </ng-template>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PaneTest {
  readonly features = input.required<ChatSessionFeatures>();
  readonly host = input.required<PaneMobileHost | undefined>();

  protected open(
    context: { onOpen(source: HTMLElement): void },
    { currentTarget }: MouseEvent,
  ): void {
    if (currentTarget instanceof HTMLElement) {
      context.onOpen(currentTarget);
    }
  }
}

export type PaneFixtureInit = PaneDoubleInit & {
  readonly phone?: boolean;
  readonly viewport?: Record<string, unknown>;
};

export async function mountPaneHeader(init: PaneFixtureInit = {}) {
  const { phone = false, viewport = {}, ...rest } = init;
  // The double uses the test bed already, so what it provides is only known after that.
  const provided: { context?: object; core?: object; panels?: object } = {};
  TestBed.configureTestingModule({
    providers: [
      { provide: APPLICATION_CONTEXT, useFactory: () => provided.context },
      { provide: PANE_CORE, useFactory: () => provided.core },
      { provide: PANE_PANELS, useFactory: () => provided.panels },
    ],
  });
  const pane = createPaneDouble({
    rows: [sessionRow({ key: "agent:main:task", label: "Task", sharingRole: "owner" })],
    sessionKey: "agent:main:task",
    methods: ["sessions.patch", "sessions.create", "sessions.assignOwner", "sessions.delete"],
    ...rest,
    handlers: {
      "users.list": () => ({ profiles: [] }),
      "sessions.patch": () => ({ ok: true, key: "agent:main:task", entry: {} }),
      ...rest.handlers,
    },
    snapshot: { selfUser: SELF, ...rest.snapshot },
  });
  await pane.listSessions();
  pane.mobile.set(phone);
  const setViewport = (patch: Record<string, unknown>) =>
    pane.inputs.viewport.set({ narrow: phone, mergedChrome: phone, ...viewport, ...patch });
  setViewport({});
  const sheet = mobileHostDouble();
  const host: Signal<PaneMobileHost | undefined> = sheet;
  const headerElement = { current: undefined as HTMLElement | undefined };
  const split = {
    onSplitDown: vi.fn(),
    onSplitRight: vi.fn(),
    onClosePane: vi.fn(),
  };
  const inputs = {
    ...pane.core.inputs,
    onSplitDown: signal(split.onSplitDown),
    onSplitRight: signal(split.onSplitRight),
    onClosePane: signal<((paneId: string) => void) | undefined>(undefined),
  };
  const core = {
    ...pane.core,
    inputs,
    registerHeaderElement: (element: HTMLElement) => {
      headerElement.current = element;
      return () => {
        headerElement.current = undefined;
      };
    },
  };
  const panels = {
    ...pane.panels,
    mobileHost: phone ? host : signal(undefined),
    onHeaderVersionsOpenChange: vi.fn(),
    setChatSidePanelOpen: vi.fn(),
    toggleConversationPanel: vi.fn(),
  };
  Object.assign(provided, { context: pane.context, core, panels });
  const fixture = TestBed.createComponent(PaneTest);
  const element = fixture.nativeElement as HTMLElement;
  document.body.append(element);
  onTestFinished(() => {
    fixture.destroy();
    element.remove();
  });
  const refresh = async () => {
    fixture.componentRef.setInput("host", panels.mobileHost());
    await settle(fixture);
  };
  fixture.componentRef.setInput("features", pane.features);
  await refresh();
  const need = <T extends HTMLElement>(selector: string, root: ParentNode = element): T => {
    const found = root.querySelector<T>(selector);
    if (!found) {
      throw new Error(`No ${selector}`);
    }
    return found;
  };
  const click = async (selector: string, root?: ParentNode) => {
    need(selector, root).click();
    await refresh();
  };
  const menu = async () => {
    const trigger = need(".chat-header-session-menu__trigger");
    if (trigger.getAttribute("aria-expanded") !== "true") {
      await click(".chat-header-session-menu__trigger");
    }
    return need(`#${trigger.getAttribute("aria-controls")}`, document);
  };
  const values = (root: ParentNode) =>
    [...root.querySelectorAll<HTMLElement>("[data-value]")].map((row) => row.dataset["value"]);
  return {
    pane,
    panels,
    core,
    split,
    inputs,
    setViewport,
    sheet,
    fixture,
    element,
    headerElement,
    run: vi.spyOn(pane.features.actions, "run"),
    refresh,
    need,
    click,
    menu,
    values,
    query: (selector: string) => element.querySelector<HTMLElement>(selector),
    /** Presses the row of the session menu, which opens when it is closed. */
    async choose(value: string) {
      const panel = await menu();
      if (!panel.querySelector(`[data-value="${value}"]`)) {
        throw new Error(`No ${value} among ${values(panel).join(", ")}`);
      }
      await click(`[data-value="${value}"]`, panel);
    },
    /** A button of the open page, by its text. */
    pageButton(label: string): HTMLButtonElement {
      const buttons = [...element.querySelectorAll<HTMLButtonElement>(".sheet-page button")];
      const found = buttons.find((button) => button.textContent?.trim() === label);
      if (!found) {
        throw new Error(
          `No "${label}" among ${buttons.map((button) => button.textContent?.trim()).join(", ")}`,
        );
      }
      return found;
    },
  };
}
