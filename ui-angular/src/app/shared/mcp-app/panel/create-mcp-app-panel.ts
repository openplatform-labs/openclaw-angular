import {
  computed,
  DestroyRef,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
} from "@angular/core";
import type {
  McpAppSettings,
  McpAppSettingsParams,
} from "@openclaw-src/shared/mcp-app-extensions.js";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { gatewayPresentationScope } from "@ui/app/gateway-presentation-scope.ts";
import type { McpAppOpenDetail, McpAppPanelRetirement } from "@ui/components/mcp-app-launch.ts";
import { UserFacingError } from "@ui/lib/format-error.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import { storeSignal } from "../../../core/state/store-signal";
import { promiseState } from "../promise-state";

type ToolResult = { viewId?: string; toolResult?: { isError?: boolean } };
type SettingsRead = { readonly identity: string; readonly result: Promise<McpAppSettings | null> };

type Admission = {
  readonly client: GatewayBrowserClient;
  readonly launch: McpAppOpenDetail;
  /** What the outcome belongs to. */
  readonly identity: string;
  /** False when the outcome has no place any more. */
  readonly current: () => boolean;
};

export type McpAppPanelOptions = {
  readonly host: HTMLElement;
  readonly launch: () => McpAppOpenDetail | undefined;
  readonly observeRetirement: () => McpAppPanelRetirement;
  /** Loads the code that shows an app. Without it no app is started. */
  readonly preloadView: () => Promise<void>;
};

/**
 * Starts the app of a launch, or reads and saves its settings. Port of the logic of
 * ui/src/components/solid/mcp-app-panel.tsx. Call it in an injection context.
 */
export function createMcpAppPanel(context: ApplicationContext, options: McpAppPanelOptions) {
  const { gateway } = context;
  const snapshot = storeSignal(gateway, () => gateway.snapshot);
  const viewId = signal("");
  const notice = signal("");
  const operation = signal<{ identity: string; result: Promise<unknown> } | undefined>(undefined);
  const settingsRead = signal<SettingsRead | undefined>(undefined);
  /** The operation that is running now. */
  const running = signal<object | undefined>(undefined);
  let generation = 0;
  let mounted = true;

  const launchIdentity = computed(() => {
    const launch = options.launch();
    return JSON.stringify([
      launch?.sessionKey,
      launch?.agentId,
      launch?.serverName,
      launch?.entrypoint.toolName,
      launch?.filePath,
      launch?.settings,
      launch?.quickAction,
    ]);
  });
  const scopeKey = () => gatewayPresentationScope(gateway).key;
  const openIdentity = computed(() => {
    snapshot();
    return JSON.stringify([launchIdentity(), scopeKey()]);
  });

  function report(identity: string, result: Promise<unknown>): void {
    void result.catch(() => undefined);
    operation.set({ identity, result });
  }

  function admit(): Admission | undefined {
    const launch = options.launch();
    const { client, phase } = gateway.snapshot;
    if (!launch || !client || client !== launch.owner || phase !== "connected") {
      report(openIdentity(), Promise.reject(new UserFacingError(t("mcpApp.disconnected"))));
      return undefined;
    }
    const own = ++generation;
    const identity = launchIdentity();
    const scope = scopeKey();
    operation.set(undefined);
    notice.set("");
    return {
      client,
      launch,
      identity: JSON.stringify([identity, scope]),
      current: () =>
        mounted &&
        options.host.isConnected &&
        generation === own &&
        launchIdentity() === identity &&
        options.launch()?.owner === client &&
        gateway.snapshot.client === client &&
        scopeKey() === scope,
    };
  }

  async function operate<T>(
    run: (admission: Admission) => Promise<T>,
    commit: (result: T, identity: string) => void,
  ): Promise<void> {
    const admission = admit();
    if (!admission) {
      return;
    }
    const token = {};
    let retired = false;
    const finish = () => {
      if (running() === token) {
        running.set(undefined);
      }
    };
    const stopRetirement = options.observeRetirement()(() => {
      retired = true;
      finish();
    });
    const current = () => !retired && admission.current();
    const complete = (async () => {
      try {
        const result = await run({ ...admission, current });
        if (current()) {
          commit(result, admission.identity);
        }
      } catch (error) {
        if (current()) {
          throw error;
        }
      }
    })();
    report(admission.identity, complete);
    if (current()) {
      running.set(token);
    }
    await complete.catch(() => undefined);
    finish();
    stopRetirement();
  }

  const settingsParams = (
    { sessionKey, agentId, serverName }: McpAppOpenDetail,
    action: McpAppSettingsParams["action"],
  ): McpAppSettingsParams => ({ sessionKey, agentId, serverName, action });

  function readSettings(): void {
    const admission = admit();
    if (!admission) {
      return;
    }
    const { client, launch, current, identity } = admission;
    const result = (async () => {
      try {
        const value = await client.request<McpAppSettings>(
          "mcp.app.settings",
          settingsParams(launch, "read"),
        );
        return current() ? value : null;
      } catch (error) {
        if (current()) {
          throw error;
        }
        return null;
      }
    })();
    void result.catch(() => undefined);
    settingsRead.set({ identity, result });
  }

  /** Starts something that may open a view. The code of the view is loaded first. */
  function start(
    request: (admission: Admission) => Promise<ToolResult>,
    commit: (result: ToolResult) => void,
  ): Promise<void> {
    return operate(async (admission) => {
      await options.preloadView();
      return admission.current() ? request(admission) : {};
    }, commit);
  }

  async function open(): Promise<void> {
    if (options.launch()?.settings) {
      readSettings();
      return;
    }
    await start(
      ({ client, launch }) =>
        client.request<ToolResult>("mcp.app.launch", {
          sessionKey: launch.sessionKey,
          agentId: launch.agentId,
          serverName: launch.serverName,
          toolName: launch.entrypoint.toolName,
          entrypointType: launch.entrypoint.entrypoint.type,
          ...(launch.quickAction ? { quickAction: true } : {}),
          ...(launch.filePath ? { filePath: launch.filePath } : {}),
          ...(launch.deepLink ? { deepLink: launch.deepLink } : {}),
        }),
      (result) => {
        if (result.toolResult?.isError || (!result.viewId && !result.toolResult)) {
          throw new UserFacingError(t("mcpApp.errors.requestFailed"));
        }
        if (result.viewId) {
          viewId.set(result.viewId);
        } else {
          notice.set(t("mcpApp.actionComplete"));
        }
      },
    );
  }

  function saveSettings(set: McpAppSettings["values"]): Promise<void> {
    return operate(
      async ({ client, launch }) => {
        const { toolResult } = await client.request<ToolResult>("mcp.app.settings", {
          ...settingsParams(launch, "update"),
          arguments: { set },
        });
        if (toolResult?.isError) {
          throw new UserFacingError(t("mcpApp.errors.requestFailed"));
        }
        return client.request<McpAppSettings>("mcp.app.settings", settingsParams(launch, "read"));
      },
      (result, identity) => {
        settingsRead.set({ identity, result: Promise.resolve(result) });
        notice.set(t("mcpApp.settingsSaved"));
      },
    );
  }

  function runTool(toolName: string): Promise<void> {
    return start(
      ({ client, launch }) =>
        client.request<ToolResult>("mcp.app.settings", {
          ...settingsParams(launch, "tool"),
          toolName,
        }),
      (result) => {
        if (result.toolResult?.isError) {
          throw new UserFacingError(t("mcpApp.errors.requestFailed"));
        }
        if (result.viewId) {
          settingsRead.set(undefined);
          viewId.set(result.viewId);
        } else {
          notice.set(t("mcpApp.actionComplete"));
        }
      },
    );
  }

  effect(() => {
    openIdentity();
    untracked(() => {
      generation++;
      viewId.set("");
      settingsRead.set(undefined);
      operation.set(undefined);
      running.set(undefined);
      const launch = options.launch();
      if (launch && launch.owner === gateway.snapshot.client) {
        void open();
      }
    });
  });
  inject(DestroyRef).onDestroy(() => {
    mounted = false;
    generation++;
  });

  const currentRead = computed(() => {
    const read = settingsRead();
    return read?.identity === openIdentity() ? read : undefined;
  });
  const readState = promiseState(() => currentRead()?.result);
  /** The last settings stay until others have arrived, so the form does not vanish meanwhile. */
  const settings = linkedSignal<
    { identity: string; state: ReturnType<typeof readState> },
    { identity: string; value: McpAppSettings | null }
  >({
    source: () => ({ identity: openIdentity(), state: readState() }),
    computation: ({ identity, state }, previous) => {
      if (state?.status === "ready") {
        return { identity, value: state.value };
      }
      const kept = state?.status === "pending" && previous?.value.identity === identity;
      return { identity, value: kept ? previous.value.value : null };
    },
  });
  return {
    viewId: viewId.asReadonly(),
    notice: notice.asReadonly(),
    launchIdentity,
    settings: computed(() => settings().value),
    settingsError: computed(() => {
      const state = readState();
      return state?.status === "error" ? { error: state.error } : undefined;
    }),
    /** An operation runs, and what the person could change is off. */
    busy: computed(() => running() !== undefined),
    /** Something loads that is not on the page yet. */
    loading: computed(
      () => running() !== undefined || (readState()?.status === "pending" && !settings().value),
    ),
    operation: computed(() => {
      const last = operation();
      return last?.identity === openIdentity() ? last : undefined;
    }),
    open,
    readSettings,
    showSettings(): void {
      viewId.set("");
      readSettings();
    },
    saveSettings,
    runTool,
  };
}

export type McpAppPanelStore = ReturnType<typeof createMcpAppPanel>;
