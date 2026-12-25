import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerBoardDocumentEnglish } from "@ui/i18n/locales/en-board-document.ts";
import type { BoardTab } from "@ui/lib/board/types.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { createResizeObserver } from "../../../core/adapters/observers";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Menu, type MenuEntry } from "../../floating/menu";
import { MenuTrigger } from "../../floating/menu-trigger.directive";

registerEnglishCatalog(registerBoardDocumentEnglish);

const MORE_WIDTH = 34;

type Measured = { readonly width: number; readonly tabs: ReadonlyMap<string, number> };

/** Puts the focus on the selected tab when the menu goes because every tab has room again. */
@Directive({ selector: "[appBoardTabOverflow]" })
class BoardTabOverflow {
  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const tabs = inject(BoardTabs);
    inject(DestroyRef).onDestroy(() => {
      if (element.contains(document.activeElement) && !untracked(tabs.overflow).length) {
        queueMicrotask(() => tabs.focusActive());
      }
    });
  }
}

/**
 * The tabs of a board. Those without room are in a menu, never the selected one. A widget can be
 * dropped on each of them, which finds them by `data-board-tab-id`.
 *
 * Port of ui/src/components/board/board-tabs.tsx, with its structure and style: the tabs of Carbon
 * scroll instead of moving to a menu, and have no state for something that hovers over them.
 */
@Component({
  selector: "app-board-tabs",
  imports: [BoardTabOverflow, Menu, MenuTrigger, TranslatePipe],
  template: `
    @if (tabs().length > 1) {
      <nav #row class="board-tabs" [attr.aria-label]="'board.tabsLabel' | t">
        <div #sizing class="board-tabs__sizing" aria-hidden="true" inert>
          @for (tab of tabs(); track tab.tabId) {
            <button type="button" class="board-tabs__tab" [attr.data-measure-tab]="tab.tabId">{{
              tab.title
            }}</button>
          }
        </div>
        <div
          #track
          class="board-tabs__track"
          role="tablist"
          aria-orientation="horizontal"
          [attr.aria-label]="'board.tabsLabel' | t"
        >
          @for (tab of visible(); track tab.tabId) {
            @let selected = tab.tabId === activeTabId();
            <button
              type="button"
              role="tab"
              class="board-tabs__tab"
              [class.board-tabs__tab--active]="selected"
              [class.board-tabs__tab--drop]="tab.tabId === hoverTabId()"
              [attr.data-board-tab-id]="tab.tabId"
              [attr.data-tab-value]="tab.tabId"
              [attr.aria-selected]="selected"
              [tabIndex]="tab.tabId === reachable() ? 0 : -1"
              (click)="choose(tab.tabId)"
              (keydown)="keyDown($event, tab.tabId)"
            >
              {{ tab.title }}
            </button>
          }
        </div>
        @if (overflow().length) {
          <div class="board-tabs__overflow" appBoardTabOverflow>
            <button
              type="button"
              class="board-tabs__overflow-trigger"
              [appMenuTrigger]="menu"
              [attr.aria-label]="'board.moreTabs' | t"
              [attr.title]="'board.moreTabs' | t"
              [style.width.px]="moreWidth"
            >
              •••
            </button>
            <app-menu
              #menu
              panelClass="board-tabs__overflow-panel"
              placement="bottom-end"
              [label]="'board.moreTabs' | t"
              [items]="overflowItems()"
              (itemSelect)="tabSelect.emit($event.detail.id)"
            />
          </div>
        }
      </nav>
    }
  `,
  styleUrl: "../styles/board-tabs.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardTabs {
  readonly tabs = input.required<readonly BoardTab[]>();
  readonly activeTabId = input.required<string>();
  /** The tab that a widget is held over. */
  readonly hoverTabId = input("");
  readonly tabSelect = output<string>();

  protected readonly moreWidth = MORE_WIDTH;
  private readonly row = viewChild<ElementRef<HTMLElement>>("row");
  private readonly sizing = viewChild<ElementRef<HTMLElement>>("sizing");
  private readonly track = viewChild<ElementRef<HTMLElement>>("track");
  private readonly measured = signal<Measured | undefined>(undefined);

  protected readonly visible = computed(() =>
    fittingTabs(this.tabs(), this.activeTabId(), this.measured()),
  );
  readonly overflow = computed(() => {
    const visible = new Set(this.visible());
    return this.tabs().filter((tab) => !visible.has(tab));
  });
  protected readonly overflowItems = computed((): readonly MenuEntry[] =>
    this.overflow().map(({ tabId, title }) => ({
      id: tabId,
      label: title,
      class: "board-tabs__overflow-item",
      attributes: { "data-board-tab-id": tabId },
    })),
  );
  /** The one tab that the Tab key reaches: the selected one, or where the arrow keys led to. */
  protected readonly reachable = linkedSignal<{ active: string; ids: readonly string[] }, string>({
    source: () => ({
      active: this.activeTabId(),
      ids: this.visible().map(({ tabId }) => tabId),
    }),
    computation: ({ active, ids }, previous) =>
      previous?.source.active === active && ids.includes(previous.value)
        ? previous.value
        : ids.includes(active)
          ? active
          : (ids[0] ?? ""),
  });

  constructor() {
    createResizeObserver(
      () => {
        this.tabs();
        const row = this.row()?.nativeElement;
        const sizing = this.sizing()?.nativeElement;
        return row && sizing ? [row, ...sizing.children] : [];
      },
      () => this.measure(),
    );
    createResizeObserver(
      () => {
        this.visible();
        const track = this.track()?.nativeElement;
        const selected = this.element(this.activeTabId());
        return track ? (selected ? [track, selected] : [track]) : [];
      },
      () => this.revealActive(),
    );
    // Two tabs with the same size do not change what is observed above.
    effect(() => {
      this.activeTabId();
      queueMicrotask(() => this.revealActive());
    });
  }

  focusActive(): void {
    this.element(untracked(this.activeTabId))?.focus({ preventScroll: true });
  }

  protected choose(tabId: string): void {
    this.reachable.set(tabId);
    if (tabId !== this.activeTabId()) {
      this.tabSelect.emit(tabId);
    }
  }

  protected keyDown(event: KeyboardEvent, tabId: string): void {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    const { key } = event;
    if (key === "Enter" || key === " ") {
      event.preventDefault();
      if (!event.repeat) {
        this.choose(tabId);
      }
      return;
    }
    const track = this.track()?.nativeElement;
    const rtl = track !== undefined && getComputedStyle(track).direction === "rtl";
    const ids = this.visible().map((tab) => tab.tabId);
    const index = ids.indexOf(tabId);
    const next = {
      [rtl ? "ArrowLeft" : "ArrowRight"]: (index + 1) % ids.length,
      [rtl ? "ArrowRight" : "ArrowLeft"]: (index - 1 + ids.length) % ids.length,
      Home: 0,
      End: ids.length - 1,
    }[key];
    const target = next === undefined ? undefined : ids[next];
    if (target === undefined) {
      return;
    }
    event.preventDefault();
    this.reachable.set(target);
    const element = this.element(target);
    element?.focus({ preventScroll: true });
    element?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }

  private element(tabId: string): HTMLElement | undefined {
    const track = this.track()?.nativeElement;
    return [...(track?.querySelectorAll<HTMLElement>("[data-board-tab-id]") ?? [])].find(
      (tab) => tab.dataset["boardTabId"] === tabId,
    );
  }

  private measure(): void {
    const row = this.row()?.nativeElement;
    const sizing = this.sizing()?.nativeElement;
    if (!row?.clientWidth || !sizing) {
      return;
    }
    const { paddingLeft, paddingRight } = getComputedStyle(row);
    const tabs = new Map<string, number>();
    for (const tab of sizing.children) {
      tabs.set(tab.getAttribute("data-measure-tab") ?? "", tab.getBoundingClientRect().width);
    }
    this.measured.set({
      width:
        row.getBoundingClientRect().width -
        Number.parseFloat(paddingLeft) -
        Number.parseFloat(paddingRight),
      tabs,
    });
  }

  private revealActive(): void {
    const track = this.track()?.nativeElement;
    const selected = this.element(untracked(this.activeTabId));
    if (!track || !selected) {
      return;
    }
    const viewport = track.getBoundingClientRect();
    const tab = selected.getBoundingClientRect();
    if (tab.left < viewport.left) {
      track.scrollLeft += tab.left - viewport.left;
    } else if (tab.right > viewport.right) {
      track.scrollLeft += tab.right - viewport.right;
    }
  }
}

/** The tabs that have room beside the menu for the others. The selected one always has. */
function fittingTabs(
  tabs: readonly BoardTab[],
  activeTabId: string,
  measured: Measured | undefined,
): readonly BoardTab[] {
  const active = tabs.find((tab) => tab.tabId === activeTabId) ?? tabs[0];
  const widths = tabs.map((tab) => measured?.tabs.get(tab.tabId));
  if (!measured || !active || widths.includes(undefined)) {
    return tabs;
  }
  const widthOf = (tab: BoardTab) => measured.tabs.get(tab.tabId) ?? 0;
  if (tabs.reduce((total, tab) => total + widthOf(tab), 0) <= measured.width) {
    return tabs;
  }
  let remaining = measured.width - MORE_WIDTH - widthOf(active);
  return tabs.filter((tab) => {
    if (tab === active) {
      return true;
    }
    const width = widthOf(tab);
    if (width > remaining) {
      return false;
    }
    remaining -= width;
    return true;
  });
}
