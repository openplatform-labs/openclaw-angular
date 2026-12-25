import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  type TemplateRef,
} from "@angular/core";
import { resolveProviderIconName } from "@ui/components/provider-icon-data.ts";
import { ProviderFallbackIcon } from "../model/provider-artwork";
import { ProviderIcon } from "../model/provider-icon";
import { Spinner } from "../ui/spinner";

/** The provider of a sign-in, in a ring that turns while the person is in the browser. */
@Component({
  selector: "app-sign-in-badge",
  imports: [NgTemplateOutlet, ProviderFallbackIcon, ProviderIcon, Spinner],
  template: `
    @if (waiting()) {
      <app-spinner [size]="size()" />
    }
    @if (icon(); as icon) {
      <span class="picture"><ng-container [ngTemplateOutlet]="icon" /></span>
    } @else if (brand(); as brand) {
      <app-provider-icon [provider]="brand" [size]="iconSize()" />
    } @else {
      <app-provider-fallback-icon
        [label]="providerLabel() || brandId() || '?'"
        [size]="iconSize()"
      />
    }
  `,
  host: {
    "aria-hidden": "true",
    "[style.--badge-size.px]": "size()",
    "[style.--badge-icon-size.px]": "iconSize()",
  },
  styles: `
    :host {
      position: relative;
      display: inline-grid;
      flex: none;
      place-items: center;
      width: var(--badge-size);
      height: var(--badge-size);
    }

    app-spinner {
      --spinner-mask: var(--spinner-mask-large);

      position: absolute;
      inset: 0;
      color: var(--accent);
      animation-duration: 1.2s;
    }

    .picture {
      display: grid;
      place-items: center;
      width: var(--badge-icon-size);
      height: var(--badge-icon-size);
      overflow: hidden;
      border-radius: var(--radius-md);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SignInBadge {
  /** The owner's picture, in place of the provider's icon. */
  readonly icon = input<TemplateRef<unknown>>();
  readonly brandId = input<string>();
  readonly providerLabel = input<string>();
  readonly waiting = input(false);
  readonly compact = input(false);

  protected readonly size = computed(() => (this.compact() ? 44 : 64));
  protected readonly iconSize = computed(() => (this.compact() ? 28 : 40));
  protected readonly brand = computed(() => {
    const id = this.brandId();
    return id && resolveProviderIconName(id) ? id : null;
  });
}
