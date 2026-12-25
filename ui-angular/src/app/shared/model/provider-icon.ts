import { NgTemplateOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import {
  providerDisplayLabel,
  type ProviderPresentation,
  resolveProviderIconName,
} from "@ui/components/provider-icon-data.ts";
import { ConfiguredProviderIcon } from "./configured-provider-icon";
import { ProviderAsset, ProviderFallbackIcon } from "./provider-artwork";
import { injectProviderCatalog } from "./provider-presentation";

/**
 * The icon of a model provider: the one that the gateway configured, else the brand, else the brand
 * of the model's maker, else a letter. It is decoration, so write the name beside it.
 *
 *     <app-provider-icon [provider]="model.provider" [family]="hint" [size]="16" />
 */
@Component({
  selector: "app-provider-icon",
  imports: [ConfiguredProviderIcon, NgTemplateOutlet, ProviderAsset, ProviderFallbackIcon],
  template: `
    @if (shown()?.providerIcon; as icon) {
      @defer (on immediate) {
        <app-configured-provider-icon [icon]="icon"
          ><ng-container [ngTemplateOutlet]="standard"
        /></app-configured-provider-icon>
      } @placeholder {
        <ng-container [ngTemplateOutlet]="standard" />
      } @error {
        <ng-container [ngTemplateOutlet]="standard" />
      }
    } @else {
      <ng-container [ngTemplateOutlet]="standard" />
    }

    <ng-template #standard>
      @if (brand(); as brand) {
        <app-provider-asset [icon]="brand" />
      } @else {
        <app-provider-fallback-icon [label]="label()" [size]="size()" />
      }
    </ng-template>
  `,
  host: {
    "aria-hidden": "true",
    "[style.width.px]": "size()",
    "[style.height.px]": "size()",
  },
  styles: `
    :host {
      display: inline-grid;
      flex: none;
      place-items: center;
      color: var(--muted);
      vertical-align: middle;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProviderIcon {
  private readonly catalog = injectProviderCatalog();

  readonly provider = input.required<string>();
  /** By default what the model catalog says about the provider. `null` shows the bundled brand. */
  readonly presentation = input<ProviderPresentation | null>();
  /** The maker of the model (see `modelMakerIconHint`), for a provider without an icon. */
  readonly family = input<string>();
  readonly size = input(20);

  protected readonly shown = computed(() => {
    const own = this.presentation();
    return own === undefined ? this.catalog.presentation(this.provider()) : (own ?? undefined);
  });
  protected readonly brand = computed(() => {
    const family = this.family();
    return (
      resolveProviderIconName(this.provider()) ?? (family ? resolveProviderIconName(family) : null)
    );
  });
  protected readonly label = computed(() => providerDisplayLabel(this.provider(), this.shown()));
}
