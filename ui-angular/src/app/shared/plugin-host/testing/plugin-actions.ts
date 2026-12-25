import type { ControlUiAction } from "@openclaw-src/plugin-sdk/control-ui.ts";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import type { GatewaySessionRow } from "@ui/api/types.ts";
import { createAgentSelectionCapability } from "@ui/app/agent-selection.ts";
import type { ApplicationContext } from "@ui/app/context.ts";
import { createAgentCapability } from "@ui/lib/agents/index.ts";
import { createSessionCapability } from "@ui/lib/sessions/index.ts";
import { createGatewayHarness } from "@ui/lib/sessions/session-capability.test-support.ts";
import { createControlUiPluginHost } from "@ui/plugins/control-ui-host.ts";
import type {
  ControlUiPluginOwner,
  ControlUiPluginRuntime,
} from "@ui/plugins/control-ui-runtime.ts";
import { onTestFinished, vi } from "vitest";
import { mountView } from "../../../chat/tools/rich-cards/testing/mount-view";
import { PluginContributions } from "../contributions/plugin-contributions";
import { provideContext } from "./plugin-host";

export const sessionKey = "agent:main:main";

type ActionOptions = {
  readonly placement?: "header" | "composer" | "message";
  readonly second?: boolean;
  readonly session?: GatewaySessionRow;
  readonly agentId?: string;
  readonly icon?: string;
  readonly inputs?: Record<string, unknown>;
};

/** Actions of a plugin on the real host, with real sessions behind a gateway that answers calls. */
export function mountActions(options: ActionOptions = {}) {
  const request = vi.fn().mockResolvedValue({ ok: true });
  const client = { request } as unknown as GatewayBrowserClient;
  const setSessionKey = vi.fn();
  const gateway = Object.assign(createGatewayHarness(client).gateway, { setSessionKey });
  const navigate = vi.fn();
  const agents = createAgentCapability(gateway);
  const agentSelection = createAgentSelectionCapability(
    { ...gateway, connection: { gatewayUrl: "ws://fixture.invalid" } } as never,
    agents,
  );
  const sessions = createSessionCapability(gateway, agentSelection);
  const session: GatewaySessionRow = options.session ?? {
    key: sessionKey,
    kind: "direct",
    updatedAt: 1,
    label: "Ready",
  };
  sessions.reconcile(session, undefined, { resultAgentId: session.agentId });
  const abort = new AbortController();
  const actionAbort = new AbortController();
  const actionSignal = AbortSignal.any([abort.signal, actionAbort.signal]);
  const listeners = new Set<() => void>();
  let registered = true;
  let second = options.second === true;
  const run = vi.fn<ControlUiAction["run"]>();
  const save = vi.fn<ControlUiAction["run"]>();
  const resolve = vi.fn<NonNullable<ControlUiAction["resolve"]>>(({ session: current }) => ({
    label: `Review ${current?.label ?? "unavailable"}`,
    hidden: current?.archived === true,
    disabled: current?.hasActiveRun === true,
  }));
  const action: ControlUiAction = {
    id: "review",
    label: "Review session",
    placement: options.placement ?? "header",
    ...(options.icon ? { icon: options.icon } : {}),
    resolve,
    run,
  };
  const plugins = {
    registrations: (kind: string) =>
      registered && kind === "actions"
        ? [
            {
              key: "fixture/review",
              pluginId: "fixture",
              value: action,
              host,
              signal: actionSignal,
            },
            ...(second
              ? [
                  {
                    key: "bookmarks/review",
                    pluginId: "bookmarks",
                    value: { ...action, run: save, label: "Bookmark", resolve: undefined },
                    host,
                    signal: abort.signal,
                  },
                ]
              : []),
          ]
        : [],
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    reportError: vi.fn(),
    isCurrent: () => !abort.signal.aborted,
  } as unknown as ControlUiPluginRuntime;
  // Only what actions and their host read.
  const context = {
    basePath: "",
    gateway,
    agents,
    agentSelection,
    sessions,
    plugins,
    navigate,
  } as unknown as ApplicationContext;
  const owner = {
    abort,
    client,
    descriptor: { pluginId: "fixture" },
    disposers: new Set(),
  } as Omit<ControlUiPluginOwner, "host">;
  const host = createControlUiPluginHost(() => context, plugins, owner);
  provideContext(context);
  const mounted = mountView(PluginContributions, {
    kind: options.placement ?? "header",
    sessionKey: session.key,
    agentId: options.agentId,
    messageId: undefined,
    presented: true,
    composer: undefined,
    composerToolbar: true,
    bindActionMenu: undefined,
    ...options.inputs,
  });
  onTestFinished(() => {
    abort.abort();
    agents.dispose();
    sessions.dispose();
  });
  const publish = () => listeners.forEach((listener) => listener());
  return {
    ...mounted,
    element: mounted.host.querySelector<HTMLElement>("openclaw-plugin-contributions")!,
    button: () => mounted.host.querySelector<HTMLButtonElement>("button"),
    sessions,
    plugins,
    save,
    run,
    resolve,
    request,
    navigate,
    setSessionKey,
    listeners,
    removeSecond: () => {
      second = false;
      publish();
    },
    unregister: () => {
      registered = false;
      actionAbort.abort();
      publish();
    },
  };
}
