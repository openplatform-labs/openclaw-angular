import { NgComponentOutlet } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  input,
  signal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { SessionVisibility } from "@ui/api/types.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { personActivityLink } from "@ui/components/person-activity-link.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import type { ChatHeaderSharingSnapshot } from "@ui/pages/chat/chat-header-viewers-snapshot.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import {
  canManageChatSessionSharing,
  VISIBILITY_LABEL_KEYS,
  type ChatSessionSharingProps,
} from "../../../pages/chat/session-features/substitutes/session-sharing-shared";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { Menu, type MenuEntry, type MenuSelectEvent } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { PersonAvatarLink } from "../../../shared/identity/person-link";
import { SessionOwnerChip } from "../../../shared/identity/session-owner-chip";
import { retryLazy } from "./retry-lazy";
import { ChatSessionSharingModeIcon } from "./sharing-modes";

registerEnglishCatalog(registerChatSessionEnglish);

/** The rows of the panel and what they do. Comes from the code that loads with the first opening. */
export interface ChatSessionSharingHandlers {
  items(): readonly MenuEntry[];
  select(id: string): Promise<void>;
  closed(): void;
  /** True when an open search or the page of access modes used the Escape. */
  escape(): boolean;
}

const content = lazyComponent(() =>
  import("./chat-session-sharing-content").then((module) => module.ChatSessionSharingContent),
);

/** What the button of the panel shows: the kind of access and an arrow. */
@Component({
  selector: "app-chat-session-sharing-state",
  imports: [ChatSessionSharingModeIcon, IconDirective, TranslatePipe],
  template: `
    <span class="chat-pane__sharing-trigger-state">
      @if (published()) {
        <svg [appIcon]="globe"></svg>
        <span>{{ "chat.sessionSharing.publicIndicator" | t }}</span>
      } @else {
        <app-chat-session-sharing-mode-icon external [visibility]="visibility()" />
        @if (visibility() !== "shared") {
          <span>{{ labels[visibility()] | t }}</span>
        }
      }
    </span>
    <svg class="chat-pane__sharing-chevron" [appIcon]="chevron"></svg>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class SharingState {
  readonly visibility = input.required<SessionVisibility>();
  readonly published = input.required<boolean>();
  protected readonly labels = VISIBILITY_LABEL_KEYS;
  protected readonly globe = iconData.globe;
  protected readonly chevron = iconData.chevronDown;
}

/** Keeps the place of the control while the header still waits for the session. */
@Component({
  selector: "app-chat-session-sharing-placeholder",
  imports: [SharingState],
  template: `
    <span class="chat-pane__sharing-trigger">
      <app-chat-session-sharing-state
        [visibility]="visibility()"
        [published]="display() === 'public'"
      />
    </span>
  `,
  styleUrl: "./styles/sharing-trigger.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "chat-pane__sharing-menu chat-pane__sharing-menu--desktop",
    "aria-hidden": "true",
    inert: "",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSessionSharingPlaceholder {
  readonly display = input.required<ChatHeaderSharingSnapshot>();
  protected readonly visibility = computed(() => {
    const display = this.display();
    return display === "public" ? "shared" : display;
  });
}

/**
 * Who can see the session and what they may do, behind a button in the header:
 *
 *     <app-chat-session-sharing [sharing]="header.sharing" />
 *
 * Someone who may not change that sees only that a session is a draft. The panel loads with its
 * first opening. Port of ui/src/pages/chat/components/chat-session-sharing.solid.tsx.
 */
@Component({
  selector: "app-chat-session-sharing",
  imports: [
    ChatSessionSharingModeIcon,
    Menu,
    MenuTrigger,
    NgComponentOutlet,
    PersonAvatarLink,
    SessionOwnerChip,
    SharingState,
    TranslatePipe,
  ],
  template: `
    @if (canManage()) {
      <div class="chat-pane__sharing-menu chat-pane__sharing-menu--desktop">
        <button
          type="button"
          class="chat-pane__sharing-trigger"
          [appMenuTrigger]="menu"
          [disabled]="!!sharing().openDisabledReason"
          [attr.aria-label]="'chat.sessionSharing.menu' | t"
          [attr.data-public]="published()"
          [attr.title]="title()"
          (keydown)="focusLastItem($event.key === 'ArrowUp')"
          (click)="focusLastItem(false)"
        >
          <app-chat-session-sharing-state [visibility]="visibility()" [published]="published()" />
        </button>
        <app-menu
          #menu
          panelClass="session-menu chat-pane__sharing-panel"
          placement="bottom-end"
          [label]="'chat.sessionSharing.menu' | t"
          [disabled]="!!sharing().openDisabledReason"
          [items]="items"
          [loadError]="content.failure()?.error"
          [escape]="escape"
          (beforeShow)="opened()"
          (afterHide)="closed()"
          (itemSelect)="select($event)"
          (retry)="retry()"
        />
        @if (requested() && content.component(); as component) {
          <ng-container *ngComponentOutlet="component; inputs: contentInputs()" />
        }
      </div>
    } @else if (sharing().session && visibility() === "draft") {
      @if (owner(); as owner) {
        <openclaw-person-avatar-link standalone [link]="ownerLink()">
          <openclaw-session-owner-chip
            size="header"
            attribution="owned"
            [owner]="owner"
            [viewingNow]="sharing().ownerViewing"
          />
        </openclaw-person-avatar-link>
      }
      <span class="chat-pane__draft-indicator" [attr.title]="'chat.sessionSharing.draft' | t">
        <app-chat-session-sharing-mode-icon visibility="draft" />
      </span>
    }
  `,
  styleUrls: [
    "./styles/sharing-trigger.css",
    "./styles/sharing-panel.css",
    "./styles/sharing-roster.css",
  ],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSessionSharing {
  readonly sharing = input.required<ChatSessionSharingProps>();

  protected readonly content = content;
  protected readonly requested = signal(false);
  private readonly handlers = signal<ChatSessionSharingHandlers | undefined>(undefined);
  private readonly menu = viewChild(Menu);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private openingFocus: Element | null = null;
  private focusLast = false;

  protected readonly visibility = computed(() => this.sharing().session?.visibility ?? "shared");
  protected readonly canManage = computed(() => {
    const { session } = this.sharing();
    return session !== undefined && canManageChatSessionSharing(session);
  });
  protected readonly published = computed(() => {
    const { state, cachedPublished } = this.sharing();
    return state?.result ? Boolean(state.result.publicShare) : cachedPublished === true;
  });
  protected readonly title = computed(
    () =>
      this.sharing().openDisabledReason ??
      (this.published()
        ? t("chat.sessionSharing.worldReadable")
        : t("chat.sessionSharing.current", {
            visibility: t(VISIBILITY_LABEL_KEYS[this.visibility()]),
          })),
  );
  protected readonly owner = computed(() => {
    const { showOwner, state, session } = this.sharing();
    return showOwner ? (state?.result?.owner ?? session?.owner?.actor) : undefined;
  });
  protected readonly ownerLink = computed(() => {
    const owner = this.owner();
    return personActivityLink(
      owner?.identity?.type === "profile" ? owner.identity.id : undefined,
      this.sharing().personActivity,
      owner?.label,
    );
  });
  protected readonly items = (): readonly MenuEntry[] =>
    this.handlers()?.items() ??
    (this.content.failure()
      ? []
      : [{ id: "sharing-loading", label: t("common.loading"), disabled: true }]);
  protected readonly contentInputs = computed(() => ({
    sharing: this.sharing(),
    menu: this.menu(),
    ready: this.ready,
  }));
  protected readonly escape = () => this.handlers()?.escape() ?? false;

  constructor() {
    effect(() => {
      if (this.content.failure() && untracked(() => this.menu()?.isOpen())) {
        this.focusWhenRendered();
      }
    });
  }

  /** Returns nothing: Angular cancels an event whose listener returns false, and Tab with it. */
  protected focusLastItem(last: boolean): void {
    this.focusLast = last;
  }

  protected opened(): void {
    this.openingFocus = this.menu()?.overlay.surface.ownerDocument.activeElement ?? null;
    this.requested.set(true);
    if (!this.content.component()) {
      this.content.load();
    }
    this.sharing().onOpen();
  }

  protected closed(): void {
    this.handlers()?.closed();
    this.openingFocus = null;
    this.focusLast = false;
  }

  protected select(event: MenuSelectEvent): void {
    void this.handlers()?.select(event.detail.id);
  }

  protected retry(): void {
    this.openingFocus = this.menu()?.overlay.surface.ownerDocument.activeElement ?? null;
    this.focusLast = false;
    retryLazy(this.content, () => !this.destroyRef.destroyed);
  }

  private readonly ready = (handlers: ChatSessionSharingHandlers | undefined): void => {
    this.handlers.set(handlers);
    if (handlers) {
      this.focusWhenRendered();
    }
  };

  /** Goes to the rows that just arrived, unless the person moved the focus meanwhile. */
  private focusWhenRendered(): void {
    afterNextRender(
      () => {
        const menu = this.menu();
        if (!menu?.isOpen()) {
          return;
        }
        const { surface } = menu.overlay;
        const { activeElement, body } = surface.ownerDocument;
        const waiting =
          activeElement === this.openingFocus ||
          activeElement === surface ||
          (activeElement === body && this.openingFocus?.isConnected === false);
        if (!waiting) {
          return;
        }
        const last = this.focusLast ? menu.itemElements().at(-1) : undefined;
        if (last) {
          last.focus({ preventScroll: true });
        } else {
          menu.focusFirst();
        }
      },
      { injector: this.injector },
    );
  }
}
