import { effect, signal, untracked, type Signal } from "@angular/core";
import { createSessionWorkspaceProps } from "@ui/pages/chat/components/chat-session-workspace-panel.ts";
import { sessionWorkspaceForHost } from "@ui/pages/chat/components/chat-session-workspace-state.ts";
import type { SessionWorkspaceHost } from "@ui/pages/chat/components/chat-session-workspace-types.ts";
import type { SessionWorkspaceProps } from "@ui/pages/chat/components/chat-sidebar-view-types.ts";
import { adapterInjector, type AdapterOptions } from "../../../core/adapters/owner-context";

export type SessionWorkspaceSource = {
  readonly host: SessionWorkspaceHost;
  /** Options, or the result of `prepareSessionWorkspace` when the page already called it. */
  readonly workspace?: Parameters<typeof createSessionWorkspaceProps>[1];
};

/**
 * The files of one session, with every command of the catalog. Read again after each publication of
 * the workspace store. Preparing the files may start a request, so it runs in an effect and the
 * value is null until the first one.
 */
export function createSessionWorkspaceView(
  source: () => SessionWorkspaceSource | null,
  options?: AdapterOptions,
): Signal<SessionWorkspaceProps | null> {
  const injector = adapterInjector(createSessionWorkspaceView, options);
  const revision = signal(0);
  const view = signal<SessionWorkspaceProps | null>(null);
  effect(
    (onCleanup) => {
      const host = source()?.host;
      if (host) {
        const stop = sessionWorkspaceForHost(host).subscribe(() =>
          revision.update((value) => value + 1),
        );
        onCleanup(() => stop());
      }
    },
    { injector },
  );
  effect(
    () => {
      revision();
      const current = source();
      view.set(
        untracked(() =>
          current ? createSessionWorkspaceProps(current.host, current.workspace) : null,
        ),
      );
    },
    { injector },
  );
  return view.asReadonly();
}
