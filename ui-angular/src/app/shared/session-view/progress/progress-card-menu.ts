import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  TemplateRef,
  untracked,
  viewChild,
} from "@angular/core";
import type { ProgressCard } from "@openclaw/gateway-protocol";
import {
  progressCardPresentation,
  type SessionProgressCardRefreshAction,
} from "@ui/components/session-progress-card.ts";
import { registerChatSessionEnglish } from "@ui/i18n/locales/en-chat-session.ts";
import { i18nRevision, registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../carbon/icon.directive";
import { Menu, type MenuEntry, type MenuSelectEvent } from "../../floating/menu";
import type { MenuItemContext } from "../../floating/menu-types";
import { MenuTrigger } from "../../floating/menu-trigger.directive";
import { iconFor, type IconName } from "../../ui/icons";
import { CardActivity } from "./progress-card-content";

registerEnglishCatalog(registerChatSessionEnglish);

export type ProgressCardMenuOptions = {
  /** More entries, for example preferences of the view around the card. */
  items: readonly MenuEntry[];
  onSelect?: (event: MenuSelectEvent) => void;
  disabled?: boolean;
  class?: string;
};

type CardAction = (card: ProgressCard) => void;

/** Refresh, hide and clear, together with the entries of the view around the card. */
@Component({
  selector: "app-progress-card-menu",
  imports: [CardActivity, IconDirective, Menu, MenuTrigger, TranslatePipe],
  template: `
    @if (shown()) {
      <div (click)="keep($event)">
        <button
          type="button"
          class="session-progress-card__options"
          [appMenuTrigger]="menu"
          [disabled]="disabled()"
          [attr.aria-label]="'chat.sessionDetails.progressOptions' | t"
          [attr.aria-busy]="details() ? null : pending()"
          [attr.data-state]="details() ? null : (refreshAction()?.state ?? 'idle')"
        >
          <svg [appIcon]="iconFor(triggerIcon())"></svg>
        </button>
        <app-menu
          #menu
          transient
          placement="bottom-end"
          [label]="'chat.sessionDetails.progressOptions' | t"
          [panelClass]="options()?.class ?? ''"
          [items]="items"
          [disabled]="disabled()"
          (itemSelect)="select($event)"
        />
      </div>
    }
    <ng-template #activity>
      <span [appCardActivity]="view()" hideCount [hideTooltip]="desktopDetails()"></span>
    </ng-template>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProgressCardMenu {
  readonly card = input.required<ProgressCard>();
  readonly details = input(false, { transform: booleanAttribute });
  readonly desktopDetails = input(false, { transform: booleanAttribute });
  readonly refreshAction = input<SessionProgressCardRefreshAction>();
  readonly onDismiss = input<CardAction>();
  readonly onClearSaved = input<CardAction>();
  readonly options = input<ProgressCardMenuOptions>();

  readonly menu = viewChild(Menu);
  private readonly activity = viewChild.required<TemplateRef<MenuItemContext>>("activity");

  protected readonly iconFor = iconFor;
  protected readonly disabled = computed(() => this.options()?.disabled ?? false);
  protected readonly pending = computed(() => this.refreshAction()?.state === "pending");
  protected readonly shown = computed(() =>
    Boolean(
      this.refreshAction() ||
      this.onDismiss() ||
      this.onClearSaved() ||
      this.options()?.items.length,
    ),
  );
  protected readonly view = computed(() => {
    i18nRevision();
    return progressCardPresentation(this.card());
  });
  private readonly refreshIcon = computed((): IconName => {
    const updated = this.refreshAction()?.state === "updated";
    return this.pending() ? "loader" : updated ? "check" : "refresh";
  });
  protected readonly triggerIcon = computed((): IconName => {
    const icon = this.refreshIcon();
    return this.details() || icon === "refresh" ? "moreHorizontal" : icon;
  });

  protected readonly items = computed((): readonly MenuEntry[] => {
    const desktop = this.desktopDetails();
    const actions: MenuEntry[] = [];
    if (this.refreshAction()) {
      actions.push(this.refreshItem());
    }
    if (this.onDismiss()) {
      actions.push({
        id: "dismiss",
        label: t("sessionProgressCard.hide"),
        icon: desktop ? iconFor("x") : undefined,
      });
    }
    const clear: MenuEntry[] = this.onClearSaved()
      ? [
          {
            id: "clear",
            label: t("sessionProgressCard.clearSaved"),
            icon: desktop ? iconFor("trash") : undefined,
            variant: desktop ? "danger" : undefined,
          },
        ]
      : [];
    const preferences = this.options()?.items ?? [];
    if (!desktop) {
      return [...actions, ...clear, ...preferences];
    }
    const group = (id: string, items: readonly MenuEntry[]): MenuEntry => ({
      kind: "group",
      id,
      class: "task-progress-details__menu-group",
      items,
    });
    return [
      group("card-actions", actions),
      group("preferences", preferences),
      group("shared-progress", clear),
    ];
  });

  constructor() {
    effect(() => {
      if (this.disabled()) {
        untracked(() => this.menu()?.close("none"));
      }
    });
  }

  /** A click here is not one on the summary of the card. */
  protected keep(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
  }

  protected select(event: MenuSelectEvent): void {
    const card = this.card();
    if (this.disabled()) {
      return;
    }
    switch (event.detail.id) {
      case "refresh":
        if (!this.pending()) {
          this.refreshAction()?.onRefresh(card);
        }
        break;
      case "dismiss":
        this.onDismiss()?.(card);
        break;
      case "clear":
        this.onClearSaved()?.(card);
        break;
      default:
        this.options()?.onSelect?.(event);
    }
  }

  private refreshItem(): MenuEntry {
    const state = this.refreshAction()?.state;
    const pending = this.pending();
    const retry = state === "failed" || state === "timeout";
    return {
      id: "refresh",
      label: t(
        pending
          ? "sessionProgressCard.refresh.pending"
          : retry
            ? "sessionProgressCard.refresh.retry"
            : "sessionProgressCard.refresh.label",
      ),
      disabled: pending,
      class: "session-progress-card__refresh",
      details: this.details() ? this.activity() : undefined,
      icon: iconFor(this.refreshIcon()),
      attributes: { "data-state": state ?? "idle", "aria-busy": pending ? "true" : "false" },
    };
  }
}
