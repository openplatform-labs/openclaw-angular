import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from "@angular/core";
import type { PluginCatalogEntry } from "@openclaw/gateway-protocol/schema/plugins";
import { PluginIconOwner, pluginIconFetchContext } from "@ui/pages/plugins/plugin-icon-owner.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { PluginArtTile } from "../../../pages/plugins/detail/art-tile";

/** The picture of an installed plugin. It loads once, so make a new one when the plugin changes. */
@Component({
  selector: "app-sidebar-plugin-art",
  imports: [PluginArtTile],
  template: `
    <app-plugin-art-tile
      tileClass="sidebar-customize__plugin-icon"
      [slug]="plugin().id"
      [name]="initial()"
      [iconUrl]="iconUrl()"
      [loading]="plugin().hasIcon === true && !unavailable()"
      [registerIcon]="plugin().hasIcon ? register : undefined"
      (iconError)="iconFailed()"
    />
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarPluginArt {
  readonly plugin = input.required<PluginCatalogEntry>();

  protected readonly initial = computed(() => Array.from(this.plugin().name.trim())[0] ?? "");
  protected readonly iconUrl = signal<string | undefined>(undefined);
  protected readonly unavailable = signal(false);

  private readonly context = inject(APPLICATION_CONTEXT);
  private shown = true;
  private readonly icons = new PluginIconOwner({
    getFetchContext: () => pluginIconFetchContext(this.context),
    isConnected: () => this.shown,
    onUrlsChange: (urls) => this.iconUrl.set(urls[this.plugin().id]),
    onUnavailable: () => this.unavailable.set(true),
  });

  protected readonly register = () => {
    this.icons.load(this.plugin().id);
    return () => {
      this.shown = false;
      this.icons.reset();
    };
  };

  protected iconFailed(): void {
    this.icons.handleError(this.plugin().id);
    this.unavailable.set(true);
  }
}
