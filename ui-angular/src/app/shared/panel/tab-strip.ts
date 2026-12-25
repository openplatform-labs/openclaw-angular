import { NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  TemplateRef,
  untracked,
  viewChild,
  viewChildren,
  ViewEncapsulation,
} from "@angular/core";
import add from "@carbon/icons/es/add/16.js";
import close from "@carbon/icons/es/close/16.js";
import volumeDown from "@carbon/icons/es/volume--down/16.js";
import volumeMute from "@carbon/icons/es/volume--mute/16.js";
import volumeUp from "@carbon/icons/es/volume--up/16.js";
import type { PanelTabStripTab } from "@ui/components/panel-tab-strip-types.ts";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { createResizeObserver } from "../../core/adapters/observers";
import { I18nService } from "../../core/i18n/i18n.service";
import { flag } from "../carbon/carbon-element";
import { type CarbonIcon, IconDirective } from "../carbon/icon.directive";
import { IconButton } from "../ui/icon-button";
import type { IconData } from "../ui/icons";

/** A tab. `domId` is the id of its element, for the `aria-labelledby` of the tab panel. */
export type PanelTab = Omit<PanelTabStripTab, "icon"> & { icon?: CarbonIcon | IconData | null };
export type PanelTabSelection = Readonly<{ id: string; event: MouseEvent | KeyboardEvent }>;
export type PanelTabPlacement = "before" | "after";
export type PanelTabMove = Readonly<{
  sourceId: string;
  targetId: string;
  placement: PanelTabPlacement;
}>;

const DRAG_TYPE = "application/x-openclaw-panel-tab";
/** The width of the fades in tab-strip.css. */
const FADE = 30;

/**
 * Draws the icons of the tabs, where one of @carbon/icons or of the original set is not enough. The
 * input only tells the compiler what type `tab` has:
 *
 *     <ng-template [panelTabIcon]="tabs()" let-tab><img [src]="tab.favicon" alt="" /></ng-template>
 */
@Directive({ selector: "ng-template[panelTabIcon]" })
export class PanelTabIcon<T extends PanelTab> {
  readonly panelTabIcon = input.required<readonly T[]>();
  readonly template = inject<TemplateRef<{ $implicit: T }>>(TemplateRef);

  static ngTemplateContextGuard<T extends PanelTab>(
    _directive: PanelTabIcon<T>,
    context: unknown,
  ): context is { $implicit: T } {
    return true;
  }
}

/** Takes the place of the "new tab" button: `<ng-template panelNewControl>…</ng-template>`. */
@Directive({ selector: "ng-template[panelNewControl]" })
export class PanelNewControl {
  readonly template = inject<TemplateRef<unknown>>(TemplateRef);
}

/**
 * Lets an owner focus the active tab, wherever it draws the strip at the moment, and keeps the
 * focus when closing a tab makes it draw the strip in another place:
 *
 *     readonly tabFocus = new PanelTabFocus();
 *     <app-panel-tab-strip [focusOwner]="tabFocus" … />
 */
export class PanelTabFocus {
  /** The tab whose focused button closed it. The button may lose the focus before the tab goes. */
  closing: string | null = null;
  private strip: PanelTabStrip | undefined;

  attach(strip: PanelTabStrip): () => void {
    this.strip = strip;
    return () => {
      if (this.strip === strip) {
        this.strip = undefined;
      }
    };
  }

  focusActive(options?: FocusOptions): void {
    this.strip?.focusActive(options);
  }
}

/**
 * The tabs of a panel. The owner holds the tabs and the active one, and answers the outputs:
 *
 *     <app-panel-tab-strip
 *       reorderable
 *       [tabs]="tabs()"
 *       [activeId]="activeId()"
 *       [controls]="viewportId"
 *       [newLabel]="'browser.newTab' | t"
 *       (tabSelect)="select($event.id)"
 *       (tabClose)="close($event)"
 *       (tabMove)="move($event)"
 *       (newTab)="open()"
 *     />
 *     <div role="tabpanel" [id]="viewportId" [attr.aria-labelledby]="activeTab().domId">…</div>
 *
 * Arrow keys select at once. `onActivate` of a tab answers a click, Enter and Space instead of
 * `tabSelect`. When the focused tab or its close button goes away, the active tab gets the focus.
 */
@Component({
  selector: "app-panel-tab-strip",
  imports: [IconButton, IconDirective, NgTemplateOutlet],
  templateUrl: "./tab-strip.html",
  styleUrl: "./tab-strip.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PanelTabStrip {
  readonly tabs = input.required<readonly PanelTab[]>();
  readonly activeId = input.required<string | null>();
  /** The id of the tab panel, or of the one that belongs to a tab. */
  readonly controls = input.required<string | ((tab: PanelTab) => string)>();
  /** The name of the "new tab" button. Without it there is none. */
  readonly newLabel = input<string>();
  readonly newDisabled = input(false, { transform: flag });
  /** For a button that opens a new tab of the browser. */
  readonly newTabAction = input(false, { transform: flag });
  /** Draws a line between tabs that do not belong to the same `group`. */
  readonly separateTabs = input(false, { transform: flag });
  /** Lets the pointer drag tabs to another place. The owner moves them on `(tabMove)`. */
  readonly reorderable = input(false, { transform: flag });
  readonly focusOwner = input(new PanelTabFocus());

  readonly tabSelect = output<PanelTabSelection>();
  readonly tabClose = output<string>();
  readonly tabMove = output<PanelTabMove>();
  readonly newTab = output();

  protected readonly icons = { add, close };
  protected readonly iconTemplate = contentChild(PanelTabIcon);
  protected readonly newControl = contentChild(PanelNewControl);
  protected readonly newId = computed(() => {
    const [first] = this.tabs();
    return first && (this.newControl() || this.newLabel()) ? `${first.domId}-new` : null;
  });
  /** A tab list may only hold tabs, so its other buttons get another parent for screen readers. */
  protected readonly ownedIds = computed(() => {
    const tabs = this.tabs();
    return [
      ...tabs.filter((tab) => tab.audio).map((tab) => `${tab.domId}-audio`),
      ...tabs.filter((tab) => tab.closable !== false).map((tab) => `${tab.domId}-close`),
      ...(this.newId() ? [this.newId()] : []),
    ].join(" ");
  });

  private readonly group = viewChild.required<ElementRef<HTMLElement>>("group");
  private readonly buttons = viewChildren<ElementRef<HTMLElement>>("tabButton");
  /** The names and the status texts, both of which can be cut off. */
  private readonly texts = viewChildren<ElementRef<HTMLElement>>("text");
  private readonly i18n = inject(I18nService);
  /** The `reorderId` of the tab that is dragged. */
  protected readonly dragged = signal<string | null>(null);
  private readonly drop = signal<{ id: string; placement: PanelTabPlacement } | null>(null);
  private readonly order = computed(() =>
    JSON.stringify([this.activeId(), ...this.tabs().map((tab) => tab.id)]),
  );
  /** The one tab that the Tab key reaches. */
  protected readonly focusableId = linkedSignal<
    { active: string | null; ids: string[] },
    string | undefined
  >({
    source: () => ({ active: this.activeId(), ids: this.tabs().map((tab) => tab.id) }),
    computation: ({ active, ids }, previous) => {
      if (previous?.value !== undefined && previous.source.active === active) {
        if (ids.includes(previous.value)) {
          return previous.value;
        }
      }
      return active !== null && ids.includes(active) ? active : ids[0];
    },
  });

  /** What had the focus in the strip before the tabs changed. */
  private focused: HTMLElement | null = null;

  constructor() {
    effect((onCleanup) => onCleanup(this.focusOwner().attach(this)));
    // An effect of a component runs before its template, so the old tabs are still there.
    effect(() => {
      this.order();
      const group = untracked(this.group).nativeElement;
      const { activeElement } = document;
      this.focused =
        activeElement instanceof HTMLElement && group.contains(activeElement)
          ? activeElement
          : null;
    });
    afterRenderEffect(() => {
      this.order();
      untracked(() => this.showActive());
    });
    afterRenderEffect(() => {
      this.tabs();
      this.i18n.locale();
      this.measure();
    });
    createResizeObserver(
      () =>
        [this.group(), ...this.buttons(), ...this.texts()].map(
          (reference) => reference.nativeElement,
        ),
      () => this.measure(),
    );
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const group = this.group().nativeElement;
      destroyRef.onDestroy(listen(group, "scroll", () => this.measure(), { passive: true }));
    });
    destroyRef.onDestroy(() => cancelLayout(this));
  }

  focusActive(options?: FocusOptions): void {
    this.element(this.activeId())?.focus(options);
  }

  protected controlsFor(tab: PanelTab): string {
    const controls = this.controls();
    return typeof controls === "string" ? controls : controls(tab);
  }

  /** Shown only for a text that does not fit, or for a title of its own. */
  protected hint({ title, label, badge, statusLabel }: PanelTab): string {
    return title || [label, badge, statusLabel].filter(Boolean).join(" ");
  }

  protected separated(index: number): boolean {
    const tab = this.tabs()[index];
    const next = this.tabs()[index + 1];
    return this.separateTabs() && next !== undefined && (!tab?.group || tab.group !== next.group);
  }

  protected audioIcon({ muted, audible }: NonNullable<PanelTab["audio"]>): CarbonIcon {
    return muted ? volumeMute : audible ? volumeUp : volumeDown;
  }

  protected toggleAudio(audio: NonNullable<PanelTab["audio"]>): void {
    void audio.toggle();
  }

  // ------------------------------------------------------------------------------- Selection, close

  protected clickTab(event: MouseEvent, tab: PanelTab): void {
    if (event.button === 0) {
      this.select(tab, event, true);
    }
  }

  protected pressTab(event: KeyboardEvent, tab: PanelTab): void {
    if (event.altKey || event.ctrlKey || event.metaKey) {
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (!event.repeat) {
        this.select(tab, event, true);
      }
      return;
    }
    const tabs = this.tabs();
    const rtl = getComputedStyle(this.group().nativeElement).direction === "rtl";
    const index = tabs.indexOf(tab);
    const last = tabs.length - 1;
    const next = index === last ? 0 : index + 1;
    const previous = index === 0 ? last : index - 1;
    const target = new Map([
      ["ArrowLeft", rtl ? next : previous],
      ["ArrowRight", rtl ? previous : next],
      ["Home", 0],
      ["End", last],
    ]).get(event.key);
    const targetTab = target === undefined ? undefined : tabs[target];
    const element = targetTab && this.element(targetTab.id);
    if (!targetTab || !element) {
      return;
    }
    event.preventDefault();
    this.select(targetTab, event, false);
    element.focus({ preventScroll: true });
    this.reveal(element);
  }

  private select(tab: PanelTab, event: MouseEvent | KeyboardEvent, direct: boolean): void {
    this.focusableId.set(tab.id);
    if (direct && tab.onActivate) {
      tab.onActivate();
    } else if (tab.id !== this.activeId()) {
      this.tabSelect.emit({ id: tab.id, event });
    }
  }

  protected closeByMiddleClick(event: MouseEvent, tab: PanelTab): void {
    if (event.button === 1 && tab.closable !== false && !tab.closeDisabled) {
      event.preventDefault();
      this.tabClose.emit(tab.id);
    }
  }

  protected closeByButton(event: MouseEvent, tab: PanelTab): void {
    this.focusOwner().closing = document.activeElement === event.currentTarget ? tab.id : null;
    this.tabClose.emit(tab.id);
  }

  // ------------------------------------------------------------------------------------------ Moving

  protected draggable(tab: PanelTab): boolean {
    return this.reorderable() && tab.draggable !== false;
  }

  protected dropAt(tab: PanelTab): PanelTabPlacement | null {
    const drop = this.drop();
    return drop?.id === (tab.reorderId ?? tab.id) ? drop.placement : null;
  }

  private accepts(targetId: string): boolean {
    const dragged = this.dragged();
    return this.reorderable() && dragged !== null && dragged !== targetId;
  }

  protected startDrag(event: DragEvent, tab: PanelTab): void {
    if (!this.draggable(tab) || !event.dataTransfer) {
      return;
    }
    const id = tab.reorderId ?? tab.id;
    this.dragged.set(id);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData(DRAG_TYPE, id);
  }

  protected dragOver(event: DragEvent, tab: PanelTab): void {
    const id = tab.reorderId ?? tab.id;
    if (!event.dataTransfer || !this.accepts(id)) {
      return;
    }
    event.preventDefault();
    event.dataTransfer.dropEffect = "move";
    const placement = dropPlacement(event);
    const current = this.drop();
    if (current?.id !== id || current.placement !== placement) {
      this.drop.set({ id, placement });
    }
  }

  protected dragLeave(event: DragEvent, tab: PanelTab): void {
    const { currentTarget, relatedTarget } = event;
    const inside =
      currentTarget instanceof Node &&
      relatedTarget instanceof Node &&
      currentTarget.contains(relatedTarget);
    if (!inside && this.dropAt(tab)) {
      this.drop.set(null);
    }
  }

  protected dropOn(event: DragEvent, tab: PanelTab): void {
    const targetId = tab.reorderId ?? tab.id;
    const sourceId = this.dragged();
    if (sourceId === null || !this.accepts(targetId)) {
      return;
    }
    event.preventDefault();
    const placement = dropPlacement(event);
    this.endDrag();
    this.tabMove.emit({ sourceId, targetId, placement });
  }

  protected endDrag(): void {
    this.dragged.set(null);
    this.drop.set(null);
  }

  // ----------------------------------------------------------------------------------------- On screen

  private element(id: string | null): HTMLElement | undefined {
    return this.buttons().find(({ nativeElement }) => nativeElement.dataset["tabValue"] === id)
      ?.nativeElement;
  }

  /** After the tabs or the active one changed: moves it into view and saves a focus that got lost. */
  private showActive(): void {
    const { focused } = this;
    const focusOwner = this.focusOwner();
    const { closing } = focusOwner;
    const closed = closing !== null && !this.tabs().some((tab) => tab.id === closing);
    this.focused = null;
    const { activeElement, body, documentElement } = document;
    const lost = !activeElement || activeElement === body || activeElement === documentElement;
    const active = this.element(this.activeId());
    // An owner may name the next tab only later. The focus is missing until then.
    if (closed && (active || !lost || this.tabs().length === 0)) {
      focusOwner.closing = null;
    }
    if (!active) {
      return;
    }
    this.reveal(active);
    if (lost && (focused || closed)) {
      (focused?.isConnected ? focused : active).focus({ preventScroll: true });
    }
  }

  /** Moves only the strip, never what is around it. The tab goes where the ends do not fade. */
  private reveal(tab: HTMLElement): void {
    const group = this.group().nativeElement;
    const viewport = group.getBoundingClientRect();
    const bounds = tab.getBoundingClientRect();
    const margin = Math.max(0, Math.min(FADE, (viewport.width - bounds.width) / 2));
    const before = bounds.left - viewport.left - margin;
    const after = bounds.right - viewport.right + margin;
    if (before < 0) {
      group.scrollLeft += before;
    } else if (after > 0) {
      group.scrollLeft += after;
    }
  }

  /** Marks what does not fit. All strips of the page are read before one is written to. */
  private measure(): void {
    scheduleLayout(this, () => {
      const group = this.group().nativeElement;
      const texts = this.texts().map(({ nativeElement: text }) => ({
        text,
        overflowing: text.scrollWidth > text.clientWidth + 1,
      }));
      const viewport = group.getBoundingClientRect();
      const bounds = [...group.children].map((child) => child.getBoundingClientRect());
      const left = bounds.some((child) => viewport.left - child.left > 8);
      const right = bounds.some((child) => child.right - viewport.right > 8);
      return () => {
        for (const { text, overflowing } of texts) {
          text.classList.toggle("is-overflowing", overflowing);
          text.toggleAttribute("data-tooltip-overflow", overflowing);
        }
        group.classList.toggle("has-scroll-left", left);
        group.classList.toggle("has-scroll-right", right);
      };
    });
  }
}

function dropPlacement(event: DragEvent): PanelTabPlacement {
  const target = event.currentTarget;
  if (!(target instanceof Element)) {
    return "after";
  }
  const { left, width } = target.getBoundingClientRect();
  const pastMiddle = event.clientX > left + width / 2;
  return pastMiddle === (getComputedStyle(target).direction === "rtl") ? "before" : "after";
}
