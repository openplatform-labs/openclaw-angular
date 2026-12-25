import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import { inferControlUiPublicAssetPath } from "@ui/app/public-assets.ts";
import {
  resolveCloudProfileIconData,
  type CloudProfileIdentity,
} from "@ui/components/cloud-profile-icon-data.ts";
import { iconData } from "@ui/components/icon-data.ts";
import { IconDirective } from "../../carbon/icon.directive";

/** The brand of a cloud provider, or a drawing for one without. It is decoration. */
@Component({
  selector: "app-cloud-profile-icon",
  imports: [IconDirective],
  template: `
    @if (asset(); as asset) {
      <span [attr.data-provider-icon]="asset.id" [style.--provider-icon-url]="asset.url"></span>
    } @else {
      <svg [appIcon]="icon()"></svg>
    }
  `,
  host: {
    class: "cloud-profile-icon",
    "aria-hidden": "true",
    "[style.width.px]": "size()",
    "[style.height.px]": "size()",
  },
  styles: `
    :host {
      display: inline-flex;
      flex: none;
      color: inherit;
    }

    :host > * {
      width: 100%;
      height: 100%;
    }

    span {
      background: currentColor;
      mask: var(--provider-icon-url) center / contain no-repeat;
    }

    [data-provider-icon="hetzner"] {
      mask-size: 88%;
    }

    @media (forced-colors: active) {
      span {
        background: CanvasText;
        forced-color-adjust: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CloudProfileIcon {
  readonly profile = input<CloudProfileIdentity>();
  readonly size = input(14);

  private readonly data = computed(() => resolveCloudProfileIconData(this.profile()));
  protected readonly asset = computed(() => {
    const id = this.data().providerId;
    return id === undefined
      ? null
      : { id, url: `url("${inferControlUiPublicAssetPath(`cloud-provider-icons/${id}.svg`)}")` };
  });
  protected readonly icon = computed(() => iconData[this.data().iconName ?? "cloud"]);
}
