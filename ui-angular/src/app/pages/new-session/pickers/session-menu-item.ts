import { NgTemplateOutlet } from "@angular/common";
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  Directive,
  ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Tooltip, type TooltipOptions } from "../../../shared/floating/tooltip.directive";
import { iconFor } from "../../../shared/ui/icons";
import { createHostedReasonScroll } from "../places/picker-navigation";
import { EnvironmentCard } from "./environment-card";
import { PickerOption } from "./picker-option.directive";
import type { SessionMenuItemData } from "./session-menu-item-data";

export type { SessionMenuItemData };

registerEnglishCatalog(registerNewSessionSetupEnglish);

/** Lets the pointer reach the button in the card before the card closes. */
const UPDATE_CARD_CLOSE_DELAY = 100;

/** Marks an icon in the content of a row, instead of `icon` of its data. */
@Directive({ selector: "[appMenuItemIcon]" })
export class MenuItemIcon {}

/**
 * A row of a picker. A `compact` one shows its details in a card beside it.
 *
 *     <app-session-menu-item [item]="item()" [submitting]="busy()">
 *       <app-cloud-profile-icon appMenuItemIcon [profile]="profile()" />
 *     </app-session-menu-item>
 */
@Component({
  selector: "app-session-menu-item",
  imports: [EnvironmentCard, IconDirective, NgTemplateOutlet, PickerOption, Tooltip, TranslatePipe],
  template: `
    <ng-template #row>
      <button
        #button
        appPickerOption
        type="button"
        class="session-menu__item"
        [class.session-menu__item--described]="shownDescription()"
        [class.new-session-page__environment-option]="item().compact"
        [attr.data-suggested]="item().suggested ? 'true' : null"
        [attr.data-value]="item().value"
        [attr.data-popover]="item().keepOpen || blocked() ? null : 'close'"
        [attr.aria-description]="accessibleDescription()"
        [attr.aria-pressed]="item().checked"
        [attr.aria-disabled]="blocked() ? 'true' : null"
        [attr.title]="item().compact ? null : item().title"
        [disabled]="submitting() || (item().disabled && !blocked())"
        (click)="select($event)"
      >
        @if (item().icon || ownIcon()) {
          <span class="session-menu__icon" aria-hidden="true">
            @if (item().icon; as icon) {
              <svg [appIcon]="icon"></svg>
            }
            <ng-content select="[appMenuItemIcon]" />
          </span>
        }
        <span class="session-menu__text"
          >{{ item().label }}
          @if (item().selectedSummary; as summary) {
            <span class="new-session-page__selected-summary">{{ summary }}</span>
          }
          @if (shownDescription(); as description) {
            <span class="session-menu__description">{{ description }}</span>
          }
        </span>
        @if (!item().compact && item().sub) {
          <span class="session-menu__sub">{{ item().sub }}</span>
        }
        <span class="session-menu__check" aria-hidden="true">
          @if (item().checked) {
            <svg [appIcon]="icons.check"></svg>
          }
        </span>
        @if (item().hasSubmenu) {
          <span class="new-session-page__submenu-chevron" aria-hidden="true">
            <svg [appIcon]="icons.chevron"></svg>
          </span>
        }
      </button>
    </ng-template>
    @if (hasCard()) {
      <div
        class="new-session-page__environment-detail-trigger"
        [appTooltip]="card"
        [appTooltipOptions]="cardOptions()"
      >
        <ng-container [ngTemplateOutlet]="row" />
        @if (touchDetails()) {
          <button
            type="button"
            class="new-session-page__touch-details"
            [attr.aria-label]="'newSession.environmentDetails' | t: { name: item().label }"
            [disabled]="submitting()"
          >
            <svg [appIcon]="icons.info"></svg>
          </button>
        }
      </div>
      <ng-template #card>
        <app-environment-card
          [item]="item()"
          [hints]="hints()"
          [reason]="unavailableReason()"
          [guidance]="hosted() ? guidance : undefined"
        />
      </ng-template>
    } @else {
      <ng-container [ngTemplateOutlet]="row" />
    }
  `,
  styleUrls: ["./styles/rows.css", "./styles/menu-item.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "(keydown)": "guide($event)" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionMenuItem {
  readonly item = input.required<SessionMenuItemData>();
  /** Nothing can be chosen while the session is created. */
  readonly submitting = input(false, { transform: booleanAttribute });
  /** Its reason can be long: Page Up and Page Down scroll it. */
  readonly hosted = input(false, { transform: booleanAttribute });

  protected readonly ownIcon = contentChild(MenuItemIcon);
  protected readonly guidance = createHostedReasonScroll();
  protected readonly icons = {
    check: iconFor("check"),
    chevron: iconFor("chevronRight"),
    info: iconFor("info"),
  };
  private readonly button = viewChild<ElementRef<HTMLButtonElement>>("button");

  protected readonly unavailableReason = computed(() => {
    const { description, disabled, title } = this.item();
    return disabled ? title || description : undefined;
  });
  protected readonly shownDescription = computed(() => {
    const { compact, description } = this.item();
    return compact ? undefined : description;
  });
  /** It cannot be chosen, but it can be reached to hear why. */
  protected readonly blocked = computed(() => {
    const { compact, disabled } = this.item();
    return Boolean(compact && disabled);
  });
  protected readonly touchDetails = computed(() => {
    const { compact, disabled, hideDetails } = this.item();
    return Boolean(compact && !disabled && !hideDetails);
  });
  protected readonly hasCard = computed(() => this.touchDetails() || this.blocked());
  protected readonly hints = computed(() => {
    const { accessibleProvider, suggested } = this.item();
    return [
      suggested ? t("newSession.machineDefault") : undefined,
      accessibleProvider
        ? t("newSession.cloudWorkerProvider", { provider: accessibleProvider })
        : undefined,
    ]
      .filter(Boolean)
      .join(", ");
  });
  protected readonly accessibleDescription = computed(
    () => [this.hints(), this.unavailableReason()].filter(Boolean).join(", ") || null,
  );
  private readonly descriptionTarget = () => this.element();
  protected readonly cardOptions = computed((): TooltipOptions => {
    const { onUpdate, updateStatus } = this.item();
    return {
      class: "new-session-page__environment-details",
      placement: "right-start",
      openOnClick: true,
      hoverDismissDelay: onUpdate || updateStatus ? UPDATE_CARD_CLOSE_DELAY : undefined,
      descriptionTarget: this.descriptionTarget,
    };
  });

  /** The row, without its card. */
  element(): HTMLButtonElement | null {
    return this.button()?.nativeElement ?? null;
  }

  protected select(event: Event): void {
    if (this.item().disabled) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    this.item().onSelect();
  }

  protected guide(event: KeyboardEvent): void {
    if (this.hosted()) {
      this.guidance.keydown(event);
    }
  }
}
