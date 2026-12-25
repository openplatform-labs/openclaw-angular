import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { ApplicationGatewaySnapshot } from "@ui/app/gateway.ts";
import { shouldHandleNavigationClick } from "@ui/lib/navigation-click.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { resolveSessionDisplayName } from "@ui/lib/session-display.ts";
import {
  isSessionKeyAddressable,
  sessionNavigationTarget,
} from "@ui/lib/sessions/route-navigation.ts";
import type { DashboardsRouteData } from "@ui/pages/dashboards/gallery-filters.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { Menu, type MenuItem } from "../../shared/floating/menu";
import { MenuTrigger } from "../../shared/floating/menu-trigger.directive";
import { HoverMarquee } from "../../shared/identity/hover-marquee";
import { SessionOwnerChip } from "../../shared/identity/session-owner-chip";
import { SessionRunSpinner } from "../../shared/session-view/session-run-spinner";
import { IconButton } from "../../shared/ui/icon-button";
import { iconFor } from "../../shared/ui/icons";
import { RelativeTime } from "../../shared/ui/relative-time";
import { DashboardPreview } from "./dashboard-preview";
import {
  authorName,
  dashboardAuthor,
  type DashboardRow,
  type GalleryHandlers,
} from "./gallery-data";

/** One dashboard, as a card with a preview or as a row with a small one. */
@Component({
  selector: "app-dashboard-entry",
  imports: [
    DashboardPreview,
    HoverMarquee,
    IconButton,
    Menu,
    MenuTrigger,
    NgTemplateOutlet,
    RelativeTime,
    SessionOwnerChip,
    SessionRunSpinner,
    TranslatePipe,
  ],
  template: `
    <article #entry [class]="prefix()" [attr.data-dashboard-session]="row().key">
      @if (target(); as target) {
        <a
          #link
          [class]="prefix() + '__main'"
          [href]="target.href"
          [attr.aria-label]="title()"
          (click)="open($event, link)"
        >
          <ng-container [ngTemplateOutlet]="content" />
        </a>
      } @else {
        <div [class]="prefix() + '__main'"><ng-container [ngTemplateOutlet]="content" /></div>
      }
      @if (handlers().onTogglePin) {
        <div [class]="prefix() + '__actions'">
          <button
            appIconButton
            [size]="28"
            [icon]="moreIcon"
            [label]="'dashboardsPage.actions' | t"
            [appMenuTrigger]="actions"
          ></button>
          <app-menu
            #actions
            placement="bottom-end"
            [label]="'dashboardsPage.actions' | t"
            [items]="items()"
            (itemSelect)="handlers().onTogglePin?.(row().key)"
          />
        </div>
      }

      <ng-template #content>
        @if (variant() === "row") {
          <div class="dashboard-row__thumb" aria-hidden="true" inert>
            <div class="dashboard-row__canvas"><ng-container [ngTemplateOutlet]="preview" /></div>
          </div>
          <div class="dashboard-row__title">
            <h2><ng-container [ngTemplateOutlet]="heading" /></h2>
            <ng-container [ngTemplateOutlet]="spinner" />
          </div>
          <div class="dashboard-row__author dashboard-card__author">
            <ng-container [ngTemplateOutlet]="authorLine" />
          </div>
          <div class="dashboard-row__updated dashboard-card__updated">
            <ng-container [ngTemplateOutlet]="updated" />
          </div>
        } @else {
          <div class="dashboard-preview" aria-hidden="true" inert>
            <div class="dashboard-preview__sheet">
              <ng-container [ngTemplateOutlet]="preview" />
            </div>
          </div>
          <div class="dashboard-card__body">
            <div class="dashboard-card__heading">
              <h2><ng-container [ngTemplateOutlet]="heading" /></h2>
              <!-- Keeps its place while nothing runs. -->
              <span class="dashboard-card__status">
                <ng-container [ngTemplateOutlet]="spinner" />
              </span>
            </div>
            <div class="dashboard-card__meta">
              <span class="dashboard-card__author">
                <ng-container [ngTemplateOutlet]="authorLine" />
              </span>
              <span class="dashboard-card__updated">
                <ng-container [ngTemplateOutlet]="updated" />
              </span>
            </div>
          </div>
        }
      </ng-template>
      <ng-template #preview>
        <openclaw-dashboard-preview
          [gatewaySnapshot]="gatewaySnapshot()"
          [sessionKey]="row().key"
          [agentId]="row().agentId"
        />
      </ng-template>
      <ng-template #heading>
        <app-hover-marquee class="dashboard-card__title" loop [host]="entry">{{
          title()
        }}</app-hover-marquee>
      </ng-template>
      <ng-template #spinner>
        @if (row().status === "running") {
          <span
            class="session-run-spinner"
            role="img"
            [attr.aria-label]="'dashboardsPage.running' | t"
            [title]="'dashboardsPage.running' | t"
          ></span>
        }
      </ng-template>
      <ng-template #authorLine>
        <openclaw-session-owner-chip [owner]="author().avatar" size="row" />
        <app-hover-marquee class="dashboard-card__author-name" stationary>{{
          authorName()
        }}</app-hover-marquee>
      </ng-template>
      <ng-template #updated>
        @if (row().updatedAt; as updatedAt) {
          <span class="dashboard-card__updated-label">{{ "dashboardsPage.updatedLabel" | t }}</span>
          <ng-container>{{ " " }}</ng-container>
          <app-relative-time class="dashboard-card__updated-time" [timestampMs]="updatedAt" />
        } @else {
          {{ "dashboardsPage.updatedUnknown" | t }}
        }
      </ng-template>
    </article>
  `,
  styleUrls: ["./styles/row.css", "./styles/card.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardEntry {
  readonly data = input.required<DashboardsRouteData>();
  readonly row = input.required<DashboardRow>();
  readonly variant = input.required<"card" | "row">();
  readonly handlers = input.required<GalleryHandlers>();
  readonly gatewaySnapshot = input<ApplicationGatewaySnapshot>();

  protected readonly moreIcon = iconFor("moreHorizontal");
  protected readonly prefix = computed(() =>
    this.variant() === "row" ? "dashboard-row" : "dashboard-card",
  );
  protected readonly title = computed(() => resolveSessionDisplayName(this.row().key, this.row()));
  protected readonly author = computed(() => {
    const { fallbackAgentId, agents } = this.data();
    return dashboardAuthor(this.row(), fallbackAgentId, agents);
  });
  protected readonly authorName = computed(() =>
    authorName(this.author(), this.gatewaySnapshot()?.selfUser?.id),
  );
  /** Null when the session has no address of its own. */
  protected readonly target = computed(() => {
    const row = this.row();
    const { basePath, fallbackAgentId, globalScope, mainKey } = this.data();
    return isSessionKeyAddressable(row.key, globalScope)
      ? sessionNavigationTarget({
          face: "dashboard",
          sessionKey: row.key,
          fallbackAgentId:
            row.key === "global" ? row.agentId?.trim() || fallbackAgentId : fallbackAgentId,
          basePath,
          row,
          mainKey,
        })
      : null;
  });
  protected readonly items = computed((): MenuItem[] => {
    const pinned = this.handlers().isPinned?.(this.row().key) ?? false;
    return [
      {
        id: "pin",
        label: t(pinned ? "dashboardsPage.unpinFromSidebar" : "dashboardsPage.pinToSidebar"),
        icon: iconFor(pinned ? "pinOff" : "pin"),
      },
    ];
  });

  protected open(event: MouseEvent, link: HTMLAnchorElement): void {
    const target = this.target();
    const { onNavigate, onOpenEntry } = this.handlers();
    if (!target || !onNavigate || !shouldHandleNavigationClick(event)) {
      return;
    }
    event.preventDefault();
    const bindReturn = onOpenEntry?.(this.row().key, link);
    Promise.resolve(onNavigate("dashboard", target.options)).then(
      () => bindReturn?.(),
      // The navigation reports its own failure.
      () => undefined,
    );
  }
}
