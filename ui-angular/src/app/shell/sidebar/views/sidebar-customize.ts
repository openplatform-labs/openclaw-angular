import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  type ElementRef,
  inject,
  input,
  linkedSignal,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type {
  PluginCatalogEntry,
  PluginsListResult,
} from "@openclaw/gateway-protocol/schema/plugins";
import { titleForRoute, type NavigationRouteId } from "@ui/app-navigation.ts";
import {
  pathForPluginCatalogEntry,
  pathForPluginSettings,
  pathForRoute,
} from "@ui/app-route-paths.ts";
import type { IconName } from "@ui/components/icon-data.ts";
import { canCallGatewayMethod } from "@ui/lib/gateway-methods.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { SidebarNavLink } from "../frame/sidebar-nav-link";
import type { SidebarOwner } from "../session-data/sidebar-owner";
import { SidebarPluginArt } from "./sidebar-plugin-art";
import {
  ownerReader,
  type SidebarNavigationOwner,
  type SidebarViewHost,
} from "./sidebar-view-host";

const PAGES: ReadonlyArray<readonly [NavigationRouteId, IconName, string]> = [
  ["plugins", "plug", "tabs.plugins"],
  ["skills", "sparkles", "tabs.skills"],
  ["skill-workshop", "wandSparkles", "tabs.skillWorkshop"],
  ["templates", "blobster", "tabs.templates"],
];

type CustomizeHost = SidebarViewHost<
  SidebarNavigationOwner & Pick<SidebarOwner, "enabledRouteIds">,
  "scroll"
>;

/** The pages that extend OpenClaw, and the plugins that are installed. */
@Component({
  selector: "app-sidebar-customize",
  imports: [SidebarNavLink, SidebarPluginArt, TranslatePipe],
  template: `
    <nav #content class="sidebar-customize" [attr.aria-label]="title()">
      @for (page of pages(); track page.route) {
        <a
          appSidebarNavLink
          [href]="page.href"
          [icon]="page.icon"
          [label]="page.label"
          [active]="page.current && !(page.route === 'plugins' && pluginSelected())"
          (navigate)="host().owner.onNavigate?.(page.route)"
        ></a>
      }
      @if (plugins().length > 0) {
        <div
          class="sidebar-list-group sidebar-customize__plugins"
          role="group"
          aria-labelledby="sidebar-customize-plugins"
        >
          <div class="sidebar-section-heading">
            <span id="sidebar-customize-plugins" class="sidebar-recent-sessions__label-text">{{
              "nav.installedPlugins" | t
            }}</span>
          </div>
          @for (entry of plugins(); track entry.plugin.id) {
            <a
              appSidebarNavLink
              [href]="entry.pathname"
              [label]="entry.plugin.name"
              [active]="entry.pathname === location()"
              (navigate)="openPlugin(entry)"
            >
              <span slot="icon" class="sidebar-customize__plugin-art">
                @for (version of [entry.version]; track version) {
                  <app-sidebar-plugin-art [plugin]="entry.plugin" />
                }
              </span>
            </a>
          }
        </div>
      }
    </nav>
  `,
  styleUrls: ["../sessions/styles/section-header.css", "./styles/customize.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarCustomize {
  readonly host = input.required<CustomizeHost>();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly content = viewChild.required<ElementRef<HTMLElement>>("content");
  private readonly read = ownerReader(this.host, () => undefined);

  protected readonly title = computed(() => titleForRoute("plugins", t));
  protected readonly location = storeSignal(
    this.context.router,
    () => this.context.router.getState().location.pathname,
    { equal: Object.is },
  );
  private readonly route = this.read(({ activeRouteId }) => activeRouteId);
  private readonly basePath = this.read(({ basePath }) => basePath);
  private readonly enabledRoutes = this.read(({ enabledRouteIds }) => enabledRouteIds);
  protected readonly pages = computed(() =>
    PAGES.filter(([route]) => this.enabledRoutes()?.includes(route) ?? true).map(
      ([route, icon, label]) => ({
        route,
        icon,
        label: t(label),
        href: pathForRoute(route, this.basePath()),
        current: this.route() === route,
      }),
    ),
  );

  private readonly gateway = this.context.gateway;
  /** Changes when the list has to load again. */
  private readonly connection = storeSignal(
    this.gateway,
    () => {
      const { snapshot, connectionRevision } = this.gateway;
      return {
        client: canCallGatewayMethod(snapshot, "plugins.list", "operator.read")
          ? snapshot.client
          : null,
        revision: connectionRevision,
        generation: snapshot.pluginCapabilities?.generation,
      };
    },
    {
      equal: (a, b) =>
        a.client === b.client && a.revision === b.revision && a.generation === b.generation,
    },
  );
  /** Another connection starts with an empty list. New plugins replace the list when it is there. */
  private readonly installed = linkedSignal<string, readonly PluginCatalogEntry[]>({
    source: () => connectionKey(this.connection()),
    computation: () => [],
  });
  protected readonly plugins = computed(() =>
    this.installed().map((plugin) => {
      const { route, pathname } = pluginTarget(plugin, this.basePath());
      const { catalogId, version, installedAt, hasIcon } = plugin;
      return {
        plugin,
        route,
        pathname,
        version: JSON.stringify([catalogId, version, installedAt, Boolean(hasIcon)]),
      };
    }),
  );
  protected readonly pluginSelected = computed(() =>
    this.plugins().some(({ pathname }) => pathname === this.location()),
  );

  constructor() {
    effect((onCleanup) => {
      const { client } = this.connection();
      if (!client) {
        this.installed.set([]);
        return;
      }
      let current = true;
      onCleanup(() => (current = false));
      untracked(() => client.request<PluginsListResult>("plugins.list", {})).then(
        ({ plugins }) => current && this.installed.set(sortInstalled(plugins)),
        () => current && this.installed.set([]),
      );
    });
    effect((onCleanup) => {
      const { scroll } = this.host();
      const content = this.content().nativeElement;
      const stop = untracked(() => scroll.observeContent(content));
      onCleanup(() => stop?.());
    });
  }

  protected openPlugin({ route, pathname }: ReturnType<typeof pluginTarget>): void {
    this.host().owner.onNavigate?.(route, { pathname });
  }
}

let clients = 0;
const clientIds = new WeakMap<object, number>();

function connectionKey({ client, revision }: { client: object | null; revision: number }): string {
  if (!client) {
    return `none:${revision}`;
  }
  let id = clientIds.get(client);
  if (id === undefined) {
    id = clients += 1;
    clientIds.set(client, id);
  }
  return `${id}:${revision}`;
}

/** Those that did not come with OpenClaw first, the newest of them on top. */
function sortInstalled(plugins: readonly PluginCatalogEntry[]): PluginCatalogEntry[] {
  return plugins
    .filter((plugin) => plugin.installed)
    .toSorted(
      (left, right) =>
        Number(left.origin === "bundled") - Number(right.origin === "bundled") ||
        (right.installedAt ?? -1) - (left.installedAt ?? -1) ||
        left.name.localeCompare(right.name),
    );
}

function pluginTarget(plugin: PluginCatalogEntry, basePath: string) {
  return plugin.catalogId
    ? { route: "plugins" as const, pathname: pathForPluginCatalogEntry(plugin.catalogId, basePath) }
    : { route: "plugin-settings" as const, pathname: pathForPluginSettings(plugin.id, basePath) };
}
