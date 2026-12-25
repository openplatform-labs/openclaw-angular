import { ChangeDetectionStrategy, Component, computed, input, model } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import {
  CHECKS_LABELS,
  countChecks,
  failingNames,
  groupChecks,
  type ReaderChecksData,
  RING_ICONS,
  ringSegments,
} from "./checks-model";
import { documentUrl, ReaderLink } from "./document-url";
import { ReaderCheckRow } from "./reader-check-row";

let instances = 0;

/** The automatic checks of a change, folded into one line until the user opens them. */
@Component({
  selector: "section[appReaderChecks]",
  imports: [IconDirective, InlineAlert, ReaderCheckRow, ReaderLink, TranslatePipe],
  templateUrl: "./reader-checks.html",
  host: {
    "data-reader-section": "checks",
    tabindex: "-1",
    "[class]": "'lr-checks lr-checks--' + checks().state",
    "[class.lr-checks--expanded]": "expanded()",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReaderChecks {
  readonly checks = input.required<ReaderChecksData>({ alias: "appReaderChecks" });
  readonly base = input.required<string>();
  /** The name of the site, for the link to all checks. */
  readonly provider = input.required<string>();
  readonly refreshState = input<"idle" | "loading" | "error">();
  readonly expanded = model(false);

  protected readonly listId = `lr-checks-${(instances += 1)}`;
  protected readonly icons = {
    chevronDown: iconFor("chevronDown"),
    chevronRight: iconFor("chevronRight"),
    external: iconFor("externalLink"),
  };
  protected readonly label = computed(() => t("linkReader.checks"));
  protected readonly stateIcon = computed(() => RING_ICONS[this.checks().state]);
  protected readonly groups = computed(() => groupChecks(this.checks()));
  protected readonly ring = computed(() => ringSegments(this.checks(), this.groups()));
  protected readonly failing = computed(() => failingNames(this.groups()));
  protected readonly missing = computed(
    () => countChecks(this.checks()) - this.checks().items.length,
  );
  protected readonly source = computed(() => {
    const { url } = this.checks();
    return url ? documentUrl(url, this.base())?.href : undefined;
  });
  protected readonly title = computed(() => {
    const { state, items } = this.checks();
    return state === "unavailable" && items.length
      ? t("linkReader.checksIncomplete")
      : t(CHECKS_LABELS[state]);
  });
  /** What the title does not say already. */
  protected readonly summary = computed(() => {
    const { state, summary } = this.checks();
    return summary === t(CHECKS_LABELS[state]) ? undefined : summary;
  });
}
