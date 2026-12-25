import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { SessionOwnerChip } from "../../shared/identity/session-owner-chip";
import { IconButton } from "../../shared/ui/icon-button";
import { iconFor } from "../../shared/ui/icons";
import { authorName, type DashboardAuthorOption, type GalleryHandlers } from "./gallery-data";

/** Says above the gallery whose dashboards are shown, and removes that filter. */
@Component({
  selector: "app-dashboard-author-chip",
  imports: [IconButton, SessionOwnerChip, TranslatePipe],
  template: `
    @if (picked()[0]; as first) {
      <div class="dashboards-chips">
        <span class="dashboards-chip">
          @if (picked().length > 1) {
            <span class="dashboards-chip__stack" aria-hidden="true">
              @for (author of picked().slice(0, 3); track author.id) {
                <openclaw-session-owner-chip [owner]="author.avatar" size="row" />
              }
            </span>
            <span>{{ "dashboardsPage.authorCount" | t: { count: "" + picked().length } }}</span>
          } @else {
            <span class="dashboards-chip__prefix">{{ "dashboardsPage.authorIs" | t }}</span>
            <openclaw-session-owner-chip [owner]="first.avatar" size="row" />
            <span class="dashboards-chip__name">{{ name(first) }}</span>
          }
          <button
            appIconButton
            class="dashboards-chip__remove"
            [size]="28"
            [icon]="removeIcon"
            [label]="'dashboardsPage.removeAuthorFilter' | t"
            [tooltip]="false"
            (click)="handlers().onFilterChange({ ownerIds: [] })"
          ></button>
        </span>
      </div>
    }
  `,
  styleUrl: "./styles/author-chip.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DashboardAuthorChip {
  readonly authors = input.required<readonly DashboardAuthorOption[]>();
  readonly selected = input.required<readonly string[]>();
  readonly selfId = input<string>();
  readonly handlers = input.required<GalleryHandlers>();

  protected readonly removeIcon = iconFor("x");
  protected readonly picked = computed(() =>
    this.selected().flatMap((id) => this.authors().find((author) => author.id === id) ?? []),
  );

  protected name(author: DashboardAuthorOption): string {
    return authorName(author, this.selfId());
  }
}
