import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { pathForRoute } from "@ui/app-route-paths.ts";
import type { ApplicationContext } from "@ui/app/context-types.ts";
import type { MentionsCapability } from "@ui/app/mentions.ts";
import { isMobileNavLayout } from "@ui/app/mobile-nav-layout.ts";
import type { UpdateProgress } from "@ui/app/update-confirmation.ts";
import "@ui/components/menu-surface.ts";
import { registerModalSurface } from "@ui/components/overlay-registry.ts";
import { observeScrollState } from "@ui/components/scroll-state-observer.ts";
import type { SidebarAttentionDismissal } from "@ui/components/sidebar-attention-dismissals.ts";
import {
  type SidebarAttentionItem,
  type SidebarInboxEntry,
  sidebarInboxEntryMatchesTab,
  sidebarInboxTabCounts,
} from "@ui/components/sidebar-attention-entries.ts";
import { ISSUE_TABS, type IssueTab } from "@ui/components/sidebar-issues-tabs.ts";
import { registerSidebarAttentionEnglish } from "@ui/i18n/locales/en-sidebar-attention.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { bindSheetDismissGesture, slideSheetOut } from "@ui/lib/motion/sheet-dismiss.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { createTimeout } from "../../core/adapters/timers";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { storeSignal } from "../../core/state/store-signal";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { Menu, type MenuEntries, type MenuSelectEvent } from "../../shared/floating/menu";
import { MenuTrigger } from "../../shared/floating/menu-trigger.directive";
import { HubTabs, type HubTab } from "../../shared/settings-kit/hub-tabs";
import { Button } from "../../shared/ui/button";
import { IconButton } from "../../shared/ui/icon-button";
import { iconFor } from "../../shared/ui/icons";
import { Spinner } from "../../shared/ui/spinner";
import { createApprovalDecisionPresentation } from "../approvals/approval-decision-presentation";
import type { SidebarApprovalDecision } from "../approvals/sidebar-approval-row";
import {
  SidebarAttentionFocus,
  SidebarAttentionFocusTarget,
} from "../approvals/sidebar-attention-focus";
import { SidebarApprovalItem } from "./sidebar-approval-item";
import type { SidebarAttentionPanelPosition } from "./sidebar-attention-panel-position";
import {
  createSidebarMentionExit,
  inboxEntryIdentity,
  type SidebarInboxRow,
} from "./sidebar-inbox-rows";
import { SidebarIssueItem } from "./sidebar-issue-item";
import { SidebarMentionItem } from "./sidebar-mention-item";
import { SidebarOutboxItem } from "./sidebar-outbox-item";
import { SidebarUpdateSurface } from "./sidebar-update-surface";

export { openSidebarAttentionItem } from "./open-sidebar-attention-item";
export { sidebarAttentionPanelPosition } from "./sidebar-attention-panel-position";

registerEnglishCatalog(registerSidebarAttentionEnglish);

export type SidebarAttentionPanelProps = {
  readonly entries: readonly SidebarInboxEntry[];
  /** What ShellRegistration.activateAttention() resolves to. */
  readonly mentionSource: MentionsCapability;
  readonly panelPosition: SidebarAttentionPanelPosition;
  readonly watchUpdateProgress?: (listener: (progress: UpdateProgress) => void) => () => void;
  readonly onClose: () => void;
  readonly onDismiss: (dismissal: SidebarAttentionDismissal) => void;
  readonly onNavigate: ApplicationContext["navigate"];
  readonly onOpen: (item: SidebarAttentionItem) => void;
};

/** Makes the element of ui/src, which shows its content above the page, known to the templates. */
@Directive({ selector: "openclaw-menu-surface" })
class MenuSurface {}

const SLOW_LOADING_MS = 300;

/** The inbox: requests, alerts, updates and mentions. Load it when its button is used. */
@Component({
  selector: "app-sidebar-attention-panel",
  imports: [
    Button,
    HubTabs,
    IconButton,
    IconDirective,
    Menu,
    MenuSurface,
    MenuTrigger,
    SidebarApprovalItem,
    SidebarAttentionFocusTarget,
    SidebarIssueItem,
    SidebarMentionItem,
    SidebarOutboxItem,
    SidebarUpdateSurface,
    Spinner,
    TranslatePipe,
  ],
  providers: [SidebarAttentionFocus],
  templateUrl: "./sidebar-attention-panel.html",
  styleUrls: ["./styles/sidebar-issues-panel.css", "./styles/sidebar-issues-rows.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarAttentionPanel {
  readonly props = input.required<SidebarAttentionPanelProps>();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly injector = inject(Injector);
  private readonly focus = inject(SidebarAttentionFocus);
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>("panel");
  private readonly list = viewChild.required<ElementRef<HTMLElement>>("list");
  private readonly backdrop = viewChild.required<ElementRef<HTMLElement>>("backdrop");
  private readonly grabber = viewChild.required<ElementRef<HTMLElement>>("grabber");
  private readonly actions = viewChild.required(Menu);

  protected readonly icons = {
    more: iconFor("moreHorizontal"),
    close: iconFor("x"),
    inbox: iconFor("inbox"),
  };
  /** On a phone the inbox is a sheet from the bottom edge, over everything else. */
  protected readonly sheet = isMobileNavLayout();
  protected readonly selectedTab = signal<IssueTab>("all");
  protected readonly overflow = signal({ above: false, below: false });
  protected readonly approvalDecision = createApprovalDecisionPresentation();
  private focused: { readonly element: HTMLElement; readonly row: number } | null = null;
  private closing = false;
  private destroyed = false;

  private readonly gateway = storeSignal(this.context.gateway, () => {
    const { connectionRevision, snapshot } = this.context.gateway;
    return { connectionRevision, snapshot };
  });
  private readonly mentions = signal<MentionsCapability["snapshot"] | null>(null);
  protected readonly mentionStatus = computed(
    () => this.mentions() ?? this.props().mentionSource.snapshot,
  );

  protected readonly tabs = computed((): HubTab<IssueTab>[] => {
    const counts = sidebarInboxTabCounts(this.props().entries);
    return ISSUE_TABS.map((value) => ({
      value,
      label: t(`attention.tabs.${value}`),
      count: counts[value] || undefined,
    }));
  });
  private readonly visibleEntries = computed(() =>
    this.props().entries.filter((entry) => sidebarInboxEntryMatchesTab(entry, this.selectedTab())),
  );
  protected readonly canDismissMentions = computed(() =>
    canCallGatewayMethod(this.gateway().snapshot, "mentions.dismiss", "operator.read"),
  );
  private readonly dismissals = computed(() =>
    this.visibleEntries().flatMap((entry) => entry.dismissal ?? []),
  );
  private readonly mentionDismissals = computed(() =>
    this.canDismissMentions()
      ? this.visibleEntries().flatMap((entry) =>
          entry.type === "mention" && !this.mentionStatus().dismissing.includes(entry.mention.id)
            ? entry.mention.id
            : [],
        )
      : [],
  );
  protected readonly menuItems = computed((): MenuEntries => [
    {
      id: "notifications",
      label: t("attention.mentions.notifications"),
      icon: iconFor("settings"),
      href: pathForRoute("notifications", this.context.basePath),
    },
    ...(this.dismissals().length > 0 || this.mentionDismissals().length > 0
      ? [
          {
            id: "dismiss-shown",
            label: t("attention.dismissShown"),
            icon: iconFor("checkCheck"),
          },
        ]
      : []),
  ]);

  protected readonly mentionsTab = computed(() => this.selectedTab() === "mentions");
  private readonly mentionsShown = computed(
    () =>
      this.gateway().snapshot.phase === "connected" &&
      (this.mentionsTab() || this.selectedTab() === "all"),
  );
  protected readonly mentionsLoading = computed(
    () =>
      this.mentionsShown() &&
      this.mentionStatus().phase === "loading" &&
      this.visibleEntries().length === 0,
  );
  /** The loading has lasted, so say so. A short one would only flicker. */
  protected readonly loadingDue = signal(false);
  protected readonly mentionNotice = computed((): "error" | "unavailable" | null => {
    const { error, phase } = this.mentionStatus();
    if (!this.mentionsShown()) {
      return null;
    }
    return error !== null
      ? "error"
      : this.mentionsTab() && phase === "unavailable"
        ? "unavailable"
        : null;
  });

  private readonly hello = computed(() => this.gateway().snapshot.hello);
  private readonly profile = computed(() => this.gateway().snapshot.selfUser?.identity?.id);
  private readonly exitScope = computed(() => ({
    tab: this.selectedTab(),
    hello: this.hello(),
    profile: this.profile(),
  }));
  protected readonly exit = createSidebarMentionExit({
    mentions: () => this.props().mentionSource,
    focus: this.focus,
    list: () => this.list().nativeElement,
    scope: this.exitScope,
    rows: computed((): SidebarInboxRow[] => {
      const { connectionRevision, snapshot } = this.gateway();
      return this.visibleEntries().map((entry) => ({
        entry,
        identity: inboxEntryIdentity(entry, connectionRevision, snapshot.client?.recoveryScope),
      }));
    }),
    failed: () => this.mentionStatus().error !== null,
  });

  constructor() {
    const { overlays } = this.context;
    const destroyRef = inject(DestroyRef);

    effect((onCleanup) => {
      const { mentionSource } = this.props();
      const read = () => this.mentions.set(mentionSource.snapshot);
      const stop = untracked(() => mentionSource.subscribe(read));
      untracked(read);
      onCleanup(() => stop());
    });
    createTimeout(
      () => this.loadingDue.set(true),
      () => (this.mentionsLoading() ? SLOW_LOADING_MS : undefined),
    );
    effect(() => {
      if (!this.mentionsLoading()) {
        this.loadingDue.set(false);
      }
    });
    let observation: ReturnType<typeof observeScrollState> | undefined;
    afterRenderEffect(() => {
      const list = this.list().nativeElement;
      observation = observeScrollState(list, () => this.updateOverflow());
    });
    // The rows change the height of the content, which the observer of the list does not see.
    afterRenderEffect(() => {
      this.exit.rows();
      observation?.schedule();
      untracked(() => this.keepFocus());
    });
    destroyRef.onDestroy(() => observation?.disconnect());

    destroyRef.onDestroy(
      overlays.subscribe((snapshot) => {
        if (!snapshot.approvalBusy) {
          this.approvalDecision.retire();
        }
      }),
    );
    afterNextRender(() => {
      const panel = this.panel().nativeElement;
      destroyRef.onDestroy(registerModalSurface(panel));
      if (this.sheet) {
        destroyRef.onDestroy(
          bindSheetDismissGesture({
            surface: panel,
            handle: this.grabber().nativeElement,
            backdrop: () => this.backdrop().nativeElement,
            dismiss: () => this.props().onClose(),
          }),
        );
      }
      this.list().nativeElement.focus();
    });
    destroyRef.onDestroy(() => {
      this.destroyed = true;
      this.approvalDecision.retire();
    });
  }

  protected selectTab(tab: IssueTab): void {
    this.selectedTab.set(tab);
    afterNextRender(
      () => {
        this.list().nativeElement.scrollTop = 0;
        this.updateOverflow();
      },
      { injector: this.injector },
    );
  }

  protected isLeaving(id: string): boolean {
    return this.exit.isLeaving(id) || this.mentionStatus().dismissing.includes(id);
  }

  /** From the backdrop: on a phone the sheet slides away first. */
  protected leave(): void {
    if (this.closing) {
      return;
    }
    this.closing = true;
    const gone = isMobileNavLayout()
      ? slideSheetOut(this.panel().nativeElement, this.backdrop().nativeElement)
      : Promise.resolve();
    void gone.then(() => !this.destroyed && this.props().onClose());
  }

  protected press(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      // The first Escape belongs to the menu in the header.
      if (!event.defaultPrevented && !this.actions().isOpen()) {
        event.preventDefault();
        this.props().onClose();
      }
      return;
    }
    if (event.key !== "Tab") {
      return;
    }
    const controls = this.focus.controls();
    const [first] = controls;
    const last = controls.at(-1);
    const { activeElement } = document;
    if (event.shiftKey && activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  protected readonly openNotifications = () => this.props().onNavigate("notifications");

  protected chooseAction({ detail }: MenuSelectEvent): void {
    if (detail.id !== "dismiss-shown") {
      return;
    }
    const mentions = this.mentionDismissals();
    for (const dismissal of this.dismissals()) {
      this.props().onDismiss(dismissal);
    }
    if (mentions.length > 0) {
      this.exit.dismiss(mentions);
    }
  }

  protected dismiss({ dismissal }: SidebarInboxEntry): void {
    if (dismissal) {
      this.props().onDismiss(dismissal);
    }
  }

  protected async decide({ event, approvalId, decision }: SidebarApprovalDecision): Promise<void> {
    const target = event.currentTarget;
    if (!(target instanceof HTMLElement)) {
      return;
    }
    // The buttons turn off until the answer comes. Without the focus the keys of the inbox stop.
    const row = this.focus.rows()[this.rowIndexOf(target)];
    const run = this.approvalDecision.run(
      this.context.overlays.decideApproval(decision, approvalId),
    );
    row?.focus({ preventScroll: true });
    await run;
    if (this.destroyed) {
      return;
    }
    afterNextRender(
      () => {
        // The gateway refused it.
        if (target.isConnected && document.activeElement === row) {
          target.focus();
        }
      },
      { injector: this.injector },
    );
  }

  protected rememberFocus({ target }: FocusEvent): void {
    this.focused =
      target instanceof HTMLElement ? { element: target, row: this.rowIndexOf(target) } : null;
  }

  private rowIndexOf(element: HTMLElement): number {
    return this.focus
      .rows()
      .findLastIndex(
        (row) =>
          row.contains(element) ||
          (row.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      );
  }

  /** The row with the focus is gone: decided here, or by someone else. */
  private keepFocus(): void {
    if (
      !this.focused ||
      this.focused.element.isConnected ||
      document.activeElement !== document.body
    ) {
      return;
    }
    const rows = this.focus.rows();
    const next = rows[Math.min(Math.max(this.focused.row, 0), rows.length - 1)];
    (next ?? this.list().nativeElement).focus();
  }

  private updateOverflow(): void {
    const { scrollTop, scrollHeight, clientHeight } = this.list().nativeElement;
    const above = scrollTop > 2;
    const below = scrollHeight - scrollTop - clientHeight > 2;
    this.overflow.update((current) =>
      current.above === above && current.below === below ? current : { above, below },
    );
  }
}
