import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { flag } from "../carbon/carbon-element";
import { CdsButton } from "../carbon/elements/button";
import { CdsLink } from "../carbon/elements/link";

/** A link inside a text that opens in a new tab: `<app-docs-link [url]="docs">…</app-docs-link>`. */
@Component({
  selector: "app-docs-link",
  imports: [CdsLink],
  template: `<cds-link inline [href]="url()" [target]="target" [rel]="rel"
    ><ng-content
  /></cds-link>`,
  styles: `
    /* The size of the text around it, and no space after it, which its template has. */
    cds-link {
      display: inline-flex;

      --cds-body-compact-01-font-size: 1em;
      --cds-body-compact-01-line-height: inherit;
      --cds-body-compact-01-letter-spacing: inherit;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DocsLink {
  readonly url = input.required<string>();

  protected readonly target = EXTERNAL_LINK_TARGET;
  protected readonly rel = buildExternalLinkRel();
}

/** "Learn more", at the end of a description. */
@Component({
  selector: "app-learn-more-link",
  imports: [DocsLink, TranslatePipe],
  template: `<app-docs-link [url]="url()">{{ "common.learnMore" | t }}</app-docs-link>`,
  host: { class: "learn-more-link" },
  styles: `
    :host {
      white-space: nowrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LearnMoreLink {
  readonly url = input.required<string>();
}

/** "Retry", beside a message about something that failed. */
@Component({
  selector: "app-retry-action",
  imports: [CdsButton, TranslatePipe],
  template: `
    <cds-button size="sm" kind="tertiary" [type]="type()" [disabled]="disabled()" (click)="run()">{{
      label() ?? ("common.retry" | t)
    }}</cds-button>
  `,
  host: { "[style.display]": "'inline-flex'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class RetryAction {
  readonly label = input<string>();
  readonly type = input<"button" | "submit" | "reset">("button");
  readonly disabled = input(false, { transform: flag });
  readonly retry = output<void>();

  protected run(): void {
    if (!this.disabled()) this.retry.emit();
  }
}
