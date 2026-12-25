import { signal, type WritableSignal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { By } from "@angular/platform-browser";
import type { SidebarLayout } from "@ui/pages/chat/sidebar-layout.ts";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import type { SessionDetailsModel } from "../../../pages/chat/session-features";
import { PANE_CORE } from "../../contracts/pane-core";
import {
  PANE_PANELS,
  type PaneDetailsView,
  type PaneMobileHost,
} from "../../contracts/pane-panels";
import { ChatDetails } from "./chat-details";
import type { ChatDetailsGoalBinding } from "./chat-details-goal";
import { PaneDetails } from "./pane-details";
import { detailsProps, provideDetailsContext, stubAnimations } from "./testing/details-fixture";

function mountPane({ phone = false } = {}) {
  stubAnimations();
  const release = vi.fn();
  const core = {
    inputs: { subagentReader: signal(undefined) },
    mergedChrome: signal(phone),
    presented: signal(true),
    visuallyPresented: signal(true),
    requestSessionDetails: vi.fn(),
  };
  const panels = {
    layout: signal<SidebarLayout>({ columns: [] }),
    mobileHost: signal<PaneMobileHost | undefined>(undefined),
    registerDetails: vi.fn((_view: PaneDetailsView) => release),
  };
  provideDetailsContext(undefined, {}, [
    { provide: PANE_CORE, useValue: core },
    { provide: PANE_PANELS, useValue: panels },
  ]);
  // SAFETY: the members of the model that the binding reads.
  const model = {
    props: detailsProps({ environment: { onRequestUncommitted: vi.fn() } }),
    presentation: undefined,
    conversationMain: true,
    emptySidebar: true,
    contentPending: false,
    deferDiscovery: true,
    dockingLayout: undefined,
    pages: { people: undefined, sharing: undefined },
  } as unknown as SessionDetailsModel;
  const details: WritableSignal<SessionDetailsModel | null> = signal(model);
  const fixture = TestBed.createComponent(PaneDetails);
  document.body.append(fixture.nativeElement);
  onTestFinished(() => {
    fixture.destroy();
    fixture.nativeElement.remove();
  });
  fixture.componentRef.setInput("features", { details });
  fixture.detectChanges();
  return {
    core,
    panels,
    release,
    details,
    model,
    fixture,
    set(inputs: Record<string, unknown>) {
      Object.entries(inputs).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
      fixture.detectChanges();
    },
    view: () =>
      fixture.debugElement.query(By.directive(ChatDetails))?.componentInstance as
        ChatDetails | undefined,
    trigger: () => fixture.nativeElement.querySelector(".chat-details-toggle") as HTMLElement,
  };
}

describe("PaneDetails", () => {
  it("gives the panels the view while there are details, and takes it back", () => {
    const pane = mountPane();
    expect(pane.panels.registerDetails).toHaveBeenCalledOnce();
    expect(pane.release).not.toHaveBeenCalled();
    pane.details.set(null);
    pane.fixture.detectChanges();
    expect(pane.view()).toBeUndefined();
    expect(pane.release).toHaveBeenCalledOnce();
    pane.details.set(pane.model);
    pane.fixture.detectChanges();
    expect(pane.panels.registerDetails).toHaveBeenCalledTimes(2);
    pane.fixture.destroy();
    expect(pane.release).toHaveBeenCalledTimes(2);
  });

  it("adds what the header and the composer know to the facts of the session", () => {
    const pane = mountPane({ phone: true });
    const placement = { session: { key: "agent:main:details", kind: "direct" } };
    const onOpenMachine = vi.fn();
    const versions = { scopeKey: "scope" };
    const goal: ChatDetailsGoalBinding = { connected: true, canAct: true };
    const onScrollPortRef = vi.fn(() => () => undefined);
    pane.set({ context: { placement, onOpenMachine, versions }, goal, onScrollPortRef });
    const view = pane.view()!;
    expect(view.chat()?.environment).toMatchObject({ placement, onOpenMachine });
    expect(view.chat()?.environment?.onRequestUncommitted).toBe(
      pane.model.props.environment?.onRequestUncommitted,
    );
    expect(view.chat()?.onScrollPortRef).toBe(onScrollPortRef);
    expect(view.mobileBindings()?.versions).toBe(versions);
    expect(view.mobileBindings()?.goal).toBe(goal);
    pane.set({ context: undefined });
    expect(view.chat()?.environment?.placement).toBeUndefined();
    expect(view.chat()?.environment?.onOpenMachine).toBeUndefined();
  });

  it("reads the details of a restored session only when they are opened", () => {
    const pane = mountPane();
    expect(pane.core.requestSessionDetails).not.toHaveBeenCalled();
    pane.trigger().click();
    pane.fixture.detectChanges();
    expect(pane.core.requestSessionDetails).toHaveBeenCalled();
  });

  it("draws a glyph instead of words in the header of a computer", () => {
    const glyph = 'path[d="M13 7h8M13 17h8"]';
    expect(mountPane().trigger().querySelector(glyph)).not.toBeNull();
  });

  it("hides the native details when another panel covers the conversation", () => {
    const pane = mountPane();
    pane.details.set({ ...pane.model, presentation: "desktop" });
    pane.fixture.detectChanges();
    expect(pane.view()!.presentation()).toBe(true);
    pane.panels.layout.set({
      open: true,
      expanded: true,
      expandedSide: true,
      columns: [
        {
          id: "side-panel-column",
          side: "right",
          panels: [{ id: "files", slot: "workspace" }],
          activePanelId: "files",
          height: 360,
          width: 480,
        },
      ],
    });
    pane.fixture.detectChanges();
    expect(pane.view()!.presentation()).toBe(false);
    expect(pane.view()!.conversationVisible()).toBe(false);
  });
});
