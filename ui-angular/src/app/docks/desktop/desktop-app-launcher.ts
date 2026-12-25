import { DestroyRef, inject, signal } from "@angular/core";
import type { WorkerDesktopAppId } from "@openclaw/gateway-protocol";
import type { DesktopPanelOwner } from "@ui/components/desktop/desktop-panel-owner.ts";
import { createOutcome, type DesktopOutcome } from "./desktop-outcome";

type LaunchTarget = ReturnType<DesktopPanelOwner["launchTarget"]>;

export type DesktopAppLauncher = ReturnType<typeof createDesktopAppLauncher>;

/** Starts a program on the remote desktop. Replaces desktop-app-launcher.ts of ui/src. */
export function createDesktopAppLauncher(target: () => LaunchTarget) {
  const attempt = signal<DesktopOutcome | undefined>(undefined);
  const launching = signal<WorkerDesktopAppId | null>(null);
  let pending: { app: WorkerDesktopAppId; retire: () => void } | undefined;

  const settle = () => {
    pending?.retire();
    pending = undefined;
    launching.set(null);
  };
  const run = async (completion: Promise<unknown>, retired: Promise<void>): Promise<void> => {
    await Promise.race([completion, retired]);
  };
  inject(DestroyRef).onDestroy(settle);

  return {
    launchingApp: launching.asReadonly(),
    outcome: attempt.asReadonly(),
    clear() {
      settle();
      attempt.set(undefined);
    },
    launch(app: WorkerDesktopAppId): void {
      const { client, source, presented, state, apps } = target();
      if (
        !client ||
        !presented ||
        source?.kind !== "environment" ||
        (state !== "connecting" && state !== "connected") ||
        !apps.includes(app) ||
        pending?.app === app
      ) {
        return;
      }
      const retirement = Promise.withResolvers<void>();
      const request = { app, retire: () => retirement.resolve() };
      pending?.retire();
      pending = request;
      launching.set(app);
      const result = run(client.request("desktop.launch", { source, app }), retirement.promise);
      attempt.set(createOutcome(result));
      void result
        .catch(() => {})
        .finally(() => {
          if (pending === request) {
            settle();
          }
        });
    },
  };
}
