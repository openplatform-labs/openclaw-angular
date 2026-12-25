import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from "@angular/core";
import type { SessionParticipantIdentity } from "@openclaw/gateway-protocol/schema/session-participant";
import { resolveAgentTextAvatar } from "@ui/lib/agents/display.ts";
import { resolveAgentAvatarUrl } from "@ui/lib/avatar.ts";
import { resolveAvatar } from "@ui/lib/identity-avatar.ts";
import {
  sharedAgentIdentityProjection,
  sharedAgentsProjection,
} from "@ui/lib/reactive/shared-application-projections.ts";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { AgentIdentityAvatar } from "./agent-identity-avatar";
import { avatarGateway } from "./avatar-picture";
import { ViewerAvatar, viewerLabel, type FacepileUser } from "./viewer-avatar";

type AgentParticipant = Extract<SessionParticipantIdentity, { type: "agent" }>;

/** Someone who takes part in a session: a person, or an agent with its own face. */
@Component({
  selector: "openclaw-participant-avatar",
  imports: [AgentIdentityAvatar, ViewerAvatar],
  template: `
    @if (agent(); as agent) {
      <span
        class="viewer-avatar viewer-avatar--session"
        [class.viewer-avatar--ring]="ring()"
        [attr.role]="decorative() ? null : 'img'"
        [attr.aria-label]="decorative() ? null : (label() ?? agentLabel())"
        [attr.aria-hidden]="decorative() ? 'true' : null"
        [attr.data-viewer-id]="markAsViewer() ? user().id : null"
      >
        <openclaw-agent-identity-avatar [agent]="agent" />
      </span>
    } @else {
      <openclaw-viewer-avatar
        [user]="user()"
        [ring]="ring()"
        [markAsViewer]="markAsViewer()"
        [decorative]="decorative()"
      />
    }
  `,
  styles: `
    :host {
      display: contents;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ParticipantAvatar {
  readonly user = input.required<FacepileUser>();
  /** A name for an agent other than the one of `user`. */
  readonly label = input<string>();
  readonly markAsViewer = input(false, { transform: booleanAttribute });
  readonly ring = input(false, { transform: booleanAttribute });
  readonly decorative = input(false, { transform: booleanAttribute });

  private readonly context = inject(APPLICATION_CONTEXT, { optional: true });
  private readonly agentId = computed(() => {
    const identity = this.user().identity;
    return identity?.type === "agent" ? (identity satisfies AgentParticipant).id : undefined;
  });
  protected readonly agentLabel = computed(() => viewerLabel(this.user()));
  protected readonly agent = computed(() => {
    const id = this.agentId();
    if (id === undefined) {
      return undefined;
    }
    avatarGateway.read();
    const { agents, agentIdentity } = this.context ?? {};
    const user = this.user();
    const entry =
      (agents && sharedAgentsProjection(agents).read().agentsList)?.agents.find(
        (candidate) => candidate.id === id,
      ) ?? {};
    const hydrated = agentIdentity && sharedAgentIdentityProjection(agentIdentity).read().get(id);
    const own = resolveAvatar({
      identity: user.identity,
      id: user.id,
      name: user.name,
      profileAvatarUrl: user.avatarUrl,
    });
    return {
      id,
      avatar: hydrated
        ? resolveAgentAvatarUrl(entry, hydrated)
        : (resolveAgentAvatarUrl(entry) ?? (own.kind === "profile" ? own.url : null)),
      textAvatar: resolveAgentTextAvatar(entry, hydrated),
    };
  });
}
