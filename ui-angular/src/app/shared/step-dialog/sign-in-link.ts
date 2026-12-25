import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import launch from "@carbon/icons/es/arrow--up-right/16.js";
import { Button } from "../ui/button";

/** Opens the provider's page in a new tab. Without an address it keeps its place, disabled. */
@Component({
  selector: "app-sign-in-link",
  imports: [Button],
  template: `
    <a
      appButton
      data-link-reader-external
      target="_blank"
      rel="noreferrer"
      [kind]="kind()"
      [size]="size()"
      [icon]="external() ? launch : undefined"
      [attr.href]="url() ?? null"
      [attr.role]="url() ? null : 'link'"
      [attr.aria-disabled]="url() ? null : 'true'"
      [attr.data-modal-primary-focus]="focused() ? '' : null"
      ><ng-content
    /></a>
  `,
  styles: `
    :host {
      display: inline-flex;
    }

    a[aria-disabled] {
      opacity: 0.5;
      cursor: not-allowed;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignInLink {
  readonly url = input<string>();
  readonly kind = input<"primary" | "tertiary">("primary");
  readonly size = input<"sm" | "md">("md");
  /** Shows an arrow for a page that is not open yet. */
  readonly external = input(false);
  /** Takes the focus when the step appears. */
  readonly primaryFocus = input(false);

  protected readonly launch = launch;
  protected readonly focused = computed(() => this.primaryFocus() && Boolean(this.url()));
}
