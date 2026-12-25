import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
} from "@angular/core";
import { PluginIconOwner, pluginIconFetchContext } from "@ui/pages/plugins/plugin-icon-owner.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { storeSignal } from "../../core/state/store-signal";

/**
 * The picture that the gateway has for a plugin. Until it is there, and when there is none, the
 * content is shown:
 *
 *     <app-plugin-artwork [pluginId]="plugin.id"><svg [appIcon]="plug"></svg></app-plugin-artwork>
 *
 * The picture fills the element around it, or takes the size in `--plugin-artwork-size`.
 */
@Component({
  selector: "app-plugin-artwork",
  template: `
    @if (url(); as url) {
      <img alt="" [src]="url" (error)="owner?.handleError(pluginId())" />
    } @else {
      <ng-content />
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    img {
      display: block;
      width: var(--plugin-artwork-size, 100%);
      height: var(--plugin-artwork-size, 100%);
      object-fit: contain;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginArtwork {
  readonly pluginId = input.required<string>();

  protected owner: PluginIconOwner | undefined;
  private readonly urls = signal<Record<string, string>>({});
  protected readonly url = computed(() => this.urls()[this.pluginId()]);

  constructor() {
    const context = inject(APPLICATION_CONTEXT);
    const connection = storeSignal(context.gateway, () => context.gateway.connectionRevision, {
      equal: Object.is,
    });
    effect((onCleanup) => {
      const pluginId = this.pluginId();
      connection();
      let active = true;
      const owner = new PluginIconOwner({
        getFetchContext: () => pluginIconFetchContext(context),
        isConnected: () => active,
        onUrlsChange: (urls) => {
          if (active) {
            this.urls.set(urls);
          }
        },
      });
      this.owner = owner;
      untracked(() => owner.load(pluginId));
      onCleanup(() => {
        owner.reset();
        active = false;
      });
    });
  }
}
