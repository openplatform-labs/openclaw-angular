import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from "@angular/core";
import type {
  McpAppDiscoveredEntrypoint,
  McpAppDiscoveredServer,
} from "@openclaw-src/shared/mcp-app-extensions.js";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { flag } from "../../carbon/carbon-element";
import { lazyComponent } from "../../content-views/lazy-component";
import { McpAppLazyPart } from "../lazy-part";
import { createMcpAppCatalog, type McpAppCatalogStore } from "./create-mcp-app-catalog";

/** Where the apps are offered: on a page, beside a conversation, in the sidebar, or for a file. */
export type McpAppCatalogSurface = "global" | "thread" | "sidebar" | "file";

export type McpAppCatalogRow = {
  readonly key: string;
  readonly server: McpAppDiscoveredServer;
  readonly entry: McpAppDiscoveredEntrypoint;
};

const catalogView = lazyComponent(() =>
  import("./mcp-app-catalog-view").then((module) => module.McpAppCatalogView),
);

/**
 * The apps of a session as buttons that open them. On the surfaces "thread" and "file" it is one
 * button that unfolds, and nothing when there is nothing to offer. An app is opened with the event
 * MCP_APP_OPEN_EVENT, which the chat pane around it takes, or on the page of the apps.
 *
 * Port of ui/src/components/mcp-app-catalog.tsx.
 */
@Component({
  selector: "openclaw-mcp-app-catalog",
  imports: [McpAppLazyPart],
  template: `
    @if (revealed()) {
      <app-mcp-app-lazy-part [source]="view" [inputs]="viewInputs()" />
    }
  `,
  host: { "[attr.surface]": 'surface() === "global" ? null : surface()' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpAppCatalog {
  /** Without them, the session and the agent that the person has selected. */
  readonly sessionKey = input<string>();
  readonly agentId = input<string>();
  readonly surface = input<McpAppCatalogSurface>("global");
  readonly filePath = input<string>();
  /** Another menu uses the catalog, so it is discovered at once also after a reconnect. */
  readonly open = input(false, { transform: flag });
  /** Gets the catalog for as long as this component exists. Returns what ends the use. */
  readonly bindResourceCatalog = input<(catalog: McpAppCatalogStore) => (() => void) | void>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly expanded = signal(false);
  readonly catalog: McpAppCatalogStore;
  protected readonly view = catalogView;

  private readonly rows = computed((): readonly McpAppCatalogRow[] => {
    const seen = new Map<string, number>();
    return this.catalog.servers().flatMap((server) =>
      this.entries(server).map((entry) => {
        // A tool may offer several apps.
        const tool = JSON.stringify([server.serverName, entry.toolName]);
        const occurrence = (seen.get(tool) ?? 0) + 1;
        seen.set(tool, occurrence);
        return { key: `${tool}${occurrence}`, server, entry };
      }),
    );
  });
  /** Servers that have settings but no app here. */
  private readonly settings = computed(() =>
    this.surface() === "file"
      ? []
      : this.catalog.servers().filter((server) => server.settings && !this.entries(server).length),
  );
  private readonly visible = computed(() => {
    const { servers, onboarding } = this.catalog.snapshot();
    const surface = this.surface();
    if (!this.catalog.visible()) {
      return false;
    }
    if (this.rows().length) {
      return true;
    }
    return surface === "thread"
      ? onboarding.length > 0 || servers.some((server) => server.settings)
      : surface !== "file";
  });
  /** Once shown it stays, so that its state survives a reconnect. */
  protected readonly revealed = linkedSignal<boolean, boolean>({
    source: this.visible,
    computation: (visible, previous) => visible || previous?.value === true,
  });
  protected readonly viewInputs = computed(() => ({
    host: this.host,
    catalog: this.catalog,
    surface: this.surface(),
    filePath: this.filePath() ?? "",
    rows: this.rows(),
    settings: this.settings(),
    visible: this.visible(),
    expanded: this.expanded(),
    expandedChange: this.setExpanded,
  }));

  constructor() {
    const context = inject(APPLICATION_CONTEXT);
    this.catalog = createMcpAppCatalog(context, {
      target: () => ({
        sessionKey: this.sessionKey() || context.gateway.snapshot.sessionKey || "",
        agentId: this.agentId() || context.agentSelection.state.selectedId || undefined,
      }),
      prepareSession: () => this.surface() === "global",
      background: () => this.surface() === "thread" && !this.expanded() && !this.open(),
    });
    effect((onCleanup) => {
      const stop = this.bindResourceCatalog()?.(untracked(() => this.catalog));
      onCleanup(() => stop?.());
    });
  }

  private readonly setExpanded = (expanded: boolean) => this.expanded.set(expanded);

  private entries(server: McpAppDiscoveredServer): readonly McpAppDiscoveredEntrypoint[] {
    const surface = this.surface();
    const path = (this.filePath() ?? "").toLowerCase();
    return server.entrypoints.filter(({ entrypoint }) =>
      surface === "file"
        ? entrypoint.type === "file" &&
          entrypoint.extensions.some((extension) => path.endsWith(extension.toLowerCase()))
        : entrypoint.type === (surface === "sidebar" ? "global" : surface),
    );
  }
}
