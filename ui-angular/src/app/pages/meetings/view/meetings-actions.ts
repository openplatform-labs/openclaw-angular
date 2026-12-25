import { ChangeDetectionStrategy, Component, computed, inject, input } from "@angular/core";
import more from "@carbon/icons/es/overflow-menu--horizontal/16.js";
import renew from "@carbon/icons/es/renew/16.js";
import settings from "@carbon/icons/es/settings/16.js";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { Menu, type MenuItem } from "../../../shared/floating/menu";
import { MenuTrigger } from "../../../shared/floating/menu-trigger.directive";
import { FloatingHeaderActions } from "../../../shared/settings-kit/floating-header-actions";
import { IconButton } from "../../../shared/ui/icon-button";
import { RefreshButton } from "../../../shared/ui/refresh-button";
import { MeetingsStore } from "../state/meetings.store";

/** The way to the settings of the capture, and refresh. A menu in the header of a phone. */
@Component({
  selector: "app-meetings-actions",
  imports: [
    CdsButton,
    FloatingHeaderActions,
    IconButton,
    IconDirective,
    Menu,
    MenuTrigger,
    RefreshButton,
    TranslatePipe,
  ],
  template: `
    @if (phone()) {
      <app-floating-header-actions>
        <button
          appIconButton
          appMenuTriggerFocus="trigger"
          class="transcripts-page-menu__trigger"
          [size]="36"
          [icon]="more"
          [label]="'meetings.moreActions' | t"
          [appMenuTrigger]="menu"
        ></button>
        <app-menu
          #menu
          placement="bottom-end"
          [label]="'meetings.moreActions' | t"
          [items]="items()"
          [navigate]="openSettings"
        />
      </app-floating-header-actions>
    } @else {
      <cds-button
        kind="tertiary"
        size="sm"
        linkRole="link"
        [href]="store.captureHref"
        (click)="open($event)"
      >
        <span>{{ "meetingCapture.title" | t }}</span>
        <svg slot="icon" [appIcon]="settings"></svg>
      </cds-button>
      <app-refresh-button
        [label]="'common.refresh' | t"
        [busy]="store.listRead.requested()"
        [disabled]="!store.canRefresh()"
        (refresh)="store.refresh()"
      />
    }
  `,
  styles: `
    :host {
      display: flex;
      gap: var(--space-2);
      align-items: center;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MeetingsActions {
  readonly phone = input.required<boolean>();
  protected readonly store = inject(MeetingsStore);
  protected readonly more = more;
  protected readonly settings = settings;

  protected readonly items = computed((): MenuItem[] => [
    {
      id: "capture",
      label: t("meetingCapture.title"),
      icon: settings,
      href: this.store.captureHref,
    },
    {
      id: "refresh",
      label: t("common.refresh"),
      icon: renew,
      disabled: !this.store.canRefresh() || this.store.listRead.requested(),
      onSelect: () => this.store.refresh(),
    },
  ]);

  protected readonly openSettings = () => this.store.openCaptureSettings();

  protected open(event: MouseEvent): void {
    handleNavigationClick(event, this.openSettings);
  }
}
