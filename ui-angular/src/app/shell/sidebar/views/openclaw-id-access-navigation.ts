import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  signal,
  untracked,
} from "@angular/core";
import type { OpenClawIdStatusResult } from "@ui/lib/openclaw-id/types.ts";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { storeSignal } from "../../../core/state/store-signal";
import { SidebarRouteEntry } from "../frame/sidebar-route-entry";

/** The link to who may use this OpenClaw, for its owner and for the members of a connected one. */
@Component({
  selector: "app-openclaw-id-access-navigation",
  imports: [SidebarRouteEntry],
  template: `
    @if (visible()) {
      <app-sidebar-route-entry route="access" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenClawIdAccessNavigation {
  protected readonly visible = signal(false);

  private readonly gateway = inject(APPLICATION_CONTEXT).gateway;
  private readonly connection = storeSignal(
    this.gateway,
    () => {
      const { snapshot, connectionRevision } = this.gateway;
      return {
        client: snapshot.phase === "connected" ? snapshot.client : null,
        revision: connectionRevision,
      };
    },
    {
      equal: (a, b) => a.client === b.client && (a.client === null || a.revision === b.revision),
    },
  );

  constructor() {
    effect((onCleanup) => {
      const { client } = this.connection();
      if (!client) {
        this.visible.set(false);
        return;
      }
      let current = true;
      onCleanup(() => (current = false));
      untracked(() => client.request<OpenClawIdStatusResult>("openclawId.status", {})).then(
        (status) => current && this.visible.set(mayManageAccess(status)),
        () => current && this.visible.set(false),
      );
    });
  }
}

function mayManageAccess({ status, owner, connection }: OpenClawIdStatusResult): boolean {
  return status.state !== "off" && (owner === true || connection?.kind === "member");
}
