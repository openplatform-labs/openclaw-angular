import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import { formatRelativeTimestamp } from "@ui/lib/format.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { RefreshButton } from "../../../shared/ui/refresh-button";

/** Refreshes a list of this page and says in its tooltip how old the list is. */
@Component({
  selector: "app-channel-refresh",
  imports: [RefreshButton, TranslatePipe],
  template: `
    <app-refresh-button
      class="channels-refresh"
      [label]="'common.refresh' | t"
      [tooltip]="updated()"
      [busy]="busy()"
      [disabled]="disabled()"
      (refresh)="refresh.emit()"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelRefresh {
  readonly updatedAt = input<number | null>(null);
  readonly busy = input.required<boolean>();
  readonly disabled = input.required<boolean>();
  readonly refresh = output();

  protected readonly updated = computed(() => {
    const updatedAt = this.updatedAt();
    return updatedAt
      ? t("channels.hub.updatedAgo", { ago: formatRelativeTimestamp(updatedAt) })
      : t("common.na");
  });
}
