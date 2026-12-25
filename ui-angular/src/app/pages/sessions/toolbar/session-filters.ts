import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Popover, PopoverBody, PopoverTrigger } from "../../../shared/floating/popover";
import { PhoneSheet, PhoneSheetTrigger } from "../../../shared/select/phone-sheet";
import { mediaQuery, NARROW } from "../../../shared/settings-kit/media-query";
import { Button } from "../../../shared/ui/button";
import { IconButton } from "../../../shared/ui/icon-button";
import { iconFor } from "../../../shared/ui/icons";
import { SessionsPageStore } from "../state";
import { SessionFilterFields } from "./session-filter-fields";

/** The filters behind one button: beside it, or as a sheet on a phone. */
@Component({
  selector: "app-session-filters",
  imports: [
    Button,
    IconButton,
    IconDirective,
    NgTemplateOutlet,
    PhoneSheet,
    PhoneSheetTrigger,
    Popover,
    PopoverBody,
    PopoverTrigger,
    SessionFilterFields,
    TranslatePipe,
  ],
  template: `
    @if (phone()) {
      <button
        appIconButton
        id="sessions-filter-popover-trigger"
        class="sessions-filter-popover__trigger"
        [class.active]="count() > 0"
        [size]="36"
        [label]="label()"
        [tooltip]="false"
        [appPhoneSheetTrigger]="sheet"
      >
        <svg [appIcon]="icon"></svg>
        <ng-container [ngTemplateOutlet]="badge" />
      </button>
      <app-phone-sheet
        #sheet
        id="sessions-filter-popover"
        [label]="'sessionsView.filters' | t"
        (opened)="opened()"
      >
        @if (used()) {
          <app-session-filter-fields withAgent />
        }
      </app-phone-sheet>
    } @else {
      <button
        appButton
        type="button"
        kind="ghost"
        id="sessions-filter-popover-trigger"
        class="sessions-filter-popover__trigger"
        [class.active]="count() > 0"
        [icon]="icon"
        [attr.aria-label]="label()"
        [appPopoverTrigger]="popover"
      >
        <span class="sessions-controls__label">{{ "sessionsView.filters" | t }}</span>
        <ng-container [ngTemplateOutlet]="badge" />
      </button>
      <app-popover
        #popover
        id="sessions-filter-popover"
        placement="bottom-end"
        panelClass="sessions-filter-popover"
        [label]="'sessionsView.filters' | t"
        (afterShow)="opened()"
      >
        <ng-template appPopoverBody><app-session-filter-fields /></ng-template>
      </app-popover>
    }
    <ng-template #badge>
      @if (count() > 0) {
        <span class="sessions-filter-popover__count" aria-hidden="true">{{ count() }}</span>
      }
    </ng-template>
  `,
  // From ui/src/styles/sessions.css.
  styles: `
    app-session-filters {
      display: inline-flex;
    }

    .sessions-filter-popover {
      --oc-overlay-max-height: 100dvh;
      --oc-overlay-max-width: min(340px, calc(100vw - 48px));

      box-sizing: border-box;
      width: var(--oc-overlay-max-width);
    }

    .sessions-filter-popover__count {
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      box-sizing: border-box;
      border-radius: var(--radius-full);
      background: color-mix(in srgb, var(--text) 10%, transparent);
      color: var(--text-strong);
      font-size: 11px;
      font-weight: 600;
      line-height: 18px;
      text-align: center;
      font-variant-numeric: tabular-nums;

      button[appIconButton] > & {
        position: absolute;
        inset-block-start: 0;
        inset-inline-end: -2px;
        min-width: 16px;
        height: 16px;
        padding: 0 4px;
        background: var(--accent);
        color: var(--accent-foreground);
        font-size: 10px;
        line-height: 16px;
      }

      @media (forced-colors: active) {
        border: 1px solid CanvasText;
        line-height: 14px;
      }
    }

    button[appIconButton].sessions-filter-popover__trigger {
      position: relative;

      > svg {
        width: var(--icon-button-glyph-size);
        height: var(--icon-button-glyph-size);
        stroke-width: var(--icon-button-glyph-stroke);
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionFilters {
  private readonly store = inject(SessionsPageStore);
  protected readonly icon = iconFor("listFilter");
  protected readonly phone = mediaQuery(NARROW);
  protected readonly used = signal(false);
  protected readonly count = this.store.activeFilterCount;
  protected readonly label = computed(() =>
    this.count() > 0
      ? t("sessionsView.filtersActive", { count: String(this.count()) })
      : t("sessionsView.filters"),
  );

  protected opened(): void {
    this.used.set(true);
    void this.store.loadDevices();
  }
}
