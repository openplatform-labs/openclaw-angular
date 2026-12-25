import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { CHECK_ICONS, CHECK_LABELS, type ReaderCheck } from "./checks-model";
import { documentUrl, ReaderLink } from "./document-url";

/** `<li [appReaderCheckRow]="check" [base]="detail.url"></li>` */
@Component({
  selector: "li[appReaderCheckRow]",
  imports: [IconDirective, NgTemplateOutlet, ReaderLink],
  template: `
    @if (url(); as href) {
      <a appReaderLink class="lr-check-row" data-link-reader-external="" [attr.href]="href">
        <ng-container [ngTemplateOutlet]="content" />
        <span class="lr-check-external" aria-hidden="true"><svg [appIcon]="external"></svg></span>
      </a>
    } @else {
      <span class="lr-check-row"><ng-container [ngTemplateOutlet]="content" /></span>
    }
    <ng-template #content>
      <span class="lr-check-symbol" role="img" [attr.aria-label]="state()"
        ><svg [appIcon]="icon()"></svg
      ></span>
      <span class="lr-check-name">{{ check().name }}</span>
      @if (detail(); as text) {
        <span class="lr-check-detail">{{ text }}</span>
      }
    </ng-template>
  `,
  host: { "[class]": "'lr-check lr-check--' + check().state" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReaderCheckRow {
  readonly check = input.required<ReaderCheck>({ alias: "appReaderCheckRow" });
  readonly base = input.required<string>();

  protected readonly external = iconFor("externalLink");
  protected readonly icon = computed(() => CHECK_ICONS[this.check().state]);
  protected readonly state = computed(() => t(CHECK_LABELS[this.check().state]));
  /** What the icon does not say already. */
  protected readonly detail = computed(() => {
    const { detail } = this.check();
    return detail === this.state() ? undefined : detail;
  });
  protected readonly url = computed(() => {
    const { url } = this.check();
    return url ? documentUrl(url, this.base())?.href : undefined;
  });
}
