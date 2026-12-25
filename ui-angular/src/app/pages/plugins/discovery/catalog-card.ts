import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
} from "@angular/core";
import { pathForPluginCatalogEntry } from "@ui/app-route-paths.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import { handleNavigationClick } from "@ui/lib/navigation-click.ts";
import type { PluginDiscoveryEntry } from "@ui/lib/plugins/index.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { observeIntersection } from "../../../core/adapters/observers";
import { flag } from "../../../shared/carbon/carbon-element";
import { PluginArtTile } from "../detail/art-tile";
import { PluginInstallAction } from "../lifecycle/plugin-install-action";
import { PluginAuthor, PluginOfficialBadge, PluginStateStatus } from "../parts/plugin-card-parts";
import { PluginRowMessageView } from "../parts/plugin-row-message";
import { createPluginCatalogCard } from "../state/catalog-card";
import type { PluginRowMessage } from "../state/plugin-row-message";
import type { PluginsPageModel } from "../state/plugins-page-state";
import type { PluginsView } from "../state/plugins-view";
import { resolvePluginCatalogIconUrl } from "../state/presentation";

registerEnglishCatalog(registerPluginManagementEnglish);

/** One plugin of the catalog: `<article appPluginCatalogCard [plugin] [page] [view] (open)>`. */
@Component({
  selector: "article[appPluginCatalogCard]",
  imports: [
    PluginArtTile,
    PluginAuthor,
    PluginInstallAction,
    PluginOfficialBadge,
    PluginRowMessageView,
    PluginStateStatus,
  ],
  templateUrl: "./catalog-card.html",
  styleUrl: "./catalog-card.css",
  host: {
    class: "plugin-catalog-card plugin-catalog-row plugin-catalog-entry",
    "[attr.data-plugin-id]": "plugin().id",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginCatalogCardView {
  readonly plugin = input.required<PluginDiscoveryEntry>();
  readonly page = input.required<PluginsPageModel>();
  readonly view = input.required<PluginsView>();
  /** Says "Installed" beside the dot, in a list of plugins that mostly are not. */
  readonly showInstalled = input(false, { transform: flag });
  readonly open = output<string>();

  protected readonly card = createPluginCatalogCard(() => this.view().cardInput(this.plugin()));
  protected readonly href = computed(() =>
    pathForPluginCatalogEntry(this.plugin().id, this.page().context.basePath),
  );
  protected readonly icon = computed(
    () => {
      const page = this.page();
      const { catalogIconUrls, iconUrls } = page.read();
      const { catalog, local } = this.plugin();
      const { imageUrl } = catalog;
      const { pluginId } = local;
      return {
        url: resolvePluginCatalogIconUrl(
          { ...(pluginId ? { pluginId } : {}), ...(imageUrl ? { imageUrl } : {}) },
          { iconUrls: catalogIconUrls, pluginIconUrls: iconUrls },
        ),
        loading:
          (pluginId !== undefined && page.icons.installed.isLoading(pluginId)) ||
          (imageUrl !== undefined && page.icons.catalog.isLoading(imageUrl)),
      };
    },
    { equal: (left, right) => left.url === right.url && left.loading === right.loading },
  );
  protected readonly notice = computed((): PluginRowMessage | undefined => {
    const text = this.card.installedState() ? this.card.notice() : null;
    return text ? { kind: "info", text } : undefined;
  });
  /** What the installation will change besides the plugin. */
  protected readonly disclosure = computed(() =>
    this.card.installedState() ? null : this.card.notice(),
  );
  protected readonly connectText = computed(() => t("pluginsPage.auth.connect"));

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const stop = observeIntersection(
        [element],
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            stop();
            this.card.reveal();
          }
        },
        { root: element.closest(".content"), rootMargin: "400px 0px" },
      );
      destroyRef.onDestroy(stop);
    });
  }

  protected follow(event: MouseEvent): void {
    handleNavigationClick(event, () => this.open.emit(this.plugin().id));
  }
}
