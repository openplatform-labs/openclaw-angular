import { NgTemplateOutlet } from "@angular/common";
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  type TemplateRef,
  untracked,
  viewChild,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import type { PresentationValue } from "@ui/lib/presentation.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { resolveDetailsSession } from "@ui/pages/chat/chat-details-snapshot.ts";
import { projectSessionPeople } from "@ui/pages/chat/chat-mobile-people.ts";
import {
  type ChatDetailsElements,
  chatDetailsResizeTargets,
  DETAILS_DESKTOP_INLINE_INSET,
  DETAILS_DOCK_MIN_WIDTH,
  DETAILS_WIDTH,
  measureChatDetailsFrame,
  measureChatDetailsPosition,
  observeChatDetailsDestination,
} from "@ui/pages/chat/components/chat-details-geometry.ts";
import type { ChatDetailsProps } from "@ui/pages/chat/components/chat-details-types.ts";
import { createResizeObserver } from "../../../core/adapters/observers";
import { sameScope } from "../../../core/adapters/owner-context";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { createDocumentVisibility } from "../../../shared/content/platform";
import type { Menu } from "../../../shared/floating/menu";
import type { PaneDetailsView, PaneMobileHost } from "../../contracts/pane-panels";
import { ChatImportBoundary } from "../../tools/cards/chat-import-boundary";
import { presentationSignal } from "../../transcript/view/presentation-signal";
import {
  PROCESS_DETAILS_RETURN,
  type ProcessDetailsReturn,
} from "../agents-processes/chat-details-process-return";
import {
  DESKTOP_DETAILS_CONTENT,
  hasDesktopDetailsMachine,
  hasKnownDesktopDetailsContent,
} from "./chat-details-content-presence";
import { ChatDetailsDesktopContent } from "./chat-details-desktop-body";
import {
  DETAILS_MOBILE,
  DETAILS_OBSERVERS,
  DETAILS_PROGRESS,
  DETAILS_SESSION,
} from "./chat-details-loader";
import { ChatDetailsLoading } from "./chat-details-loading";
import type { MobileDetailsBindings } from "./chat-details-mobile-host-content";
import type { DesktopDetailsObservers } from "./chat-details-observers";
import { useDetailsStyles } from "./details-styles";

registerEnglishCatalog(registerChatSessionEnglish);

type Intent = "auto" | "open" | "closed";

/** The session, the agent, the run of the session and the gateway that the details are about. */
type Identity = readonly [
  sessionKey: string | undefined,
  agentId: string | null | undefined,
  sessionId: string | null | undefined,
  gatewayScope: unknown,
];

/** What decides where the panel is. Each change moves it. */
type Layout = {
  readonly identity: Identity;
  readonly opened: boolean;
  readonly docked: boolean;
  readonly mobile: boolean;
  readonly conversationVisible: boolean;
  readonly externalTrigger: boolean;
  readonly inSheet: boolean;
  readonly mount: HTMLElement | null | undefined;
  readonly desktop: boolean;
  readonly presented: boolean;
  readonly elements: ChatDetailsElements | undefined;
  readonly connected: boolean | undefined;
  readonly sessionOpened: boolean;
  /** Would be open if there were anything to show. */
  readonly waiting: boolean;
  readonly available: boolean;
};

let instances = 0;

/**
 * The details of a session: docked beside the conversation when there is room, over it otherwise,
 * and in the sheet of a phone. The desktop only has them when there is something to show.
 */
@Component({
  selector: "openclaw-chat-details",
  imports: [
    ChatDetailsDesktopContent,
    ChatDetailsLoading,
    ChatImportBoundary,
    IconDirective,
    NgTemplateOutlet,
    TranslatePipe,
  ],
  templateUrl: "./chat-details.html",
  host: { "[attr.mobile]": "mobile() ? '' : null", "[hidden]": "!available()" },
  providers: [
    {
      provide: PROCESS_DETAILS_RETURN,
      useFactory: () => inject(ChatDetails).processReturn.asReadonly(),
    },
    {
      provide: DESKTOP_DETAILS_CONTENT,
      useFactory: () => inject(ChatDetails).retainSection,
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatDetails implements PaneDetailsView {
  readonly chat = input<ChatDetailsProps>();
  readonly elements = input<ChatDetailsElements>();
  readonly presentation = input.required<PresentationValue>();
  /** Changes when the space for docked details may have changed. */
  readonly dockingLayout = input<string>();
  readonly setRef = input<(details: PaneDetailsView | undefined) => void>();
  readonly mobile = input.required({ transform: flag });
  readonly nativePresentation = input<"desktop" | "mobile">();
  readonly mobileHost = input<PaneMobileHost>();
  readonly mobileBindings = input<MobileDetailsBindings>();
  /** The conversation is still loading, so the details do not open by themselves. */
  readonly contentPending = input<boolean>();
  readonly deferDiscovery = input<boolean>();
  readonly conversationVisible = input<boolean>();
  readonly conversationMain = input<boolean>();
  readonly emptySidebar = input<boolean>();
  /** Another button opens the details with `open`. */
  readonly externalTrigger = input(false, { transform: flag });
  /** What the button shows in place of its icon and its label. */
  readonly triggerContent = input<TemplateRef<unknown>>();
  /** Somebody asked for the details, so their data is wanted now. */
  readonly requestDetails = output();

  protected readonly icons = iconData;
  protected readonly panelId = `chat-details-${(instances += 1)}`;
  protected readonly sources = {
    observers: DETAILS_OBSERVERS,
    session: DETAILS_SESSION,
    progress: DETAILS_PROGRESS,
    mobile: DETAILS_MOBILE,
  };
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly triggerRef = viewChild.required<ElementRef<HTMLButtonElement>>("trigger");
  private readonly surfaceRef = viewChild.required<ElementRef<HTMLElement>>("surface");
  private readonly panelRef = viewChild.required<ElementRef<HTMLElement>>("panel");

  private readonly isPresented = presentationSignal(this.presentation);
  private readonly isVisible = createDocumentVisibility();
  private readonly conversationAnchor = computed(
    () =>
      this.conversationVisible() !== false &&
      (this.nativePresentation() !== "desktop" || this.conversationMain() !== false),
  );
  protected readonly identity = computed(
    (): Identity => {
      const chat = this.chat();
      return [
        chat?.sessionKey,
        chat?.currentAgentId,
        chat?.selectedSession?.sessionId,
        chat?.gatewayScope,
      ];
    },
    { equal: sameScope },
  );
  protected readonly desktop = computed(
    () => this.nativePresentation() === "desktop" && !this.mobile() && !this.mobileHost(),
  );

  // Whether it is open

  /** The choice of the reader. Another session, or a pane that comes back, starts anew. */
  private readonly choice = linkedSignal<
    { identity: Identity; presented: boolean },
    { identity: Identity; intent: Intent }
  >({
    source: () => ({ identity: this.identity(), presented: this.isPresented() }),
    computation: ({ identity, presented }, previous) => {
      const kept =
        previous?.value.identity === identity && (presented || previous.value.intent !== "open");
      return { identity, intent: kept ? previous.value.intent : "auto" };
    },
  });
  protected readonly intent = computed(() => this.choice().intent);
  /** Until it is measured, as it was on the last visit. */
  private readonly wideEnough = linkedSignal<boolean, boolean>({
    source: () => {
      const docking = this.chat()?.cachedDetails?.docking;
      return docking?.layout === this.dockingLayout() && docking?.wide === true;
    },
    computation: (wide, previous) => previous?.value ?? wide,
  });
  private readonly canDock = computed(() => this.dockable(this.wideEnough()));
  private readonly wantsPanel = computed(
    () => this.intent() === "open" || (this.intent() === "auto" && this.canDock()),
  );
  protected readonly observers = signal<DesktopDetailsObservers | undefined>(undefined);
  /** How many sections are on screen. */
  private readonly sections = signal(0);
  private readonly hasKnownPeople = computed(
    () => projectSessionPeople(resolveDetailsSession(this.chat())).length > 1,
  );
  private readonly knownContent = computed(
    () =>
      this.desktop() &&
      hasKnownDesktopDetailsContent(this.chat(), this.hasKnownPeople, () =>
        this.observers()?.hasKnownContent(),
      ),
  );
  protected readonly available = computed(() =>
    Boolean(
      !this.desktop() ||
      this.knownContent() ||
      this.observers()?.hasContent() ||
      this.sections() > 0,
    ),
  );
  protected readonly observeDesktop = computed(
    () =>
      this.desktop() &&
      !this.deferDiscovery() &&
      this.isPresented() &&
      (this.wantsPanel() || !this.knownContent()),
  );
  protected readonly opened = computed(() => {
    if (!this.available() || !this.isPresented()) {
      return false;
    }
    const sheet = this.mobileHost();
    if (!sheet) {
      return this.wantsPanel();
    }
    const { area, page } = sheet.destination;
    return (
      (sheet.open || sheet.exiting) &&
      !sheet.suspended &&
      area === "details" &&
      (!page || Boolean(page.details))
    );
  });
  protected readonly docked = computed(() => this.opened() && this.canDock());
  protected readonly cachedReady = computed(() => {
    const cached = this.chat()?.cachedDetails;
    return cached?.subagents !== undefined && cached.automations !== undefined;
  });
  /** The content stays once it was there. */
  protected readonly sessionOpened = linkedSignal<boolean, boolean>({
    source: () =>
      this.opened() &&
      (!this.contentPending() ||
        this.cachedReady() ||
        this.intent() === "open" ||
        !this.desktop() ||
        hasDesktopDetailsMachine(this.chat()) ||
        this.hasKnownPeople()),
    computation: (opened, previous) => previous?.value || opened,
  });
  /** The observers may read. The first time they wait until the page has nothing else to do. */
  protected readonly discoveryAdmitted = linkedSignal<boolean, boolean>({
    source: () =>
      this.desktop() &&
      (this.sessionOpened() ||
        (this.isPresented() && this.wantsPanel() && this.chat()?.cachedDetails !== undefined)),
    computation: (admitted, previous) => previous?.value || admitted,
  });

  // Parts

  protected readonly observerInputs = computed(() => ({
    chat: this.chat(),
    host: this.host,
    observing: this.observeDesktop(),
    visible: this.isVisible(),
    onReady: this.setObservers,
  }));
  protected readonly mobileInputs = computed(() => {
    const details = this.chat();
    const host = this.mobileHost();
    return (
      details &&
      host && { details, host, bindings: this.mobileBindings(), presented: this.opened() }
    );
  });
  protected readonly setProgressMenu = (menu: Menu | undefined): void => {
    this.progressMenu = menu;
  };
  protected readonly hideProgress = (): void => {
    if (!this.docked()) {
      this.closePanel(true);
    }
  };
  private readonly setObservers = (observers: DesktopDetailsObservers): void =>
    this.observers.set(observers);
  readonly retainSection = (): (() => void) => {
    this.sections.update((count) => count + 1);
    return () => this.sections.update((count) => count - 1);
  };
  readonly processReturn = signal<ProcessDetailsReturn | undefined>(undefined);

  // Where it is

  private readonly layout = computed(
    (): Layout => {
      const identity = this.choice().identity;
      const available = this.available();
      const presented = this.isPresented();
      const desktop = this.desktop();
      const sheet = this.mobileHost();
      return {
        identity,
        opened: this.opened(),
        docked: this.docked(),
        mobile: this.mobile(),
        conversationVisible: this.conversationAnchor(),
        externalTrigger: this.externalTrigger(),
        inSheet: Boolean(sheet),
        mount: sheet?.detailsMount,
        desktop,
        presented,
        elements: this.elements(),
        connected: this.chat()?.connected,
        sessionOpened: this.sessionOpened(),
        waiting: desktop && presented && !this.contentPending() && this.wantsPanel() && !available,
        available,
      };
    },
    { equal: (a, b) => sameScope(Object.values(a), Object.values(b)) },
  );
  private progressMenu: Menu | undefined;
  private applied: Layout | undefined;
  private manualChange = false;
  /** The panel may still come in with a motion. */
  private entrancePending = true;
  private opener: { identity: Identity; element: HTMLElement } | undefined;
  /** The session whose details have the focus. */
  private focusedDetails: Identity | undefined;
  private readonly destinationLayout = {};

  constructor() {
    useDetailsStyles();
    this.admitDiscovery();
    afterRenderEffect(() => {
      const layout = this.layout();
      untracked(() => {
        const previous = this.applied;
        this.applied = layout;
        if (!previous) {
          this.mountSurface(layout);
        }
        this.applyLayout(layout, previous);
        if (!previous && !layout.opened) {
          this.position(layout);
        }
      });
    });
    createResizeObserver(
      computed(() => chatDetailsResizeTargets(this.elements()), { equal: sameScope }),
      (entries) => this.reposition(entries),
    );
    const desktopPane = computed(() => (this.desktop() ? this.elements()?.pane : undefined));
    afterRenderEffect((onCleanup) => {
      onCleanup(
        observeChatDetailsDestination(desktopPane(), (sideTransition) =>
          this.measureDestination(sideTransition),
        ),
      );
    });
    effect((onCleanup) => {
      const setRef = this.setRef();
      untracked(() => setRef?.(this));
      onCleanup(() => setRef?.(undefined));
    });
    this.listen();
    inject(DestroyRef).onDestroy(() => this.leave());
  }

  open(source: HTMLElement): void {
    if (!this.isPresented()) {
      return;
    }
    this.processReturn.set(undefined);
    this.opener = { identity: this.identity(), element: source };
    this.panel.toggleAttribute("data-instant", source.matches(":focus-visible"));
    const sheet = this.mobileHost();
    if (sheet) {
      sheet.navigate({ area: "details" }, source);
    } else {
      this.setIntent("open", true);
    }
  }

  close(): void {
    this.closePanel(true);
  }

  focusTrigger(): void {
    this.focusSource(this.mobile(), this.externalTrigger())?.focus({ preventScroll: true });
  }

  /** Moves the focus from the page of a process to its row, as soon as the row is there. */
  focusReturnedProcess(instanceId: string, source: HTMLButtonElement): void {
    const document = source.ownerDocument;
    if (document.activeElement !== source) {
      return;
    }
    const identity = this.identity();
    const request: ProcessDetailsReturn = {
      instanceId,
      focus: (target) => {
        if (
          this.processReturn() === request &&
          this.identity() === identity &&
          this.opened() &&
          !target.disabled &&
          this.panel.contains(target) &&
          (document.activeElement === document.body || document.activeElement === source)
        ) {
          this.processReturn.set(undefined);
          target.focus({ preventScroll: true });
        }
      },
    };
    this.processReturn.set(request);
  }

  protected toggle(event: MouseEvent): void {
    // The keyboard opens it without a motion.
    this.panel.toggleAttribute("data-instant", event.detail === 0);
    if (this.opened() && this.sessionOpened()) {
      this.closePanel(false, true);
    } else if (this.isPresented()) {
      this.setIntent("open", true);
    }
  }

  protected closePanel(restoreFocus = false, manual = false): void {
    this.processReturn.set(undefined);
    const sheet = this.mobileHost();
    if (sheet) {
      sheet.close();
      return;
    }
    this.hide();
    this.setIntent("closed", manual);
    if (restoreFocus && this.host.isConnected) {
      this.focusTrigger();
    }
  }

  private get panel(): HTMLElement {
    return untracked(this.panelRef).nativeElement;
  }

  private get surface(): HTMLElement {
    return untracked(this.surfaceRef).nativeElement;
  }

  private dockable(wide: boolean): boolean {
    return !this.mobile() && this.conversationAnchor() && wide;
  }

  private setIntent(intent: Intent, manual = false): void {
    if (intent === "open") {
      this.requestDetails.emit();
    }
    this.manualChange = manual && (intent === "open") !== this.opened();
    this.choice.update((choice) => ({ ...choice, intent }));
  }

  private focusSource(
    mobile: boolean,
    externalTrigger: boolean,
    identity = this.identity(),
  ): HTMLElement | undefined {
    if (mobile || externalTrigger) {
      return this.opener?.identity === identity ? this.opener.element : undefined;
    }
    return untracked(this.triggerRef).nativeElement;
  }

  private admitDiscovery(): void {
    const waiting = computed(
      () =>
        this.isVisible() &&
        this.observeDesktop() &&
        !this.contentPending() &&
        !this.discoveryAdmitted(),
    );
    effect((onCleanup) => {
      if (!waiting()) {
        return;
      }
      const start = () => {
        if (this.observeDesktop()) {
          this.discoveryAdmitted.set(true);
        }
      };
      if (typeof requestIdleCallback === "function") {
        const id = requestIdleCallback(start, { timeout: 1500 });
        onCleanup(() => cancelIdleCallback(id));
      } else {
        const timer = setTimeout(start, 1500);
        onCleanup(() => clearTimeout(timer));
      }
    });
  }

  private mountSurface({ mount, mobile, conversationVisible, elements }: Layout): void {
    const { surface, host } = this;
    const anchor = conversationVisible ? elements?.frame : elements?.pane;
    const parent = mount ?? (mobile ? host : (anchor ?? host));
    if (surface.parentElement !== parent) {
      this.hide();
      parent.append(surface);
    }
  }

  private applyLayout(layout: Layout, previous: Layout | undefined): void {
    const { panel } = this;
    const { identity, opened, docked, desktop, conversationVisible, inSheet, elements } = layout;
    const frame = elements?.frame;
    const samePane = identity === previous?.identity && layout.presented && previous.presented;
    const manual =
      this.manualChange &&
      identity === previous?.identity &&
      layout.presented === previous.presented &&
      opened !== previous.opened;
    this.manualChange = false;
    const arriving =
      opened &&
      ((samePane && previous.waiting) || (this.entrancePending && !this.chat()?.cachedDetails));
    const liveRemoval = samePane && previous.opened && layout.waiting;
    if (opened && layout.sessionOpened) {
      this.entrancePending = false;
    }
    panel.toggleAttribute("data-restoring", desktop && !manual && !arriving);
    if (
      !opened ||
      (previous &&
        (identity !== previous.identity ||
          docked !== previous.docked ||
          layout.mobile !== previous.mobile ||
          inSheet !== previous.inSheet))
    ) {
      this.hide();
    }
    this.mountSurface(layout);
    panel.hidden = !opened;
    if (
      !layout.available &&
      previous?.available &&
      layout.presented &&
      this.focusedDetails === identity
    ) {
      this.focusedDetails = undefined;
      elements?.focusComposer?.();
    }
    if (opened || !desktop) {
      const inPlace = (desktop && conversationVisible) || docked || inSheet;
      panel.popover = inPlace ? null : "manual";
      panel.style.cssText = "";
      panel.classList.toggle("chat-details--docked", docked);
    }
    panel.toggleAttribute("data-open", opened);
    frame?.toggleAttribute("data-details-instant", panel.hasAttribute("data-instant"));
    frame?.toggleAttribute(
      "data-details-restoring",
      panel.hasAttribute("data-restoring") && !liveRemoval,
    );
    frame?.style.setProperty(
      "--chat-details-space",
      docked ? `${DETAILS_WIDTH + (desktop ? DETAILS_DESKTOP_INLINE_INSET : 0)}px` : "0px",
    );
    if (opened && (desktop || (!docked && !inSheet))) {
      this.measurePosition(layout, "opening")?.();
    }
    if (
      opened &&
      (!desktop || !conversationVisible) &&
      !docked &&
      !inSheet &&
      !panel.matches(":popover-open")
    ) {
      panel.showPopover({
        source: this.focusSource(layout.mobile, layout.externalTrigger, identity),
      });
    }
  }

  private hide(): void {
    this.progressMenu?.close("none");
    if (this.panel.matches(":popover-open")) {
      this.panel.hidePopover();
    }
  }

  private publishDockingWidth(width: number, presented: boolean, desktop: boolean): void {
    const wide = width >= DETAILS_DOCK_MIN_WIDTH;
    if (presented && width > 0 && !wide) {
      this.entrancePending = false;
    }
    this.wideEnough.set(wide);
    const layout = this.dockingLayout();
    if (desktop && layout) {
      this.chat()?.onDetailsSnapshot?.({ docking: { layout, wide: this.dockable(wide) } });
    }
  }

  private measurePosition(
    layout: Layout,
    phase?: "opening" | "side-transition",
    entries?: ResizeObserverEntry[],
  ): (() => void) | undefined {
    const { identity, opened, mobile, conversationVisible, desktop, presented, elements } = layout;
    if (layout.inSheet) {
      return undefined;
    }
    const { pane, frame } = elements ?? {};
    if (
      desktop &&
      !opened &&
      !layout.available &&
      conversationVisible &&
      this.emptySidebar() &&
      pane &&
      frame &&
      phase !== "side-transition" &&
      !frame.style.getPropertyValue("--chat-details-frame-width")
    ) {
      // Nothing is beside the conversation, so the pane alone says how much room there is.
      const size = entries?.find((entry) => entry.target === pane)?.borderBoxSize[0];
      return size ? () => this.publishDockingWidth(size.inlineSize, presented, true) : undefined;
    }
    const geometry = measureChatDetailsFrame({
      pane,
      frame,
      host: this.host,
      mobile,
      conversationVisible,
      isDesktop: desktop,
    });
    if (!geometry) {
      return undefined;
    }
    const { bounds, dockingWidth, applyFrameWidth } = geometry;
    if (applyFrameWidth && phase !== "opening") {
      return () => {
        applyFrameWidth();
        this.publishDockingWidth(dockingWidth, presented, desktop);
        if (opened) {
          scheduleLayout(this.destinationLayout, () => this.measureDestination());
        }
      };
    }
    applyFrameWidth?.();
    const writePosition = opened
      ? measureChatDetailsPosition(
          this.panel,
          bounds,
          desktop,
          mobile,
          conversationVisible,
          elements,
          this.docked,
          () => this.focusSource(mobile, layout.externalTrigger, identity),
        )
      : undefined;
    return () => {
      this.publishDockingWidth(dockingWidth, presented, desktop);
      writePosition?.();
    };
  }

  private position(layout: Layout, entries?: ResizeObserverEntry[]): void {
    this.measurePosition(layout, undefined, entries)?.();
  }

  private measureDestination(sideTransition = false): (() => void) | undefined {
    return untracked(() =>
      this.measurePosition(this.layout(), sideTransition ? "side-transition" : undefined),
    );
  }

  private reposition(entries?: ResizeObserverEntry[]): void {
    untracked(() => {
      const layout = this.layout();
      this.mountSurface(layout);
      this.position(layout, entries);
    });
  }

  private listen(): void {
    const viewportChanged = () => {
      if (!this.desktop() || this.opened()) {
        this.reposition();
      }
    };
    const viewport = window.visualViewport;
    const stops = [
      listen(window, "resize", viewportChanged),
      listen(document, "pointerdown", (event) => this.closeFromOutside(event)),
      listen(document, "focusin", (event) => {
        this.processReturn.set(undefined);
        this.focusedDetails = this.owns(event) ? this.identity() : undefined;
      }),
      listen(window, "keydown", (event) => this.closeWithEscape(event)),
      ...(viewport
        ? [listen(viewport, "resize", viewportChanged), listen(viewport, "scroll", viewportChanged)]
        : []),
    ];
    inject(DestroyRef).onDestroy(() => stops.forEach((stop) => stop()));
  }

  private owns(event: Event): boolean {
    const path = event.composedPath();
    return path.includes(this.host) || path.includes(this.panel);
  }

  private closeFromOutside(event: Event): void {
    this.processReturn.set(undefined);
    if (this.owns(event)) {
      return;
    }
    this.focusedDetails = undefined;
    const { target } = event;
    if (target instanceof Element && target.closest(".app-toast-lane--top-right")) {
      return;
    }
    const pane = this.elements()?.pane;
    const inSidePanel = event
      .composedPath()
      .some(
        (element) =>
          element instanceof Element &&
          element.classList.contains("sidebar-region__right-runtime") &&
          element.closest(".sidebar-region") === pane,
      );
    if (this.opened() && !this.mobileHost() && !this.docked() && !inSidePanel) {
      this.panel.removeAttribute("data-instant");
      this.closePanel();
    }
  }

  private closeWithEscape(event: Event): void {
    if (
      event instanceof KeyboardEvent &&
      event.key === "Escape" &&
      this.opened() &&
      (!this.docked() || this.panel.contains(document.activeElement)) &&
      !event.defaultPrevented &&
      !event
        .composedPath()
        .some((target) => target instanceof HTMLDialogElement && target.matches(":modal")) &&
      !this.progressMenu?.isOpen()
    ) {
      event.preventDefault();
      this.panel.setAttribute("data-instant", "");
      this.closePanel(true, true);
    }
  }

  private leave(): void {
    cancelLayout(this.destinationLayout);
    this.hide();
    const frame = this.elements()?.frame;
    frame?.style.removeProperty("--chat-details-space");
    frame?.style.removeProperty("--chat-details-frame-width");
    frame?.removeAttribute("data-details-instant");
    frame?.removeAttribute("data-details-restoring");
    this.surface.remove();
  }
}
