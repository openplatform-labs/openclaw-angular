import { Component, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import { ValueSignal } from "@ui/lib/board/provider-signals.ts";
import { closeSlot, openSlot } from "@ui/pages/chat/sidebar-layout.ts";
import { createMockBoardProvider } from "@ui/test-helpers/board-provider.ts";
import { PANE_PANEL_VIEWS, type PanePanelData } from "../../../pages/chat/panels/panel-views";
import { prepareJsdomForCarbon } from "../../carbon/testing/jsdom";
import { prepareJsdomForPopovers } from "../../floating/testing/popover-dom";
import { stubObservers } from "../../plugin-host/testing/observers";
import { BoardView } from "../view/board-view";
import { ChatBoardPanel } from "./chat-board-panel";
import { provideChatBoardPanel } from "./pane-board";

prepareJsdomForCarbon();
prepareJsdomForPopovers();
beforeEach(() => void stubObservers());
afterEach(() => vi.unstubAllGlobals());

type Source = NonNullable<PanePanelData["dashboard"]>;

const SESSION_KEY = "agent:main:main";
const CLOSED: Source["layout"] = { columns: [] } as unknown as Source["layout"];

function createSource(loaded = true, loadError: string | null = null) {
  const provider = createMockBoardProvider(SESSION_KEY);
  Object.assign(provider, {
    hasLoadedSnapshot: loaded,
    loadError$: new ValueSignal(loadError),
  });
  const owner = {
    boardView: null as Source["owner"]["boardView"],
    onFaceChange: vi.fn(),
    paneId: "left",
    selectBoardTab: vi.fn(),
    sessionKey: SESSION_KEY,
    visuallyPresented: true,
  };
  const source = {
    board: { provider, snapshot: provider.snapshot$.value, activeTabId: "main" },
    layout: openSlot(CLOSED, "dashboard"),
    owner,
    pageWidgetName: null,
    session: { sessionKey: SESSION_KEY, agentId: "main" },
  } as unknown as Source;
  return { owner, provider, source };
}

@Component({
  imports: [ChatBoardPanel],
  template: `
    @if (shown()) {
      <app-chat-board-panel [data]="data" />
    }
  `,
})
class Pane {
  readonly shown = signal(true);
  readonly source = signal<Source | null>(null);
  // SAFETY: the panel of the board reads only this member.
  readonly data = Object.defineProperty({}, "dashboard", {
    get: () => this.source(),
  }) as PanePanelData;
}

async function mount(source: Source) {
  const fixture = TestBed.createComponent(Pane);
  const pane = fixture.componentInstance;
  pane.source.set(source);
  await fixture.whenStable();
  const host: HTMLElement = fixture.nativeElement;
  return {
    fixture,
    host,
    pane,
    board: () => fixture.debugElement.query(By.directive(BoardView)).componentInstance as BoardView,
    element: () => host.querySelector("openclaw-board-view"),
    surface: () => host.querySelector<HTMLElement>(".board-session-surface")!,
  };
}

it("keeps the board while another panel or another pane is shown", async () => {
  const { source } = createSource();
  const { board, element, fixture, pane, surface } = await mount(source);
  const [first, view, session] = [element(), board(), board().session()];
  expect(view.active()).toBe(true);
  expect(surface().hidden).toBe(false);

  for (const away of [
    { ...source, layout: closeSlot(source.layout, "dashboard") },
    { ...source, owner: { ...source.owner, visuallyPresented: false } },
  ]) {
    pane.source.set({ ...away, session: { ...source.session } } as Source);
    await fixture.whenStable();
    expect(surface().hidden).toBe(true);
    expect(surface().inert).toBe(true);
    expect(element()).toBe(first);
    expect(view.active()).toBe(false);
    expect(view.session()).toBe(session);

    pane.source.set(source);
    await fixture.whenStable();
    expect(surface().hidden).toBe(false);
    expect(surface().inert).toBe(false);
    expect(element()).toBe(first);
    expect(view.active()).toBe(true);
    expect(view.session()).toBe(session);
  }
});

it("lets the pane reach the board, and forgets it afterwards", async () => {
  const { owner, source } = createSource();
  const { fixture, pane } = await mount(source);
  expect(owner.boardView?.isConnected).toBe(true);
  expect(owner.boardView?.snapshot?.sessionKey).toBe(SESSION_KEY);
  expect(owner.boardView?.session.sessionKey).toBe(SESSION_KEY);
  pane.shown.set(false);
  await fixture.whenStable();
  expect(owner.boardView).toBeNull();
});

it("shows the chosen tab as a choice of the dashboard", async () => {
  const { owner, source } = createSource();
  const { host } = await mount(source);
  const tab = [...host.querySelectorAll<HTMLElement>('[role="tab"]')].find((entry) =>
    entry.textContent?.includes("Research"),
  );
  tab!.click();
  expect(owner.onFaceChange).toHaveBeenCalledWith("left", SESSION_KEY, "dashboard");
  expect(owner.selectBoardTab).toHaveBeenCalledWith("research");
});

it("says why there is no board, but keeps one that was loaded", async () => {
  const failed = createSource(false, "Storage is away");
  const { fixture, host, pane } = await mount(failed.source);
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("Storage is away");
  expect(host.querySelector("openclaw-board-view")).toBeNull();

  pane.source.set(createSource(true, "Storage is away").source);
  await fixture.whenStable();
  expect(host.querySelector('[role="alert"]')).toBeNull();
  expect(host.querySelector("openclaw-board-view")).not.toBeNull();
});

it("is the view of the slot of the dashboard", () => {
  TestBed.configureTestingModule({ providers: [provideChatBoardPanel()] });
  const [source, ...others] = TestBed.inject(PANE_PANEL_VIEWS);
  expect(others).toEqual([]);
  expect(source!.slot).toBe("dashboard");
});
