import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
  viewChildren,
  ViewEncapsulation,
} from "@angular/core";
import type { BoardGetParams } from "@openclaw/gateway-protocol";
import { isNativeMobileHost } from "@ui/app/native-web-chrome.ts";
import { registerBoardDocumentEnglish } from "@ui/i18n/locales/en-board-document.ts";
import { FINE_POINTER_QUERY } from "@ui/lib/board/grid.ts";
import type { BoardSnapshot } from "@ui/lib/board/types.ts";
import type { BoardViewCallbacks, BoardWidgetFrameUrl } from "@ui/lib/board/view-types.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { BoardWidgetCell } from "../cell/board-widget-cell";
import { PanelLoadingSkeleton } from "../../panel/loading-skeleton";
import { type BoardLayout, type BoardLayoutSource, layoutBoard } from "./board-cells";
import { boardOwner, type BoardViewProps } from "./board-presentation";
import { BoardTabs } from "./board-tabs";
import { createBoardViewState } from "./board-view-state";

registerEnglishCatalog(registerBoardDocumentEnglish);

/**
 * A board: tabs with widgets on a grid of twelve columns, to be moved and resized by pointer, by
 * the arrow keys and by the menu of each widget. It draws what `snapshot` holds, and asks for every
 * change through `callbacks`.
 *
 *     <openclaw-board-view
 *       [session]="session()"
 *       [snapshot]="snapshot()"
 *       [activeTabId]="tabId()"
 *       [widgetFrameUrl]="provider.widgetFrameUrl"
 *       [callbacks]="callbacks()"
 *     />
 *
 * Call `teardown()` and wait for it before a board with running apps goes. The element scrolls, so
 * give it a height. Port of ui/src/components/board/board-view.tsx, with its structure and style:
 * Carbon has no grid whose parts can be moved and resized.
 */
@Component({
  selector: "openclaw-board-view",
  imports: [BoardTabs, BoardWidgetCell, PanelLoadingSkeleton, TranslatePipe],
  templateUrl: "./board-view.html",
  styleUrls: ["../styles/board-view.css", "../styles/board-page.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[attr.data-initial-loading]": "loading() ? '' : null" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardView {
  readonly session = input<BoardGetParams>({ sessionKey: "" });
  /** Undefined until the board is loaded, which shows its outline. */
  readonly snapshot = input<BoardSnapshot>();
  readonly activeTabId = input("");
  readonly widgetFrameUrl = input<BoardWidgetFrameUrl>();
  readonly callbacks = input<BoardViewCallbacks>();
  /** False while the board is kept, but not on screen. */
  readonly active = input(true);
  /** False for a preview: its widgets cannot ask the gateway for anything. */
  readonly bridgeEnabled = input(true);
  readonly canMutate = input(true);
  readonly canGrant = input(true);
  /** Lets a widget become as high as its page. */
  readonly fitAutoContent = input(false, { transform: booleanAttribute });
  /** The one widget that is the whole page, without its bar. */
  readonly pageWidgetName = input("");

  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly grid = viewChild<ElementRef<HTMLElement>>("grid");
  private readonly cells = viewChildren(BoardWidgetCell);
  private readonly mobileHost = isNativeMobileHost();
  /** The pointer of the device has changed, and with it the height of the bars. */
  private readonly pointerRevision = signal(0);
  private readonly retiring = new Set<string>();
  private destroyed = false;

  private readonly props = computed((): BoardViewProps => ({
    session: this.session(),
    snapshot: this.snapshot(),
    activeTabId: this.activeTabId(),
    widgetFrameUrl: this.widgetFrameUrl(),
    callbacks: this.callbacks(),
    active: this.active(),
    bridgeEnabled: this.bridgeEnabled(),
    canMutate: this.canMutate(),
    canGrant: this.canGrant(),
    fitAutoContent: this.fitAutoContent(),
    pageWidgetName: this.pageWidgetName(),
  }));
  protected readonly owner = createBoardViewState({
    host: this.element,
    props: this.props,
    grid: () => this.grid()?.nativeElement,
    cells: this.cells,
    trackChrome: () => this.pointerRevision(),
  });
  protected readonly loading = computed(
    () => !this.snapshot() || this.owner.presentation().initialLoading,
  );
  protected readonly layout = linkedSignal<BoardLayoutSource, BoardLayout>({
    source: () => ({
      props: this.props(),
      state: this.owner.presentation(),
      tabs: this.owner.tabs(),
      activeTab: this.owner.activeTab(),
      widgets: this.owner.layoutWidgets(),
      commandLayout: this.owner.commandLayout(),
      fitAutoContent: this.owner.fitAutoContent(),
      mobileHost: this.mobileHost,
    }),
    computation: (source, previous) => layoutBoard(source, previous?.value.cells ?? []),
  });

  constructor() {
    const owner = computed(() => boardOwner(this.props()));
    effect(() => {
      owner();
      this.element.scrollTop = 0;
    });
    effect(() => {
      for (const { key, present } of this.layout().cells) {
        if (!present && !this.retiring.has(key)) {
          untracked(() => void this.retire(key));
        }
      }
    });
    afterRenderEffect(() => {
      this.layout();
      this.owner.reconcileInitialPresentation();
    });
    const pointer =
      typeof window.matchMedia === "function" ? window.matchMedia(FINE_POINTER_QUERY) : undefined;
    const stop = pointer
      ? listen(pointer, "change", () => this.pointerRevision.update((value) => value + 1))
      : undefined;
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      stop?.();
    });
  }

  /** The choice of a menu outside the board for the widget that is the whole page. */
  selectPageWidgetMenuItem(name: string, revision: number, value: string): void {
    this.owner.selectPageWidgetMenuItem(name, revision, value);
  }

  /** Lets every app save its state. */
  teardown(): Promise<void> {
    return this.owner.teardown();
  }

  /** An app whose widget is gone saves its state first, and starts again if the widget is back. */
  private async retire(key: string): Promise<void> {
    const cell = this.cells().find((candidate) => candidate.cellKey() === key);
    this.retiring.add(key);
    try {
      await cell?.teardown();
    } catch {
      // The app could not save. There is nothing that could wait for it.
    }
    this.retiring.delete(key);
    if (this.destroyed) {
      return;
    }
    if (this.layout().cells.some((current) => current.key === key && current.present)) {
      cell?.restartAfterTeardown();
    } else {
      this.layout.update((layout) => ({
        ...layout,
        cells: layout.cells.filter((current) => current.key !== key),
      }));
    }
  }
}
