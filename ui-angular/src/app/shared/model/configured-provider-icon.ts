import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from "@angular/core";
import { iconData, type IconName } from "@ui/components/icon-data.ts";
import {
  type ProviderPresentation,
  resolveProviderIconName,
} from "@ui/components/provider-icon-data.ts";
import { AuthenticatedAvatarRouteLoader } from "@ui/lib/authenticated-avatar-route.ts";
import { IconDirective } from "../carbon/icon.directive";
import { ProviderAsset } from "./provider-artwork";

const isIconName = (name: string): name is IconName => Object.hasOwn(iconData, name);

/**
 * The icon that a gateway configured for a provider: a bundled symbol, another brand or a picture
 * that needs the sign-in. The projected icon stands in while there is no picture.
 */
@Component({
  selector: "app-configured-provider-icon",
  imports: [IconDirective, ProviderAsset],
  template: `
    @if (symbol(); as symbol) {
      <svg [appIcon]="symbol"></svg>
    } @else if (brand(); as brand) {
      <app-provider-asset [icon]="brand" />
    } @else if (picture(); as url) {
      <img alt="" aria-hidden="true" [src]="url" (error)="failed.set(true)" />
    } @else {
      <ng-content />
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    svg,
    img {
      display: block;
      width: 100%;
      height: 100%;
    }

    img {
      object-fit: contain;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ConfiguredProviderIcon {
  readonly icon = input.required<NonNullable<ProviderPresentation["providerIcon"]>>();

  private readonly name = computed(() => {
    const icon = this.icon();
    return icon.source === "builtin" ? icon.name : null;
  });
  private readonly route = computed(() => {
    const icon = this.icon();
    return icon.source === "asset" ? icon.url : null;
  });
  protected readonly symbol = computed(() => {
    const name = this.name();
    return name !== null && isIconName(name) ? iconData[name] : null;
  });
  protected readonly brand = computed(() => {
    const name = this.name();
    return name === null ? null : resolveProviderIconName(name);
  });
  protected readonly failed = linkedSignal({ source: this.route, computation: () => false });
  protected readonly picture = signal<string | null>(null);

  constructor() {
    const changes = signal(0);
    const loader = new AuthenticatedAvatarRouteLoader(() => changes.update((count) => count + 1), {
      gatewayContext: true,
    });
    afterNextRender(() => loader.connect());
    inject(DestroyRef).onDestroy(() => loader.disconnect());
    effect(() => {
      changes();
      const route = this.failed() ? null : this.route();
      untracked(() =>
        this.picture.set(loader.withActiveRoutes(() => (route ? loader.resolve(route) : null))),
      );
    });
  }
}
