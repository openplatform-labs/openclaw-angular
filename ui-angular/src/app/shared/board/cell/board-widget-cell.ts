import { NgTemplateOutlet } from "@angular/common";
import {
  afterRenderEffect,
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { BoardGetParams } from "@openclaw/gateway-protocol";
import type { BoardWidgetCellCallbacks } from "@ui/components/board/board-widget-cell-options.ts";
import { registerBoardDocumentEnglish } from "@ui/i18n/locales/en-board-document.ts";
import { registerBoardEnglish } from "@ui/i18n/locales/en-board.ts";
import {
  BOARD_DOCUMENT_AUTO_MAX_ROWS,
  type BoardGridDirection,
  type BoardGridRect,
  boardChromeRowPx,
  exactBoardWidgetHeightPx,
} from "@ui/lib/board/grid.ts";
import type { BoardTab, BoardWidget } from "@ui/lib/board/types.ts";
import type { BoardGrantDecision, BoardWidgetFrameUrl } from "@ui/lib/board/view-types.ts";
import { getPluginWidgetKindContribution } from "@ui/lib/board/widgets/index.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { showToast } from "@ui/lib/toast.ts";
import { createIntersectionObserver } from "../../../core/adapters/observers";
import { sameScope } from "../../../core/adapters/owner-context";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { Button } from "../../ui/button";
import { injectBoardApplication } from "../application";
import { BoardWidgetSandboxUnavailableError } from "../frame/frame-failure";
import { BoardWidgetFrame, type BoardWidgetFrameView } from "../frame/widget-frame";
import { createBoardWidgetFrame } from "../frame/widget-frame-owner";
import { BoardMcpAppContent } from "../mcp-app/mcp-app-content";
import { createBoardMcpAppLifecycle } from "../mcp-app/mcp-app-lifecycle";
import { boardSizePreset } from "../view/board-size-preset";
import { BoardGrantedBadge, BoardPendingCapabilities } from "./widget-capabilities";
import { BoardWidgetError } from "./widget-error";
import { BoardWidgetMenu } from "./widget-menu";
import { BoardWidgetPlugin } from "./widget-plugin";

registerEnglishCatalog(registerBoardDocumentEnglish);
registerEnglishCatalog(registerBoardEnglish);

const NO_APP = { state: undefined, active: false, loading: false, nearVisible: false };
const DIRECTIONS: Partial<Record<string, BoardGridDirection>> = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
};

type FrameContent = { readonly view?: BoardWidgetFrameView; readonly failure?: unknown };

/**
 * One widget of a board: its place, its bar with the menu, and its content by kind. A widget that
 * wants to reach something shows the question for it until somebody has allowed it.
 *
 * Port of ui/src/components/board/board-widget-cell.solid.tsx.
 */
@Component({
  selector: "openclaw-board-widget-cell",
  imports: [
    BoardGrantedBadge,
    BoardMcpAppContent,
    BoardPendingCapabilities,
    BoardWidgetError,
    BoardWidgetFrame,
    BoardWidgetMenu,
    BoardWidgetPlugin,
    Button,
    NgTemplateOutlet,
    TranslatePipe,
  ],
  templateUrl: "./board-widget-cell.html",
  styleUrls: [
    "../styles/board-widget.css",
    "../styles/board-widget-hover.css",
    "../styles/board-widget-notices.css",
  ],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BoardWidgetCell {
  /** What the board knows the cell by, also while its widget changes. */
  readonly cellKey = input("");
  readonly widget = input<BoardWidget>();
  /** The widget with a change that the gateway has not confirmed yet. */
  readonly layoutPreview = input<BoardWidget>();
  readonly boardRevision = input(0);
  readonly rect = input<BoardGridRect>();
  readonly contentHeightPx = input<number>();
  readonly fitAutoContent = input(false, { transform: booleanAttribute });
  /** The widget is the whole page: without a bar. */
  readonly pageChrome = input(false, { transform: booleanAttribute });
  /** The widget is a page of a plugin: with a bar, but it cannot be moved. */
  readonly fillsPage = input(false, { transform: booleanAttribute });
  readonly tabs = input<readonly BoardTab[]>([]);
  readonly session = input<BoardGetParams>({ sessionKey: "" });
  readonly sessionKey = input("");
  readonly widgetFrameUrl = input<BoardWidgetFrameUrl>();
  readonly callbacks = input<BoardWidgetCellCallbacks>();
  readonly active = input(true);
  readonly bridgeEnabled = input(true);
  readonly dragging = input(false, { transform: booleanAttribute });
  readonly focusTabIndex = input(-1);
  readonly positionInSet = input(1);
  readonly setSize = input(1);
  readonly busy = input(false, { transform: booleanAttribute });
  readonly canMutate = input(true);
  readonly canGrant = input(true);
  /** The outline of the whole board lies over this cell. */
  readonly loadingCovered = input(false, { transform: booleanAttribute });

  readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly application = injectBoardApplication();
  private readonly root = viewChild<ElementRef<HTMLElement>>("root");
  private readonly menu = viewChild(BoardWidgetMenu);
  private readonly appContent = viewChild(BoardMcpAppContent);
  private connected = true;

  // ------------------------------------------------------------------------------ What is drawn

  /** The widget again with every revision of the board, which may have changed it in place. */
  private readonly current = computed(
    () => {
      this.boardRevision();
      return this.widget();
    },
    { equal: () => false },
  );
  /** The same for the parts of the cell, which only see that they get another object. */
  protected readonly drawn = linkedSignal<BoardWidget | undefined, BoardWidget | undefined>({
    source: this.current,
    computation: (widget, previous) =>
      widget && widget === previous?.source ? { ...widget } : widget,
  });
  protected readonly label = computed(() => this.current()?.title || this.current()?.name || "");
  protected readonly contribution = computed(() => {
    const widget = this.current();
    return widget?.contentKind === "plugin" && !widget.frameUrl
      ? getPluginWidgetKindContribution(
          widget.pluginKind,
          this.application.gateway()?.hello?.controlUiWidgetKinds ?? [],
        )
      : null;
  });
  protected readonly presentation = computed(() => {
    const widget = this.current();
    return widget?.contentKind === "html" || widget?.frameUrl
      ? (widget.presentation ?? "card")
      : undefined;
  });
  protected readonly fixedReport = computed(
    () => this.current()?.heightMode === "fixed" && this.contribution()?.kind === "session:report",
  );
  /** A long report is drawn once it comes near the visible part of the page. */
  protected readonly reportEntered = signal(false);
  private readonly needsGrantNotice = computed(() => {
    const grantState = this.current()?.grantState;
    return grantState === "pending" || grantState === "rejected";
  });
  protected readonly exactHeight = computed(() => {
    const widget = this.layoutPreview() ?? this.current();
    if (!widget || this.dragging() || this.pageChrome() || this.current()?.contentKind !== "html") {
      return null;
    }
    // Follows the pointer that the device has, which decides about the bar.
    this.rect();
    const height = exactBoardWidgetHeightPx(
      widget,
      this.contentHeightPx(),
      boardChromeRowPx(),
      this.fitAutoContent() ? BOARD_DOCUMENT_AUTO_MAX_ROWS : undefined,
    );
    return height === undefined ? null : `calc(${height}px - var(--board-widget-height-trim, 0px))`;
  });

  // ---------------------------------------------------------------------- The frame and the app

  private readonly needsResources = linkedSignal<boolean, boolean>({
    source: () => {
      const widget = this.current();
      return (
        widget?.contentKind === "html" ||
        widget?.contentKind === "mcp-app" ||
        Boolean(widget?.frameUrl || widget?.viewTicket)
      );
    },
    computation: (needed, previous) => needed || (previous?.value ?? false),
  });
  protected readonly resources = computed(() =>
    this.needsResources() ? untracked(() => this.createResources()) : undefined,
  );
  private readonly frameState = subscribableSignal(
    () => this.resources()?.frame,
    (frame) => frame,
  );
  private readonly renderedApp = linkedSignal<boolean, boolean>({
    source: () => this.current()?.contentKind === "mcp-app",
    computation: (isApp, previous) => isApp || (previous?.value ?? false),
  });
  protected readonly app = computed(() => this.resources()?.appView.snapshot() ?? NO_APP);
  private readonly gatewayBinding = computed(
    () => {
      const snapshot = this.application.gateway();
      return [
        snapshot?.phase,
        snapshot?.client,
        snapshot?.hello,
        snapshot?.restartPending,
        snapshot?.suspensionPhase,
        this.application.connectionRevision(),
      ];
    },
    { equal: sameScope },
  );

  protected readonly body = computed(() => {
    const widget = this.current();
    if (this.frameState()?.error) {
      return "error";
    }
    if (this.resources() && this.renderedApp()) {
      return "app";
    }
    if (this.needsGrantNotice()) {
      return "access";
    }
    if (widget?.contentKind === "plugin" && !widget.frameUrl) {
      return "plugin";
    }
    return this.frameContent().failure === undefined ? "frame" : "error";
  });
  /** The page of the widget, or why it must not be shown. Asked only when it has its turn. */
  private readonly frameContent = computed((): FrameContent => {
    const widget = this.current();
    const frame = this.frameState();
    this.gatewayBinding();
    this.widgetFrameUrl();
    this.loadingCovered();
    if (!widget || !frame) {
      return {};
    }
    try {
      return { view: untracked(() => frame.prepareView(widget)) };
    } catch (failure) {
      return { failure };
    }
  });
  protected readonly frameView = computed(() => this.frameContent().view);
  protected readonly frameFailure = computed(
    () => this.frameState()?.error || this.frameContent().failure,
  );
  protected readonly frameRetryable = computed(
    () =>
      !this.frameState()?.error &&
      this.frameContent().failure instanceof BoardWidgetSandboxUnavailableError,
  );
  private readonly frameRefused = computed(
    () => this.body() === "error" && !this.frameState()?.error && this.frameFailure() !== undefined,
  );

  // -------------------------------------------------------------------------------- Its actions

  private readonly actionBinding = computed(
    () => {
      const widget = this.current();
      return [this.boardRevision(), widget?.name, widget?.instanceId, widget?.revision];
    },
    { equal: sameScope },
  );
  protected readonly actionPending = signal(false);
  /** Belongs to the widget as it was: the next revision has not failed. */
  protected readonly actionFailure = linkedSignal<unknown, string>({
    source: this.actionBinding,
    computation: () => "",
  });
  protected readonly unavailable = computed(
    () => this.busy() || this.actionPending() || !this.canMutate(),
  );
  protected readonly scrollable = computed(() => {
    const widget = this.current();
    return (
      this.frameRefused() ||
      this.actionFailure() !== "" ||
      this.needsGrantNotice() ||
      widget?.contentKind === "mcp-app" ||
      (widget?.contentKind === "plugin" && !widget.frameUrl)
    );
  });

  constructor() {
    createIntersectionObserver(
      () => {
        const root = this.root()?.nativeElement;
        return this.fixedReport() && !this.reportEntered() && root ? [root] : [];
      },
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          this.reportEntered.set(true);
        }
      },
      { rootMargin: "300px" },
    );
    let previousWidget: BoardWidget | undefined;
    afterRenderEffect(() => {
      const widget = this.widget();
      const frame = this.resources()?.frame;
      this.boardRevision();
      this.active();
      this.gatewayBinding();
      untracked(() => {
        if (previousWidget && previousWidget !== widget) {
          frame?.widgetChanged(previousWidget, widget);
        }
        previousWidget = widget;
        frame?.activityChanged();
      });
    });
    afterRenderEffect(() => {
      const root = this.root()?.nativeElement ?? null;
      const resources = this.resources();
      const callbacks = this.callbacks();
      const covered = this.loadingCovered();
      this.frameState();
      this.body();
      this.widget();
      this.boardRevision();
      this.sessionKey();
      this.gatewayBinding();
      this.active();
      this.bridgeEnabled();
      this.widgetFrameUrl();
      untracked(() => {
        resources?.appView.synchronize(callbacks, root);
        resources?.frame.update();
        if (covered && this.presentationReady) {
          callbacks?.presentationReady?.();
        }
      });
    });
    inject(DestroyRef).onDestroy(() => {
      this.connected = false;
      untracked(this.resources)?.frame.disconnect();
    });
  }

  // ------------------------------------------------------------------------------- For the board

  get name(): string | undefined {
    return untracked(this.widget)?.name;
  }

  /** There is something to see, so the outline of the board may go. */
  get presentationReady(): boolean {
    return untracked(
      () =>
        !this.widget()?.viewTicket ||
        this.needsGrantNotice() ||
        this.frameRefused() ||
        (this.resources()?.frame.presentationReady ?? false),
    );
  }

  focusWidget(): void {
    this.root()?.nativeElement.focus();
  }

  selectMenuItem(value: string | undefined): void {
    const widget = this.widget();
    const callbacks = this.callbacks();
    if (!widget || !callbacks || !this.active() || !this.canMutate()) {
      return;
    }
    if (value === "remove") {
      this.removeWidget();
    } else if (value?.startsWith("move:")) {
      this.run(() => callbacks.moveToTab(widget, value.slice(5)));
    } else if (value?.startsWith("resize:")) {
      const size = boardSizePreset(value.slice(7));
      if (size) {
        this.run(() => callbacks.resizeTo(widget, size.w, size.h, "preset"));
      }
    } else if (value === "height:auto") {
      this.run(() =>
        callbacks.setHeightMode(widget, widget.heightMode !== "fixed" ? "fixed" : "auto"),
      );
    }
  }

  /** Lets an app save its state before the board goes. */
  async teardown(): Promise<void> {
    await this.appContent()?.element()?.teardown();
  }

  restartAfterTeardown(): void {
    this.appContent()?.element()?.restartAfterTeardown();
  }

  // ------------------------------------------------------------------------------ In the template

  protected removeWidget(): void {
    const widget = this.widget();
    const callbacks = this.callbacks();
    if (widget && callbacks) {
      this.run(() => callbacks.remove(widget));
    }
  }

  protected grant(decision: BoardGrantDecision): void {
    const widget = this.widget();
    const callbacks = this.callbacks();
    if (widget && callbacks) {
      const root = this.root()?.nativeElement;
      // The buttons go with the answer, and would take the focus with them.
      if (root?.contains(document.activeElement)) {
        root.focus({ preventScroll: true });
      }
      this.run(
        () => callbacks.grant(widget.name, decision),
        t(decision === "granted" ? "board.widget.allowFailed" : "board.widget.rejectFailed"),
      );
    }
  }

  protected appRetired(): void {
    if (this.widget()?.contentKind !== "mcp-app") {
      this.renderedApp.set(false);
    }
  }

  protected keyDown(event: KeyboardEvent): void {
    const direction = DIRECTIONS[event.key];
    const widget = this.widget();
    const callbacks = this.callbacks();
    if (
      event.target !== event.currentTarget ||
      !this.canMutate() ||
      this.pageChrome() ||
      !direction ||
      !widget ||
      !callbacks
    ) {
      return;
    }
    event.preventDefault();
    if (event.altKey) {
      this.run(() => callbacks.nudge(widget, direction));
    } else {
      callbacks.focus(widget, direction);
    }
  }

  /** One action at a time. Its error stands in the widget, and in a message for a grant. */
  private run(action: () => Promise<void>, failureMessage?: string): void {
    if (this.actionPending() || this.busy()) {
      return;
    }
    const binding = this.actionBinding();
    this.actionPending.set(true);
    this.actionFailure.set("");
    this.menu()?.close();
    const completion = (async () => {
      try {
        await action();
      } finally {
        this.actionPending.set(false);
      }
    })();
    completion.catch((error: unknown) => {
      if (this.connected && this.actionBinding() === binding) {
        this.actionFailure.set(formatUiError(error));
      }
      if (failureMessage) {
        showToast({ severity: "error", message: failureMessage });
      }
    });
  }

  private createResources() {
    const { context } = this.application;
    const connected = () => this.connected;
    const active = () => this.active();
    const widget = () => this.widget();
    return {
      appView: createBoardMcpAppLifecycle(
        { active, connected, sessionKey: () => this.sessionKey(), widget },
        this.injector,
      ),
      frame: createBoardWidgetFrame({
        active,
        connected,
        loadingCovered: () => this.loadingCovered(),
        bridgeEnabled: () => this.bridgeEnabled(),
        context: () => context,
        refreshFrame: () => this.callbacks()?.frameLoadFailed,
        reportContentHeight: (name, height) => this.callbacks()?.reportContentHeight(name, height),
        scrollBy: (top) =>
          this.element.closest("openclaw-board-view")?.scrollBy({ top, behavior: "auto" }),
        resolveFrameUrl: () => this.widgetFrameUrl(),
        widget,
      }),
    };
  }
}
