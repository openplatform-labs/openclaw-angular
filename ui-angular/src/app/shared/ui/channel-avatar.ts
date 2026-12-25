import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from "@angular/core";
import { AuthenticatedAvatarRouteLoader } from "@ui/lib/authenticated-avatar-route.ts";
import { flag } from "../carbon/carbon-element";

/**
 * The picture of a channel or a room behind the gateway's sign-in, 20 px. The content is shown
 * until it is there. It stays mounted, so that it keeps its state when the picture fails.
 */
@Component({
  selector: "app-channel-avatar",
  template: `
    <span [style.display]="picture() ? 'none' : 'contents'"><ng-content /></span>
    @if (picture(); as url) {
      <img
        alt=""
        aria-hidden="true"
        decoding="async"
        height="20"
        width="20"
        [src]="url"
        (error)="undecodable.set(true)"
      />
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    img {
      display: block;
      border-radius: var(--radius-full);
      object-fit: cover;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChannelAvatar {
  readonly routeUrl = input.required<string | null | undefined>();
  readonly authTokens = input<readonly string[]>([]);
  readonly authReady = input(false, { transform: flag });

  protected readonly picture = signal<string | null>(null);
  protected readonly undecodable = linkedSignal({
    source: this.routeUrl,
    computation: () => false,
  });

  constructor() {
    const revision = signal(0);
    const loader = new AuthenticatedAvatarRouteLoader(() => revision.update((value) => value + 1));
    loader.connect();
    inject(DestroyRef).onDestroy(() => loader.disconnect());
    effect(() => {
      revision();
      const url = this.routeUrl();
      const tokens = this.authTokens();
      const available = this.authReady() && !this.undecodable();
      this.picture.set(
        loader.withActiveRoutes(() => (url && available ? loader.resolve(url, tokens) : null)),
      );
    });
  }
}
