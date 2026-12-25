import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { LinkReaderTarget } from "@ui/components/link-reader-target.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";

/** Opens the page of the document itself: `<a [appReaderExternalAction]="target()"></a>`. */
@Component({
  selector: "a[appReaderExternalAction]",
  imports: [IconDirective],
  template: `<svg [appIcon]="icon"></svg>`,
  host: {
    class: "lr-external",
    target: "_blank",
    rel: "noopener noreferrer",
    "data-link-reader-external": "",
    "[href]": "target().href",
    "[attr.aria-label]": "label()",
    "[title]": "label()",
  },
  styles: `
    :host {
      display: inline-grid;
      flex: none;
      place-items: center;
      width: 28px;
      height: 28px;
      border-radius: var(--radius-full);
      color: var(--muted);
      transition:
        background var(--duration-fast) var(--ease-out),
        color var(--duration-fast) var(--ease-out);
    }

    :host(:hover) {
      background: var(--cds-background-hover);
      color: var(--cds-icon-primary);
    }

    :host(:active) {
      background: var(--cds-background-active);
    }

    svg {
      width: var(--chrome-icon-size);
      height: var(--chrome-icon-size);
      stroke-width: var(--chrome-icon-stroke);
    }

    @media (prefers-reduced-motion: reduce) {
      :host {
        transition: none;
      }
    }

    @media (forced-colors: active) {
      :host {
        color: LinkText;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReaderExternalAction {
  readonly target = input.required<LinkReaderTarget>({
    alias: "appReaderExternalAction",
  });

  protected readonly icon = iconFor("externalLink");
  protected readonly label = computed(() =>
    t("linkReader.openExternal", { provider: this.target().reader.label }),
  );
}
