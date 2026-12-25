import { NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  type ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
  type TemplateRef,
  untracked,
  viewChild,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import { registerChatSessionSharingEnglish } from "@ui/i18n/locales/en-chat-session-sharing.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import {
  VISIBILITY_LABEL_KEYS,
  type ChatSessionSharingProps,
} from "../../../pages/chat/session-features/substitutes/session-sharing-shared";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import type { Menu, MenuEntry, MenuItemContext } from "../../../shared/floating/menu";
import { PanelLoadingSkeleton } from "../../../shared/panel/loading-skeleton";
import { ScrollStateDirective } from "../../../shared/ui/scroll-state";
import { SwitchIndicator } from "../../../shared/ui/switch-indicator";
import { ChatSessionPublicQr } from "./chat-session-public-qr";
import type { ChatSessionSharingHandlers } from "./chat-session-sharing";
import { permissionRow } from "./permission-row";
import { ChatSessionSharingMode } from "./sharing-modes";
import { ChatSessionSharingPerson } from "./sharing-person";
import { allowedVisibilities, createChatSessionSharingPresentation } from "./sharing-presentation";
import {
  projectChatSessionSharingRoster,
  searchRoster,
  type ChatSessionSharingRosterRow,
} from "./sharing-roster";

registerEnglishCatalog(registerChatSessionSharingEnglish);

const MODES = ["shared", "read-only", "suggest", "draft"] as const;

/**
 * What the sharing panel of the header shows. It draws nothing itself: the menu around it takes the
 * rows from `ready`. Port of ui/src/pages/chat/components/chat-session-sharing-content.tsx.
 */
@Component({
  selector: "app-chat-session-sharing-content",
  imports: [
    ChatSessionPublicQr,
    IconDirective,
    NgTemplateOutlet,
    PanelLoadingSkeleton,
    ScrollStateDirective,
    SwitchIndicator,
    TranslatePipe,
  ],
  templateUrl: "./chat-session-sharing-content.html",
  host: { "[style.display]": "'none'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSessionSharingContent {
  readonly sharing = input.required<ChatSessionSharingProps>();
  readonly menu = input<Menu>();
  readonly ready = input.required<(handlers: ChatSessionSharingHandlers | undefined) => void>();

  protected readonly icons = iconData;
  protected readonly presentation = createChatSessionSharingPresentation(this.sharing);
  private readonly injector = inject(Injector);
  private readonly scope = this.presentation.scope;

  protected readonly query = linkedSignal({ source: this.scope, computation: () => "" });
  protected readonly searchOpen = linkedSignal({ source: this.scope, computation: () => false });
  protected readonly copied = linkedSignal({ source: this.scope, computation: () => false });
  private readonly accessOpen = linkedSignal({ source: this.scope, computation: () => false });
  private readonly copyFailure = linkedSignal<object, string | undefined>({
    source: this.scope,
    computation: () => undefined,
  });
  /** Used by keyboard: what opens is there at once. */
  protected readonly immediate = signal(false);

  protected readonly result = computed(() => this.sharing().state?.result);
  private readonly visibility = computed(() => this.sharing().session?.visibility ?? "shared");
  protected readonly busy = computed(
    () => this.presentation.busy() || this.sharing().state?.loading === true,
  );
  protected readonly people = computed(() => projectChatSessionSharingRoster(this.sharing()));
  protected readonly matches = computed(() => searchRoster(this.people(), this.query()));
  protected readonly copyError = computed(() =>
    this.presentation.busy() ? undefined : this.copyFailure(),
  );

  private readonly showPermissions = computed(() => {
    const { membersAvailable, state } = this.sharing();
    const byInvitation = this.visibility() === "shared" || this.visibility() === "draft";
    return (
      (!byInvitation || this.people().some((row) => row.invitedAccess)) &&
      membersAvailable !== false &&
      (!state?.error || state.result !== undefined) &&
      (!state?.result ||
        state.read !== undefined ||
        Boolean(state.error) ||
        (!this.presentation.busy() && this.presentation.failure() !== undefined) ||
        this.people().length > 0)
    );
  });

  private readonly accessLabel = viewChild.required<TemplateRef<unknown>>("accessLabel");
  private readonly open = viewChild.required<TemplateRef<MenuItemContext>>("open");
  private readonly checked = viewChild.required<TemplateRef<MenuItemContext>>("checked");
  private readonly link = viewChild.required<TemplateRef<unknown>>("link");
  private readonly permissions =
    viewChild.required<TemplateRef<{ $implicit: TemplateRef<unknown> }>>("permissions");
  private readonly error = viewChild.required<TemplateRef<unknown>>("error");
  private readonly search = viewChild<ElementRef<HTMLInputElement>>("search");
  private readonly searchToggle = viewChild<ElementRef<HTMLButtonElement>>("searchToggle");

  private readonly accessPage = computed((): readonly MenuEntry[] => {
    const { visibilityDisabledReason } = this.sharing();
    const allowed = allowedVisibilities(this.sharing());
    const current = this.visibility();
    return [
      {
        id: "access:back",
        label: t("common.back"),
        class: "chat-pane__sharing-back",
        icon: iconData.arrowLeft,
        closeOnSelect: false,
      },
      ...MODES.map((mode) => ({
        id: `visibility:${mode}`,
        label: t(VISIBILITY_LABEL_KEYS[mode]),
        class: "chat-pane__sharing-access-option",
        type: "radio" as const,
        checked: mode === current,
        disabled: !allowed.includes(mode) || visibilityDisabledReason !== undefined || this.busy(),
        title: visibilityDisabledReason,
        closeOnSelect: false,
        content: { component: ChatSessionSharingMode, inputs: { visibility: mode } },
        details: mode === current ? this.checked() : undefined,
      })),
      { kind: "content", id: "error", content: this.error() },
    ];
  });
  private readonly overview = computed((): readonly MenuEntry[] => [
    { kind: "content", id: "access-label", content: this.accessLabel() },
    {
      id: "access",
      label: t("chat.sessionSharing.sessionAccess"),
      class: "chat-pane__sharing-access-trigger",
      closeOnSelect: false,
      content: { component: ChatSessionSharingMode, inputs: { visibility: this.visibility() } },
      details: this.open(),
    },
    { kind: "content", id: "link-sharing", content: this.link() },
    ...(this.showPermissions()
      ? [
          {
            kind: "group" as const,
            id: "permissions",
            items: () => this.matches().map((row) => this.personEntry(row)),
            wrapper: this.permissions(),
          },
        ]
      : []),
    { kind: "content", id: "error", content: this.error() },
  ]);

  constructor() {
    const handlers: ChatSessionSharingHandlers = {
      items: computed(() => (this.accessOpen() ? this.accessPage() : this.overview())),
      select: (id) => this.select(id),
      closed: () => {
        this.accessOpen.set(false);
        this.resetSearch();
        this.copied.set(false);
        this.copyFailure.set(undefined);
      },
      escape: () => this.escape(),
    };
    let announced = false;
    afterNextRender(() => {
      announced = true;
      this.ready()(handlers);
    });
    inject(DestroyRef).onDestroy(() => {
      if (announced) {
        this.ready()(undefined);
      }
    });
  }

  protected async select(value: string): Promise<void> {
    if (value === "access" || value === "access:back") {
      this.showAccess(value === "access");
      return;
    }
    if (value === `visibility:${this.visibility()}`) {
      this.showAccess(false);
      return;
    }
    const scope = this.scope();
    const copying = value === "public:copy";
    if (copying) {
      this.copied.set(false);
      this.copyFailure.set(undefined);
    }
    const outcome = await this.presentation.select(value);
    if (untracked(this.scope) !== scope || !this.menu()?.isOpen() || !outcome) {
      return;
    }
    if (copying) {
      this.copied.set(outcome.status === "success");
      this.copyFailure.set(outcome.status === "failed" ? outcome.error : undefined);
    } else if (outcome.status === "success" && value.startsWith("visibility:")) {
      this.resetSearch();
      this.showAccess(false);
    }
  }

  protected togglePublic(event: MouseEvent): void {
    this.immediate.set(event.detail === 0);
    this.copied.set(false);
    this.copyFailure.set(undefined);
    void this.select(this.result()?.publicShare ? "public:disable" : "public:enable");
  }

  protected toggleSearch(event: MouseEvent): void {
    this.immediate.set(event.detail === 0);
    if (this.searchOpen()) {
      this.closeSearch();
      return;
    }
    this.searchOpen.set(true);
    this.whenRendered(() => {
      if (this.searchOpen()) {
        this.search()?.nativeElement.focus({ preventScroll: true });
      }
    });
  }

  private escape(): boolean {
    if (this.accessOpen()) {
      this.showAccess(false);
      return true;
    }
    if (!this.searchOpen()) {
      return false;
    }
    this.immediate.set(true);
    this.closeSearch();
    return true;
  }

  private closeSearch(): void {
    this.resetSearch();
    this.searchToggle()?.nativeElement.focus({ preventScroll: true });
  }

  private resetSearch(): void {
    this.query.set("");
    this.searchOpen.set(false);
  }

  private showAccess(open: boolean): void {
    this.accessOpen.set(open);
    this.whenRendered(() =>
      this.menu()
        ?.itemElement(this.accessOpen() ? "access:back" : "access")
        ?.focus({ preventScroll: true }),
    );
  }

  /** Runs once the panel shows the change, unless it closed or shows another session by then. */
  private whenRendered(action: () => void): void {
    const scope = untracked(this.scope);
    afterNextRender(
      () => {
        if (this.menu()?.isOpen() && untracked(this.scope) === scope) {
          action();
        }
      },
      { injector: this.injector },
    );
  }

  private personEntry(row: ChatSessionSharingRosterRow): MenuEntry {
    const { identity, owner, fixed, controlLabel } = row;
    const { personActivity, ownerViewing } = this.sharing();
    return {
      kind: "group",
      id: `member:${identity.id}`,
      class: owner
        ? "chat-pane__sharing-person chat-pane__sharing-person--creator"
        : "chat-pane__sharing-person",
      attributes: { "data-value": `member:${identity.id}` },
      items: [
        {
          kind: "content",
          id: `person:${identity.id}`,
          content: {
            component: ChatSessionSharingPerson,
            inputs: { person: identity, owner, ownerViewing, activity: personActivity },
          },
        },
        fixed
          ? {
              kind: "content",
              id: `fixed:${identity.id}`,
              content: { component: ChatSessionFixedPermission, inputs: { label: controlLabel } },
            }
          : permissionRow(row, this.busy()),
      ],
    };
  }
}

/** The access of someone that cannot be changed here, such as the owner. */
@Component({
  selector: "app-chat-session-fixed-permission",
  template: `<span class="chat-pane__sharing-permission">{{ label() }}</span>`,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSessionFixedPermission {
  readonly label = input.required<string>();
}
