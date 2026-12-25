import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { isReservedSystemAgentId } from "@openclaw-src/system-agent/agent-id.ts";
import { inferControlUiPublicAssetPath } from "@ui/app/public-assets.ts";
import { resolveAvatarHat } from "@ui/components/agent-avatar-hat.ts";
import {
  resolveAgentIdentityAvatarView,
  type AgentIdentity,
} from "@ui/lib/identity-avatar-view.ts";
import { ThemeBrandIcon } from "../brand/theme-brand-icon";
import { themeBranding } from "../brand/theme-branding";
import { AgentAvatarFace } from "./agent-avatar-face";
import { AgentAvatarHat } from "./agent-avatar-hat";
import { avatarGateway, avatarPicture } from "./avatar-picture";

export type { AgentIdentity };

/**
 * An agent: its picture, else its emoji or letters, else a face made from its id. OpenClaw's own
 * system agent shows the icon of the theme. The class or parent gives the size:
 *
 *     <openclaw-agent-identity-avatar class="row__avatar" [agent]="{ id, name, avatar, textAvatar }" />
 *
 * With a `name` it is an image with that name, without one it is decoration. `pending` keeps the
 * place empty while the caller still looks the agent up.
 */
@Component({
  selector: "openclaw-agent-identity-avatar",
  imports: [AgentAvatarFace, AgentAvatarHat, ThemeBrandIcon],
  template: `
    @if (isSystem()) {
      @if (branding().brandIcon === "claw") {
        <img class="identity-avatar__image" alt="" decoding="async" [src]="logo" />
      } @else {
        <openclaw-theme-brand-icon [branding]="branding()" />
      }
    } @else {
      @if (picture.shown()) {
        <img
          class="identity-avatar__image"
          alt=""
          decoding="async"
          referrerpolicy="no-referrer"
          [attr.src]="picture.src()"
          (load)="picture.loaded()"
          (error)="failed()"
        />
      }
      <span class="identity-avatar__fallback">
        @if (agent().textAvatar; as text) {
          <span class="identity-avatar__text" [attr.data-avatar]="text"></span>
        } @else {
          <svg [appAgentAvatarFace]="agent().id"></svg>
        }
      </span>
      @if (hat(); as hat) {
        <app-agent-avatar-hat [hat]="hat" [branding]="branding()" />
      }
    }
  `,
  styleUrl: "./styles/identity-avatar.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "identity-avatar--agent",
    "[class.identity-avatar--neutral]": 'isSystem() && branding().brandIcon !== "claw"',
    "[class.is-pending]": 'state() === "pending"',
    "[class.is-fallback]": 'state() === "none" || state() === "failed"',
    "[attr.data-avatar-state]": "state()",
    "[attr.role]": 'agent().name ? "img" : null',
    "[attr.aria-label]": "agent().name || null",
    "[attr.aria-hidden]": 'agent().name ? null : "true"',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentIdentityAvatar {
  readonly agent = input.required<AgentIdentity>();
  /** Uses only pictures that are here already, for places that may not read media. */
  readonly cachedOnly = input(false, { transform: booleanAttribute });
  readonly imageError = output();

  protected readonly logo = inferControlUiPublicAssetPath("favicon.svg");
  protected readonly branding = themeBranding();
  protected readonly isSystem = computed(() => isReservedSystemAgentId(this.agent().id));
  protected readonly hat = computed(() => {
    const { id, pending } = this.agent();
    return pending ? null : resolveAvatarHat(id, this.branding());
  });
  protected readonly picture = avatarPicture(
    computed(() => {
      avatarGateway.read();
      return resolveAgentIdentityAvatarView(this.agent(), this.cachedOnly());
    }),
  );
  /** Null for the system agent, whose icon needs no fallback. */
  protected readonly state = computed(() => (this.isSystem() ? null : this.picture.state()));

  protected failed(): void {
    this.picture.failed();
    this.imageError.emit();
  }
}
