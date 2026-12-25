import { ChangeDetectionStrategy, Component, ViewEncapsulation } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";

/** Stands where the title of a session comes as soon as it has one. */
@Component({
  selector: "app-session-title-placeholder",
  template: `<span class="skeleton" aria-hidden="true"></span>`,
  styles: `
    .session-title-placeholder {
      --skeleton-base: color-mix(in srgb, var(--text) 9%, transparent);

      display: inline-flex;
      align-items: center;
      width: 9.5em;
      height: 20px;
      vertical-align: middle;
    }

    .session-title-placeholder > span {
      display: block;
      width: 100%;
      height: 7px;
      border-radius: 3.5px;
      mask-image: linear-gradient(90deg, black 70%, transparent);
    }
  `,
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "session-title-placeholder",
    role: "status",
    "aria-busy": "true",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionTitlePlaceholder {
  protected readonly label = () => t("common.loading");
}
