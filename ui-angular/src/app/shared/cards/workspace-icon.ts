import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  signal,
} from "@angular/core";
import type { WorkspaceIconSource } from "@ui/components/workspace-icon-source.ts";
import { AuthenticatedAvatarRouteLoader } from "@ui/lib/authenticated-avatar-route.ts";
import { IconDirective } from "../carbon/icon.directive";
import { iconFor } from "../ui/icons";

/**
 * The icon of a workspace or project. `source` comes from `resolveWorkspaceIconSource()`. Until the
 * icon is there, and when there is none, the content is shown, or a folder without content.
 *
 * The icon fills the element around it, or takes the size in `--workspace-icon-size`.
 */
@Component({
  selector: "openclaw-workspace-icon",
  imports: [IconDirective],
  template: `
    @if (image(); as image) {
      <img
        class="workspace-icon"
        alt=""
        aria-hidden="true"
        decoding="async"
        [src]="image"
        (error)="undecodable.set(true)"
      />
    } @else {
      <span class="workspace-icon-fallback" aria-hidden="true">
        <ng-content><svg [appIcon]="folder"></svg></ng-content>
      </span>
    }
  `,
  styles: `
    :host,
    .workspace-icon-fallback {
      display: contents;
    }

    img,
    svg {
      display: block;
      flex: none;
      width: var(--workspace-icon-size, 100%);
      height: var(--workspace-icon-size, 100%);
    }

    img {
      border-radius: 2px;
      object-fit: contain;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WorkspaceIcon {
  readonly source = input.required<WorkspaceIconSource | null>();

  protected readonly folder = iconFor("folder");
  protected readonly undecodable = linkedSignal({
    source: computed(() => this.source()?.routeUrl),
    computation: () => false,
  });
  private readonly loaded = signal(0);
  private readonly loader = new AuthenticatedAvatarRouteLoader(
    () => this.loaded.update((revision) => revision + 1),
    { retryUnavailable: true },
  );
  protected readonly image = computed(() => {
    this.loaded();
    const source = this.source();
    const wanted = source?.authReady && !this.undecodable() ? source : null;
    return this.loader.withActiveRoutes(
      () => wanted && this.loader.resolve(wanted.routeUrl, wanted.authTokens, wanted.connectionId),
    );
  });

  constructor() {
    this.loader.connect();
    inject(DestroyRef).onDestroy(() => this.loader.disconnect());
  }
}
