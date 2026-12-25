import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
} from "@angular/core";
import type {
  McpAppDiscoveredEntrypoint,
  McpAppDiscoveredServer,
} from "@openclaw-src/shared/mcp-app-extensions.js";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import { requestMcpAppOpen } from "@ui/components/mcp-app-launch.ts";
import { registerMcpAppEnglish } from "@ui/i18n/locales/en-mcp-app.ts";
import { UserFacingError } from "@ui/lib/format-error.ts";
import { mcpAppRouteSearch } from "@ui/lib/mcp-app-route.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { sessionNavigationTarget } from "@ui/lib/sessions/route-navigation.ts";
import { generateUUID } from "@ui/lib/uuid.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { Button } from "../../ui/button";
import { iconFor } from "../../ui/icons";
import { McpAppOperationError } from "../operation-error";
import type { McpAppCatalogStore } from "./create-mcp-app-catalog";
import type { McpAppCatalogRow, McpAppCatalogSurface } from "./mcp-app-catalog";
import { McpAppDiscoveryStatus } from "./mcp-app-discovery-status";
import { McpAppIcon } from "./mcp-app-icon";

registerEnglishCatalog(registerMcpAppEnglish);

type OpenOptions = { readonly settings?: boolean; readonly quickAction?: boolean };

/** The buttons of McpAppCatalog. Port of ui/src/components/mcp-app-catalog-view.tsx. */
@Component({
  selector: "app-mcp-app-catalog-view",
  imports: [
    Button,
    McpAppDiscoveryStatus,
    McpAppIcon,
    McpAppOperationError,
    NgTemplateOutlet,
    TranslatePipe,
  ],
  templateUrl: "./mcp-app-catalog-view.html",
  styleUrl: "./mcp-app-catalog-view.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpAppCatalogView {
  /** The element that asks the chat pane around it to open an app. */
  readonly host = input.required<HTMLElement>();
  readonly catalog = input.required<McpAppCatalogStore>();
  readonly surface = input.required<McpAppCatalogSurface>();
  readonly filePath = input.required<string>();
  readonly rows = input.required<readonly McpAppCatalogRow[]>();
  readonly settings = input.required<readonly McpAppDiscoveredServer[]>();
  readonly visible = input.required<boolean>();
  readonly expanded = input.required<boolean>();
  readonly expandedChange = input.required<(expanded: boolean) => void>();

  private readonly context = inject(APPLICATION_CONTEXT);
  private readonly gateway = storeSignal(this.context.gateway, () => this.context.gateway.snapshot);
  private active = true;
  private readonly operation = signal<
    { current: () => boolean; result: Promise<unknown> } | undefined
  >(undefined);
  /** What was started for another session or connection is not reported any more. */
  protected readonly currentOperation = computed(() => {
    this.gateway();
    this.catalog().snapshot();
    const operation = this.operation();
    return operation?.current() ? operation : undefined;
  });
  protected readonly onboarding = signal(false);
  protected readonly compact = computed(() => ["thread", "file"].includes(this.surface()));
  protected readonly puzzle = iconFor("puzzle");

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.active = false));
  }

  protected icons({ server, entry }: McpAppCatalogRow) {
    return [...(entry.icons ?? []), ...(server.icons ?? [])];
  }

  protected quickAction({ entry: { entrypoint } }: McpAppCatalogRow): string | undefined {
    return entrypoint.type === "global" ? entrypoint.quickAction?.title : undefined;
  }

  protected toggle(): void {
    if (!this.expanded()) {
      this.catalog().refreshDeferred();
    }
    this.expandedChange()(!this.expanded());
  }

  protected refresh(): void {
    void this.catalog().refresh();
  }

  protected configure(): void {
    this.context.navigate("mcp");
  }

  protected openSettings(server: McpAppDiscoveredServer): void {
    if (server.settings) {
      const entry: McpAppDiscoveredEntrypoint = {
        toolName: server.settings.readTool,
        title: server.label,
        resourceUri: "",
        entrypoint: { type: "settings" },
      };
      this.open(server, entry, { settings: true });
    }
  }

  protected open(
    server: McpAppDiscoveredServer,
    entry: McpAppDiscoveredEntrypoint,
    { settings = false, quickAction = false }: OpenOptions = {},
  ): void {
    if (!this.catalog().available()) {
      return;
    }
    this.operation.set(undefined);
    if (!this.compact()) {
      const search = mcpAppRouteSearch({
        kind: "server",
        serverName: server.serverName,
        toolName: entry.toolName,
        deepLink: "/",
      });
      this.context.navigate("apps", {
        search: `${search}${settings ? "&settings=1" : ""}${quickAction ? "&quickAction=1" : ""}`,
      });
      return;
    }
    const opened = requestMcpAppOpen(this.host(), {
      ...this.catalog().target(),
      owner: this.context.gateway.snapshot.client,
      serverName: server.serverName,
      entrypoint: entry,
      settings,
      quickAction,
      ...(this.surface() === "file" ? { filePath: this.filePath() } : {}),
    });
    if (opened) {
      this.expandedChange()(false);
    } else {
      this.record(
        this.captureTarget().current,
        Promise.reject(new UserFacingError(t("mcpApp.errors.mountUnavailable"))),
      );
    }
  }

  protected async onboard(pluginId: string): Promise<void> {
    const { client, target, current } = this.captureTarget();
    if (!client || !this.catalog().available() || this.onboarding()) {
      return;
    }
    this.onboarding.set(true);
    const pending = (async () => {
      await client.request("mcp.app.onboard", {
        ...target,
        pluginId,
        idempotencyKey: generateUUID(),
      });
    })();
    this.record(current, pending);
    try {
      await pending;
    } catch {
      return; // `operation` shows it.
    } finally {
      this.onboarding.set(false);
    }
    if (current()) {
      const route = sessionNavigationTarget({
        context: this.context,
        sessionKey: target.sessionKey,
        agentId: target.agentId,
        face: "chat",
      });
      this.context.navigate("chat", route.options);
    }
  }

  private record(current: () => boolean, result: Promise<unknown>): void {
    void result.catch(() => undefined);
    this.operation.set({ current, result });
  }

  private captureTarget() {
    const { gateway } = this.context;
    const { client } = gateway.snapshot;
    const scope = gatewayPresentationScope(gateway).key;
    const target = this.catalog().target();
    return {
      client,
      target,
      current: () => {
        const { sessionKey, agentId } = this.catalog().target();
        return (
          this.active &&
          gateway.snapshot.client === client &&
          gatewayPresentationScope(gateway).key === scope &&
          sessionKey === target.sessionKey &&
          agentId === target.agentId
        );
      },
    };
  }
}
