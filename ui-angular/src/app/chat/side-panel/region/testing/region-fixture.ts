import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from "@angular/core";
import { TestBed } from "@angular/core/testing";
import type { PresentationBinding } from "@ui/lib/presentation.ts";
import { sidebarPanelDefinitions } from "@ui/pages/chat/chat-pane-embedded-panels.ts";
import type {
  SidebarPanelDefinition,
  SidebarRegionCallbacks,
} from "@ui/pages/chat/components/chat-sidebar-region-types.ts";
import type { LinkFaviconFetcher } from "@ui/pages/chat/link-favicon-cache.ts";
import { openSlot } from "@ui/pages/chat/sidebar-layout.ts";
import type { SidebarLayout, SidebarSlotId } from "@ui/pages/chat/sidebar-layout-types.ts";
import { createSidebarRegionCallbackMocks } from "@ui/test-helpers/sidebar-region-callbacks.ts";
import { onTestFinished, vi } from "vitest";
import type {
  PaneMobileHost,
  PanePanelDefinition,
  PaneRegionView,
  PaneView,
} from "../../../contracts";
import { REGISTER_PANEL_HOST } from "../panel-host";
import type { ConversationTab } from "../region-context";
import { SidebarRegionView } from "../sidebar-region-view";

/** Test support only. A panel whose content the test made. */
@Component({
  selector: "test-panel-content",
  template: "",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PanelContent {
  readonly content = input.required<HTMLElement>();
  readonly registers = input<HTMLElement>();

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const register = inject(REGISTER_PANEL_HOST, { optional: true });
    effect(() => host.replaceChildren(this.content()));
    effect((onCleanup) => {
      const element = this.registers();
      const release = element && register?.(element);
      if (release) {
        onCleanup(release);
      }
    });
  }
}

/** `registers` is what the panel gives the region as its host, as SidebarPanelHostDirective does. */
export const panelContent = (content: HTMLElement, registers?: HTMLElement): PaneView => ({
  component: PanelContent,
  inputs: { content, registers },
});

export function element(markup: string): HTMLElement {
  const template = document.createElement("template");
  template.innerHTML = markup;
  const root = template.content.firstElementChild;
  if (!(root instanceof HTMLElement)) {
    throw new Error(`No element: ${markup}`);
  }
  return root;
}

/** The panels of ui/src, each with the view that the test gives it. */
export function testDefinitions(
  views: Partial<Record<SidebarSlotId, PaneView>>,
  available: readonly SidebarSlotId[] = ["detail", "terminal", "workspace", "dashboard"],
  params?: Parameters<typeof sidebarPanelDefinitions>[0],
): PanePanelDefinition[] {
  return sidebarPanelDefinitions(params).map((definition: SidebarPanelDefinition) => {
    const { content: _content, panelHost: _host, view: _view, ...rest } = definition;
    return {
      ...rest,
      available: available.includes(definition.slot),
      view: views[definition.slot],
      empty: { description: definition.empty.description },
    };
  });
}

@Component({
  selector: "test-region-page",
  imports: [SidebarRegionView],
  template: `
    @if (alive()) {
      <app-sidebar-region-view
        presentationId="test"
        [panelIdPrefix]="panelIdPrefix()"
        [layout]="layout()"
        [panelDefinitions]="definitions()"
        [callbacks]="callbacks()"
        [narrow]="narrow()"
        [availableWidth]="availableWidth()"
        [presentation]="presentation()"
        [mobileHost]="mobileHost()"
        [visualPresentation]="visualPresentation()"
        [externalPanelsToggle]="externalPanelsToggle()"
        [conversationTab]="conversationTab()"
        [fetchFavicon]="fetchFavicon()"
        [sideFocusLocked]="sideFocusLocked()"
        [sideFocusOrigin]="sideFocusOrigin()"
        [canGoBackInFiles]="canGoBackInFiles()"
        [header]="header"
        [primary]="primary"
        [onPanelReady]="panelReady"
        [onRegionViewRef]="setView"
      />
    }
    <ng-template #header><button type="button" class="test-actions">Actions</button></ng-template>
    <ng-template #primary><main data-primary>Primary</main></ng-template>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RegionPage {
  readonly alive = signal(true);
  readonly panelIdPrefix = signal("sidebar-region-fixture");
  readonly layout = signal<SidebarLayout>({ columns: [] });
  readonly definitions = signal<readonly PanePanelDefinition[]>([]);
  readonly callbacks = signal<SidebarRegionCallbacks>(createSidebarRegionCallbackMocks());
  readonly narrow = signal(false);
  readonly availableWidth = signal(1_200);
  readonly presentation = signal<"desktop" | "mobile" | undefined>(undefined);
  readonly mobileHost = signal<PaneMobileHost | undefined>(undefined);
  readonly visualPresentation = signal<PresentationBinding | undefined>(undefined);
  readonly externalPanelsToggle = signal(false);
  readonly conversationTab = signal<ConversationTab | undefined>(undefined);
  readonly fetchFavicon = signal<LinkFaviconFetcher | undefined>(undefined);
  readonly sideFocusLocked = signal(false);
  readonly sideFocusOrigin = signal<(() => HTMLElement | null) | undefined>(undefined);
  readonly canGoBackInFiles = signal<() => boolean>(() => true);
  readonly panelReady = vi.fn();
  readonly region = viewChild(SidebarRegionView);
  view: PaneRegionView | undefined;
  protected readonly setView = (view: PaneRegionView) => {
    this.view = view;
    return () => {
      if (this.view === view) {
        this.view = undefined;
      }
    };
  };
}

type PageState = {
  [Key in Exclude<keyof RegionPage, "panelReady" | "region" | "view">]?: RegionPage[Key] extends {
    set(value: infer Value): void;
  }
    ? Value
    : never;
};

/** The region with the default state of the tests of ui/src. */
export async function mountRegion(state: PageState = {}) {
  const fixture = TestBed.createComponent(RegionPage);
  document.body.append(fixture.nativeElement);
  onTestFinished(() => {
    fixture.destroy();
    fixture.nativeElement.remove();
  });
  const page = fixture.componentInstance;
  const settle = async () => {
    for (let round = 0; round < 3; round += 1) {
      TestBed.tick();
      await vi.dynamicImportSettled();
      await Promise.resolve();
      await Promise.resolve();
    }
    TestBed.tick();
  };
  const update = async (changes: PageState) => {
    for (const [name, value] of Object.entries(changes)) {
      // SAFETY: PageState has the names and values of the signals.
      (page as unknown as Record<string, { set(value: unknown): void }>)[name]?.set(value);
    }
    await settle();
  };
  const root: HTMLElement = fixture.nativeElement;
  const all = <T extends HTMLElement = HTMLElement>(selector: string): T[] => [
    ...root.querySelectorAll<T>(selector),
  ];
  const query = <T extends HTMLElement = HTMLElement>(selector: string): T | null =>
    root.querySelector<T>(selector);
  const get = <T extends HTMLElement = HTMLElement>(selector: string): T => {
    const found = query<T>(selector);
    if (!found) {
      throw new Error(`Not found: ${selector}`);
    }
    return found;
  };
  await update({
    layout: openSlot({ columns: [] }, "detail"),
    definitions: testDefinitions({
      detail: panelContent(element('<div data-panel="detail">Detail panel</div>')),
      terminal: panelContent(element('<div data-panel="terminal">Terminal panel</div>')),
      workspace: panelContent(element('<div data-panel="workspace">Workspace panel</div>')),
    }),
    ...state,
  });
  return {
    page,
    root,
    settle,
    update,
    all,
    query,
    get,
    shell: () => get(".sidebar-region"),
    callbacks: () => page.callbacks(),
    /** Puts content in one panel, and nothing in the others. */
    mountPanel: (slot: SidebarSlotId, content: HTMLElement, hosted = false) =>
      update({
        definitions: page.definitions().map((definition) => ({
          ...definition,
          view:
            definition.slot === slot
              ? panelContent(content, hosted ? content : undefined)
              : undefined,
        })),
      }),
  };
}

export type TestRegion = Awaited<ReturnType<typeof mountRegion>>;

/** Waits until `check` no longer throws. */
export async function eventually(region: TestRegion, check: () => void): Promise<void> {
  await vi.waitFor(async () => {
    await region.settle();
    check();
  });
}

/** The command that the native apps send for their close shortcut. */
export function nativeClose(detail?: { browserScope: string }): boolean {
  const event = new CustomEvent("openclaw:native-close-focused-panel", {
    cancelable: true,
    detail,
  });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

export function pointerFocus(target: Element): void {
  target.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
}

/** Frames run only with `vi.advanceTimersToNextFrame()`. */
export function fakeAnimationFrames(): void {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
  onTestFinished(() => {
    vi.useRealTimers();
  });
}
