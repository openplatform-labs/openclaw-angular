/**
 * The host for native plugin views. A plugin brings a bundle with its own framework, and mounts into
 * containers that we give it; the contract is `openclaw/plugin-sdk/control-ui`. Loading, admission
 * and scoping are the unchanged modules of ui/src: `context.plugins` is the runtime, and only what
 * the gateway grants, from this origin and in a secure context, ever runs.
 *
 * A page, panel, widget or other view that a plugin registered:
 *
 *     protected readonly plugins = injectPlugins();
 *     protected readonly native = computed(() =>
 *       this.plugins()?.registrations("pages").some((entry) => entry.key === this.key()),
 *     );
 *
 *     @if (native()) {
 *       <openclaw-plugin-view kind="pages" [contributionKey]="key()" [props]="props()" />
 *     } @else if (plugins()?.isLoading(pluginId())) {
 *       …
 *     } @else {
 *       <app-plugin-ui-disabled [pluginId]="pluginId()" />
 *     }
 *
 * `props` may change at any time; the view ends and starts again when its session, agent or tool
 * call changes, and when the gateway replaces the plugin. Errors, "Retry plugin view" and the focus
 * (`element.focus()` on the host element) are handled here. The style sheet with the class names
 * that plugins are written against loads with the first view.
 *
 * A place that a plugin can replace is `ng-template[appPluginSurface]`. What plugins add to a header,
 * a composer or a message is `<openclaw-plugin-contributions>`.
 *
 * In code of the first load, import PluginSurface from its own file. For a chat pane see
 * chat/registration.ts, for the settings views settings/index.ts, which pages load on demand.
 */
export { PluginSurface } from "./view/plugin-surface";
export { type PluginDefaultMount, PluginView, type PluginViewKind } from "./view/plugin-view";
export { injectPlugins } from "./plugins-signal";

export {
  type PluginContributionKind,
  PluginContributions,
} from "./contributions/plugin-contributions";

export { PluginManager } from "./manager/plugin-manager";
export { CUSTOM_UI_DISABLED, PluginUiDisabled } from "./manager/plugin-ui-disabled";

/** The board hands its view of a session's dashboard over here, for `host.components`. */
export { type PluginDashboardLoader, registerPluginDashboard } from "./components/dashboard";
