import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import type { NavigationRouteId } from "@ui/app-navigation.ts";
import type { ApplicationContext } from "@ui/app/context-types.ts";
import type { MentionsCapability } from "@ui/app/mentions.ts";
import type { UpdateProgress } from "@ui/app/update-confirmation.ts";
import {
  type SidebarAttentionItem,
  sidebarInboxTabCounts,
} from "@ui/components/sidebar-attention-entries.ts";
import { registerSidebarAttentionEnglish } from "@ui/i18n/locales/en-sidebar-attention.ts";
import { createIdleImport } from "@ui/lib/idle-import.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { showToast } from "@ui/lib/toast.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { storeSignal } from "../../core/state/store-signal";
import { IconDirective } from "../../shared/carbon/icon.directive";
import { iconFor } from "../../shared/ui/icons";
import { ShellRegistration } from "../root/shell-registration.service";
import { OPEN_OWNER_INBOX_ACTION } from "./owner-inbox-action.token";
import { SidebarAttentionElement } from "./sidebar-attention.element";
import type { SidebarAttentionPanelProps } from "./sidebar-attention-panel";
import type { SidebarAttentionPanelPosition } from "./sidebar-attention-panel-position";

registerEnglishCatalog(registerSidebarAttentionEnglish);

type PanelModule = typeof import("./sidebar-attention-panel");

/**
 * The button of the inbox with the number of entries that wait for the user. The inbox itself loads
 * with the first use of the button. `openclaw-sidebar-attention` has `dismissPanel()`.
 */
@Component({
  selector: "openclaw-sidebar-attention",
  imports: [IconDirective, NgComponentOutlet],
  template: `
    <span class="sr-only" role="status" aria-live="polite">{{ label() }}</span>
    <button
      type="button"
      class="sidebar-issues-button"
      aria-haspopup="dialog"
      aria-controls="sidebar-issues-panel"
      [attr.aria-expanded]="panel() !== null"
      [attr.aria-label]="label()"
      [disabled]="!connected() && entries().length === 0"
      (pointerenter)="preload()"
      (focus)="preload()"
      (pointerdown)="preload()"
      (click)="toggle($event)"
    >
      <span class="sidebar-issues-button__icon" aria-hidden="true">
        <svg [appIcon]="icon"></svg>
      </span>
      @if (count() > 0) {
        <span class="sidebar-issues-button__count" aria-hidden="true">{{
          count() > 9 ? "9+" : count()
        }}</span>
      }
    </button>
    @if (panel(); as open) {
      <ng-container
        [ngComponentOutlet]="open.module.SidebarAttentionPanel"
        [ngComponentOutletInputs]="{ props: panelProps() }"
      />
    }
  `,
  styleUrls: ["./styles/sidebar-issues-button.css", "./styles/sidebar-attention-floating.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarAttention {
  /** The number from the last visit, until the entries have loaded. */
  readonly cachedCount = input<number>();
  /** Another page closes the inbox. */
  readonly activeRouteId = input<NavigationRouteId>();
  /** Replaces the navigation of the application, as the sidebar does to close its drawer. */
  readonly navigate = input<ApplicationContext["navigate"]>();
  readonly watchUpdateProgress =
    input<(listener: (progress: UpdateProgress) => void) => () => void>();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly openOwnerInboxAction = inject(OPEN_OWNER_INBOX_ACTION);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  protected readonly icon = iconFor("inbox");
  protected readonly entries = storeSignal(
    this.context.sidebarAttention,
    () => this.context.sidebarAttention.entries,
  );
  protected readonly connected = storeSignal(
    this.context.gateway,
    () => this.context.gateway.snapshot.phase === "connected",
    { equal: Object.is },
  );
  protected readonly count = computed(
    () => this.cachedCount() ?? sidebarInboxTabCounts(this.entries()).all,
  );
  protected readonly label = computed(() =>
    t(this.count() === 1 ? "attention.issueCount" : "attention.issueCountPlural", {
      count: String(this.count()),
    }),
  );

  protected readonly panel = signal<{
    module: PanelModule;
    mentions: MentionsCapability;
    trigger: HTMLElement;
    position: SidebarAttentionPanelPosition;
  } | null>(null);
  protected readonly panelProps = computed((): SidebarAttentionPanelProps | null => {
    const panel = this.panel();
    return (
      panel && {
        entries: this.entries(),
        mentionSource: panel.mentions,
        panelPosition: panel.position,
        watchUpdateProgress: this.watchUpdateProgress(),
        onClose: this.closeAndReturn,
        onDismiss: this.context.sidebarAttention.dismiss,
        onNavigate: this.navigateAway,
        onOpen: this.open,
      }
    );
  });

  private readonly registration = inject(ShellRegistration);
  private readonly store = createIdleImport(() => this.registration.activateAttention());
  private readonly code = createIdleImport(() => import("./sidebar-attention-panel"));
  /** Another number ends what was asked for before: a load, or the answer to an alert. */
  private generation = 0;
  private loading = false;
  private destroyed = false;

  constructor() {
    // Fills the badge. Without it the number of the last visit stays.
    this.store.load().catch(() => undefined);
    effect(() => {
      this.activeRouteId();
      untracked(() => this.close());
    });
    const stops = [
      listen(document, "pointerdown", (event) => this.pressOutside(event), true),
      listen(document, "keydown", (event) => this.pressEscape(event), true),
      listen(window, "blur", () => this.leaveWindow()),
    ];
    if (this.host instanceof SidebarAttentionElement) {
      this.host.controller = {
        dismiss: () => {
          const wasOpen = this.panel() !== null;
          this.close();
          return wasOpen;
        },
      };
    }
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.generation += 1;
      if (this.host instanceof SidebarAttentionElement) {
        this.host.controller = undefined;
      }
      stops.forEach((stop) => stop());
      this.store.dispose();
      this.code.dispose();
    });
  }

  protected preload(): void {
    this.code.load().catch(() => undefined);
    this.store.load().catch(() => undefined);
  }

  protected toggle(event: MouseEvent): void {
    if (this.panel()) {
      this.closeAndReturn();
    } else if (event.currentTarget instanceof HTMLElement) {
      void this.show(event.currentTarget);
    }
  }

  private async show(trigger: HTMLElement): Promise<void> {
    const generation = (this.generation += 1);
    this.loading = true;
    try {
      const [module, mentions] = await Promise.all([this.code.load(), this.store.load()]);
      if (this.isCurrent(generation) && mentions) {
        const position = module.sidebarAttentionPanelPosition(trigger);
        this.panel.set({ module, mentions, trigger, position });
      }
    } catch {
      if (this.isCurrent(generation)) {
        showToast({
          message: `${t("lazyView.errorTitle")} ${t("lazyView.staleSubtitle")}`,
          severity: "error",
        });
      }
    } finally {
      if (generation === this.generation) {
        this.loading = false;
      }
    }
  }

  private close(): void {
    this.generation += 1;
    this.loading = false;
    this.panel.set(null);
  }

  private readonly closeAndReturn = (): void => {
    const trigger = this.panel()?.trigger;
    this.close();
    trigger?.focus();
  };

  private readonly navigateAway: ApplicationContext["navigate"] = (route, options) => {
    this.close();
    (this.navigate() ?? this.context.navigate)(route, options);
  };

  private readonly open = (item: SidebarAttentionItem): void => {
    const module = this.panel()?.module;
    this.close();
    const { generation } = this;
    void module?.openSidebarAttentionItem(item, {
      context: this.context,
      navigate: this.navigate(),
      openOwnerInboxAction: this.openOwnerInboxAction,
      isCurrent: () => this.isCurrent(generation),
    });
  };

  private isCurrent(generation: number): boolean {
    return !this.destroyed && this.host.isConnected && generation === this.generation;
  }

  private pressOutside(event: Event): void {
    if (!event.composedPath().includes(this.host)) {
      this.close();
    }
  }

  /** While the inbox loads. Once open it handles the key itself. */
  private pressEscape(event: KeyboardEvent): void {
    if (event.key !== "Escape" || this.panel() || event.defaultPrevented) {
      return;
    }
    if (this.loading) {
      event.preventDefault();
      event.stopPropagation();
    }
    this.close();
  }

  /** A click into a frame of the page gives no event here, only the loss of the focus. */
  private leaveWindow(): void {
    let active = document.activeElement;
    if (this.host.contains(active)) {
      return;
    }
    while (active?.shadowRoot?.activeElement) {
      active = active.shadowRoot.activeElement;
    }
    if (active instanceof HTMLIFrameElement) {
      this.close();
    }
  }
}
