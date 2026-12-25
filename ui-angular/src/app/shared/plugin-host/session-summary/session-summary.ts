import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  signal,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import type { BoardGetParams } from "@openclaw/gateway-protocol";
import type { AgentsListResult } from "@ui/api/types.ts";
import type { ApplicationGateway } from "@ui/app/gateway.ts";
import { registerPluginManagementEnglish } from "@ui/i18n/locales/en-plugin-management.ts";
import type { AgentIdentityCapability } from "@ui/lib/agents/identity.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { PluginSessionHistory, type SummaryScope } from "./session-history";

registerEnglishCatalog(registerPluginManagementEnglish);

type Connection = Omit<SummaryScope, "session">;

/** `host.components.mountSessionSummary`: what happened in a session, for the view of a plugin. */
@Component({
  selector: "openclaw-plugin-session-summary",
  imports: [PluginSessionHistory, TranslatePipe],
  template: `
    @if (presented()) {
      @for (scope of scopes(); track scope) {
        <app-plugin-session-history
          [scope]="scope"
          [agents]="agents()"
          [agentIdentity]="agentIdentity()"
        />
      } @empty {
        <p role="status">{{ "pluginUi.sessionHistoryUnavailable" | t }}</p>
      }
    }
  `,
  styleUrl: "./session-summary.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginSessionSummary {
  readonly session = input<BoardGetParams | null>(null);
  readonly gateway = input<ApplicationGateway | null>(null);
  readonly presented = input(false);
  readonly agents = input<AgentsListResult["agents"]>([]);
  readonly agentIdentity = input<AgentIdentityCapability | null>(null);

  private readonly connection = signal<Connection | null>(null, { equal: sameConnection });
  private readonly scope = computed<SummaryScope | null>(
    () => {
      const connection = this.connection();
      const session = this.session();
      return this.presented() && session && connection?.gateway === this.gateway()
        ? connection && { ...connection, session: { ...session } }
        : null;
    },
    {
      equal: (previous, next) =>
        sameConnection(previous, next) &&
        previous?.session.sessionKey === next?.session.sessionKey &&
        previous?.session.agentId === next?.session.agentId,
    },
  );
  protected readonly scopes = computed(() => {
    const scope = this.scope();
    return scope ? [scope] : [];
  });

  constructor() {
    effect((onCleanup) => {
      const gateway = this.presented() ? this.gateway() : null;
      if (!gateway) {
        untracked(() => this.connection.set(null));
        return;
      }
      let lifetime = new AbortController();
      const read = () => {
        const { phase, client } = gateway.snapshot;
        if (phase !== "connected" || !client) {
          lifetime.abort();
          this.connection.set(null);
          return;
        }
        if (lifetime.signal.aborted) {
          lifetime = new AbortController();
        }
        const { signal } = lifetime;
        this.connection.set({ gateway, client, revision: gateway.connectionRevision, signal });
      };
      const stop = untracked(() => gateway.subscribe(read));
      untracked(read);
      onCleanup(() => {
        stop();
        lifetime.abort();
      });
    });
  }
}

function sameConnection(previous: Connection | null, next: Connection | null): boolean {
  return (
    previous?.gateway === next?.gateway &&
    previous?.client === next?.client &&
    previous?.revision === next?.revision &&
    previous?.signal === next?.signal
  );
}
