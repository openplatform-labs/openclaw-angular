import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { ProviderFallbackIcon } from "../../../shared/model/provider-artwork";
import { ProviderIcon } from "../../../shared/model/provider-icon";
import { resolveSetupBrandIcon, type SetupIconEntry } from "../state/icon-loader";
import type { ModelSetupModel } from "../state/model-setup-owner";

/** The bundled brand of an entry, or the picture that the gateway fetched, or a letter. */
@Component({
  selector: "app-setup-icon",
  imports: [ProviderFallbackIcon, ProviderIcon],
  template: `
    @if (brand(); as brand) {
      <app-provider-icon [provider]="brand" [size]="size()" />
    } @else if (url(); as url) {
      <img
        [src]="url"
        [alt]="entry().label"
        [width]="size()"
        [height]="size()"
        (error)="invalidate()"
      />
    } @else {
      <app-provider-fallback-icon [label]="entry().label" [size]="size()" />
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex: none;
    }

    img {
      border-radius: var(--radius-sm);
      object-fit: contain;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SetupIcon {
  readonly entry = input.required<SetupIconEntry>();
  readonly view = input.required<Pick<ModelSetupModel, "iconUrls" | "onIconError">>();
  readonly size = input(24);

  protected readonly brand = computed(() => resolveSetupBrandIcon(this.entry()));
  protected readonly url = computed(() => {
    const { icon } = this.entry();
    return icon ? this.view().iconUrls[icon] : undefined;
  });

  protected invalidate(): void {
    const { icon } = this.entry();
    if (icon) {
      this.view().onIconError(icon);
    }
  }
}
