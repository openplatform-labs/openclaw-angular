import { DOCUMENT, NgTemplateOutlet } from "@angular/common";
import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  computed,
  contentChild,
  DestroyRef,
  Directive,
  type ElementRef,
  inject,
  Injector,
  input,
  model,
  output,
  signal,
  TemplateRef,
  viewChild,
  viewChildren,
  ViewEncapsulation,
} from "@angular/core";
import { isStaleChunkImportError } from "@ui/app/stale-chunk-reload.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { registerMenuShortcuts } from "@ui/components/menu-shortcuts.ts";
import { observeMenuSpacing } from "@ui/components/menu-spacing.ts";
import { shouldHandleNavigationClick } from "@ui/lib/navigation-click.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { IconDirective } from "../carbon/icon.directive";
import { AttributesDirective } from "./attributes.directive";
import { FloatingContentOutlet } from "./floating-content";
import { MenuHeading } from "./menu-heading";
import { MenuNavigation, SEARCH_FIELD } from "./menu-navigation";
import { MenuRow } from "./menu-row.directive";
import { PhoneSheetChrome, PhoneSheetLayout } from "./menu-sheet";
import { MenuShortcut } from "./menu-shortcut";
import {
  MenuHost,
  type MenuEntries,
  type MenuEntry,
  type MenuItem,
  type MenuItemContext,
  type MenuSelectEvent,
} from "./menu-types";
import {
  OverlayController,
  type OpenOptions,
  type Overlay,
  type OverlayFocusIntent,
  type OverlayPlacement,
} from "./overlay-controller";
import type { Point } from "./pointer-aim";
import { SubmenuHover } from "./submenu-hover";

export type * from "./menu-types";
export type { OverlayPlacement };

let instances = 0;

/** Content above the items, created when the menu opens: `<ng-template appMenuBody>`. */
@Directive({ selector: "ng-template[appMenuBody]" })
export class MenuBody {
  readonly template = inject<TemplateRef<unknown>>(TemplateRef);
}

@Directive({ selector: "ng-template[appMenuEntriesTemplate]" })
class MenuEntriesTemplate {
  static ngTemplateContextGuard(
    _directive: MenuEntriesTemplate,
    context: unknown,
  ): context is { $implicit: MenuEntries } {
    return true;
  }
}

@Directive({ selector: "ng-template[appMenuItemTemplate]" })
class MenuItemTemplate {
  static ngTemplateContextGuard(
    _directive: MenuItemTemplate,
    context: unknown,
  ): context is MenuItemContext {
    return true;
  }
}

/**
 * A menu. It draws no trigger of its own; any button becomes one:
 *
 *     <button appIconButton [label]="..." [icon]="more" [appMenuTrigger]="actions"></button>
 *     <app-menu #actions [label]="..." [items]="items" (itemSelect)="run($event.detail.id)" />
 *
 * `openAt({ x, y })` opens it at a point of the window and `openFrom(element)` beside any element;
 * `[appContextMenu]` does the former for a right click. One menu can serve many triggers.
 *
 * The content is created on the first opening. Pass a signal or function as `items`, uncalled, when
 * they depend on what was clicked: the menu reads it as it opens. Fields and buttons in an
 * `appMenuBody` or in a content entry take part in the keyboard use as they are, and a search field
 * also gets what is typed on the rows. A custom element with a field inside needs
 * `data-form-control`.
 */
@Component({
  selector: "app-menu",
  imports: [
    AttributesDirective,
    FloatingContentOutlet,
    IconDirective,
    MenuEntriesTemplate,
    MenuHeading,
    MenuItemTemplate,
    MenuRow,
    MenuShortcut,
    NgTemplateOutlet,
    PhoneSheetChrome,
    TranslatePipe,
  ],
  templateUrl: "./menu.html",
  styleUrls: [
    "./styles/overlay.css",
    "./styles/panel.css",
    "./styles/menu.css",
    "./styles/menu-row.css",
    "./styles/menu-heading.css",
  ],
  // Callers style their own rows and controls with the same classes.
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Menu extends MenuHost {
  readonly label = input.required<string>();
  readonly items = input<MenuEntries>([]);
  readonly open = model(false);
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly placement = input<OverlayPlacement>();
  readonly direction = input<"ltr" | "rtl">();
  readonly panelClass = input("");
  /** On a phone the menu and its submenus come up as sheets from the bottom edge. */
  readonly phoneSheet = input(false, { transform: booleanAttribute });
  /** Drops the content while the menu is closed, for menus of long lists. */
  readonly transient = input(false, { transform: booleanAttribute });
  /** Says that content could not be loaded, with a button that emits `retry`. */
  readonly loadError = input<unknown>();
  /** Handles plain clicks on links. Without it the browser follows them. */
  readonly navigate = input<(link: { href: string; id: string }) => void>();
  /** Gets the focus when Tab leaves the menu. By default what comes after the trigger. */
  readonly tabFocusTarget = input<(backward: boolean) => HTMLElement | undefined>();
  /** Returns true for an Escape that something inside has used. */
  readonly escape = input<(event: KeyboardEvent) => boolean>();

  /** Set by the menu around a submenu. */
  readonly parentMenu = input<Menu>();
  readonly parentItem = input<MenuItem>();

  readonly itemSelect = output<MenuSelectEvent>();
  readonly retry = output();
  /** `preventDefault()` keeps the menu closed. */
  readonly beforeShow = output<Event>();
  /** `preventDefault()` keeps the menu open. */
  readonly beforeHide = output<Event>();
  readonly afterShow = output<Event>();
  readonly afterHide = output<Event>();

  readonly panelId = `app-menu-${(instances += 1)}`;
  protected readonly self = this;
  protected readonly icons = iconData;
  protected readonly body = contentChild(MenuBody);
  protected readonly point = signal<Point | undefined>(undefined);
  protected readonly contentInjector = Injector.create({
    providers: [{ provide: MenuHost, useValue: this }],
    parent: inject(Injector),
  });

  private readonly document = inject(DOCUMENT);
  private readonly changes = inject(ChangeDetectorRef);
  private readonly sheetLayout = inject(PhoneSheetLayout);
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>("panel");
  private readonly marker = viewChild<ElementRef<HTMLElement>>("marker");
  private readonly branches = viewChildren(Menu);
  private lastPointer: Point | undefined;

  protected readonly controller: OverlayController = new OverlayController({
    id: () => this.panelId,
    surface: () => this.panel().nativeElement,
    placement: () => this.resolvedPlacement(),
    disabled: () => this.disabled(),
    transient: () => this.transient(),
    options: () => ({
      exclusiveGroup: "menu",
      reflectTriggerExpanded: false,
      isValid: () => this.navigation.hasContent(),
      onInitialFocus: (edge) => this.navigation.focusEdge(edge),
      onEscape: (event) => this.useEscape(event),
    }),
    connected: (overlay) =>
      registerMenuShortcuts(
        overlay.surface,
        () =>
          this.navigation
            .rows()
            .map((element) => ({ element, key: element.dataset["shortcut"] || undefined })),
        () => this.navigation.search(),
      ),
    opened: (open) => this.changed(open),
    beforeShow: (event) => this.beforeShow.emit(event),
    beforeHide: (event) => this.beforeHide.emit(event),
    afterShow: (event) => this.afterShow.emit(event),
    afterHide: (event) => this.afterHide.emit(event),
  });

  readonly navigation: MenuNavigation = new MenuNavigation(() => this.controller.overlay, {
    rtl: () => this.rtl(),
    leave: (focus) => this.root().close(focus),
    tabTarget: (backward) => this.root().tabFocusTarget()?.(backward),
  });
  /** Used by the menu around this one. */
  readonly hover: SubmenuHover = new SubmenuHover({
    isOpen: () => this.isOpen(),
    trigger: () => this.controller.trigger(),
    surface: () => this.panel().nativeElement,
    open: (trigger) => this.openByHover(trigger),
    close: () => this.close(this.hasFocusInside() ? "return" : "none"),
  });

  readonly isOpen = this.controller.isOpen.asReadonly();
  /** The element that the menu was opened from. */
  readonly trigger = this.controller.trigger.asReadonly();
  readonly highlighted = this.navigation.highlighted.asReadonly();
  readonly rtl = computed(() => (this.direction() ?? this.document.documentElement.dir) === "rtl");
  protected readonly sheet = computed(() => this.root().phoneSheet() && this.sheetLayout.active());
  protected readonly staleBuild = computed(() => isStaleChunkImportError(this.loadError()));
  private readonly root = computed((): Menu => this.parentMenu()?.root() ?? this);
  private readonly resolvedPlacement = computed((): OverlayPlacement => {
    const side = this.rtl() ? "left" : "right";
    return this.placement() ?? (this.parentMenu() ? `${side}-start` : "bottom-start");
  });
  /** A menu that grows upwards has submenus that do so too. */
  protected readonly childPlacement = computed((): OverlayPlacement | undefined =>
    /^(?:left|right)-end$/u.test(this.resolvedPlacement())
      ? this.rtl()
        ? "left-end"
        : "right-end"
      : undefined,
  );

  constructor() {
    super();
    let stopSpacing: (() => void) | undefined;
    afterRenderEffect(() => {
      if (this.isOpen()) {
        const surface = this.panel().nativeElement;
        stopSpacing ??= observeMenuSpacing(surface);
      } else {
        stopSpacing?.();
        stopSpacing = undefined;
      }
    });
    this.controller.bindOpen(this.open, "first");
    inject(DestroyRef).onDestroy(() => {
      stopSpacing?.();
      this.hover.stop();
      this.navigation.closed();
      if (this.isOpen()) {
        this.parentItem()?.onOpenChange?.(false);
      }
    });
  }

  get overlay(): Overlay {
    return this.controller.overlay;
  }

  /** Opens the menu beside an element, which is then its trigger. */
  openFrom(trigger: HTMLElement, options?: OpenOptions): boolean {
    this.hover.stop();
    const focus = options?.focus ?? "first";
    const wasOpen = this.isOpen() && this.trigger() === trigger;
    const accepted = this.controller.openFrom(trigger, { ...options, focus });
    if (wasOpen && accepted && (focus === "first" || focus === "last")) {
      this.navigation.focusEdge(focus);
    }
    return accepted;
  }

  /** Opens the menu at a point of the window. */
  openAt(point: Point, options?: Omit<OpenOptions, "positionAnchor">): boolean {
    this.close("none");
    this.point.set(point);
    this.changes.detectChanges();
    const marker = this.marker();
    if (marker) {
      // An ancestor with a transform is the origin of what is fixed inside it.
      const { left, top } = marker.nativeElement.getBoundingClientRect();
      this.point.set({ x: 2 * point.x - left, y: 2 * point.y - top });
      this.changes.detectChanges();
    }
    const active = this.document.activeElement;
    return (
      marker !== undefined &&
      this.openFrom(marker.nativeElement, {
        returnTarget: active instanceof HTMLElement ? active : undefined,
        ...options,
      })
    );
  }

  /** False when something kept the menu open. */
  close(focus: OverlayFocusIntent = "return"): boolean {
    this.hover.stop();
    return this.controller.close(focus);
  }

  focusFirst(): void {
    this.navigation.focusEdge("first");
  }

  /** The rows of this level that can be used, in their order. */
  itemElements(): readonly HTMLElement[] {
    return this.navigation.focusableRows();
  }

  itemElement(id: string): HTMLElement | undefined {
    return this.itemElements().find((row) => row.dataset["value"] === id);
  }

  /** Lets `open` work before the first click. The directive on the trigger calls it. */
  useTrigger(trigger: HTMLElement): () => void {
    return this.controller.useTrigger(trigger);
  }

  override rowId(id: string): string {
    return `${this.panelId}-${id}`;
  }

  override activate(item: MenuItem, event: MouseEvent): void {
    if (item.disabled) {
      event.preventDefault();
      return;
    }
    const branch = this.branchOf(item.id);
    if (branch) {
      branch.openFrom(event.currentTarget as HTMLElement);
      return;
    }
    if (item.children || event.defaultPrevented) {
      return;
    }
    const link = item.href !== undefined;
    // A new tab or a download: the browser handles the click, and the menu stays.
    if (link && !shouldHandleNavigationClick(event)) {
      return;
    }
    const root = this.root();
    const selection = new CustomEvent("menu-select", { detail: item, cancelable: true });
    item.onSelect?.(selection);
    root.itemSelect.emit(selection);
    if (selection.defaultPrevented) {
      if (link) {
        event.preventDefault();
      }
      return;
    }
    const navigate = root.navigate();
    if (item.href !== undefined && navigate && (item.target ?? "_self") === "_self") {
      event.preventDefault();
      navigate({ href: item.href, id: item.id });
    }
    if (item.closeOnSelect !== false) {
      root.close();
    }
  }

  override rowPointerMove(id: string, event: PointerEvent): void {
    const { clientX: x, clientY: y } = event;
    // Scrolling moves rows under a mouse that rests.
    const moved = this.lastPointer?.x !== x || this.lastPointer.y !== y;
    this.lastPointer = { x, y };
    if (event.pointerType !== "mouse" || !moved) {
      return;
    }
    const branch = this.branchOf(id);
    const others = this.branches().filter((other) => other !== branch && other.isOpen());
    if (others.some((other) => other.hover.protects(event))) {
      return;
    }
    this.navigation.highlighted.set(id);
    others.forEach((other) => other.hover.closeSoon());
    if (branch && !branch.disabled()) {
      branch.hover.enter(event.currentTarget as HTMLElement);
    }
  }

  override rowPointerLeave(id: string, event: PointerEvent): void {
    this.branchOf(id)?.hover.leave(event);
  }

  override rowFocus(id: string): void {
    this.navigation.highlighted.set(id);
  }

  protected entries(entries: MenuEntries): readonly MenuEntry[] {
    return typeof entries === "function" ? entries() : entries;
  }

  protected asTemplate(icon: MenuItem["icon"]): TemplateRef<MenuItemContext> | undefined {
    return icon instanceof TemplateRef ? icon : undefined;
  }

  protected asIcon(icon: MenuItem["icon"]) {
    return icon instanceof TemplateRef ? undefined : icon;
  }

  private branchOf(id: string): Menu | undefined {
    return this.branches().find((branch) => branch.parentItem()?.id === id);
  }

  private openByHover(trigger: HTMLElement): void {
    const leavesBranch = this.parentMenu()
      ?.branches()
      .some((branch) => branch !== this && branch.hasFocusInside());
    this.controller.openFrom(trigger, { focus: leavesBranch ? "first" : "none" });
  }

  private hasFocusInside(): boolean {
    return this.isOpen() && this.panel().nativeElement.contains(this.document.activeElement);
  }

  private changed(open: boolean): void {
    this.open.set(open);
    this.parentItem()?.onOpenChange?.(open);
    if (!open) {
      this.hover.stop();
      this.navigation.closed();
      this.lastPointer = undefined;
    }
  }

  private useEscape(event: KeyboardEvent): boolean {
    if (this.root().escape()?.(event)) {
      return true;
    }
    const { target } = event;
    if (!(target instanceof HTMLInputElement) || !target.matches(SEARCH_FIELD) || !target.value) {
      return false;
    }
    target.value = "";
    target.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }
}
