import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { SessionParticipantIdentity } from "@openclaw/gateway-protocol/schema/session-participant";
import { presenceViewerLabel, type PresenceViewer } from "@ui/lib/presence-users.ts";
import { i18nRevision } from "@ui/lib/reactive/i18n.ts";
import { avatarPicture, identityAvatarView } from "./avatar-picture";

/** A viewer of a session or another person; also an agent that takes part in one. */
export type FacepileUser = Omit<PresenceViewer, "identity"> & {
  readonly identity?: SessionParticipantIdentity;
};

export type ViewerAvatarVariant = "session" | "footer" | "profile";

export function viewerLabel(user: Pick<PresenceViewer, "id" | "name" | "email">): string {
  i18nRevision();
  return presenceViewerLabel(user);
}

/**
 * A person: the profile picture, else initials on a colour made from the id.
 *
 *     <openclaw-viewer-avatar [user]="person" variant="footer" decorative />
 *
 * Use `decorative` where the name is next to it. `ring` draws a line in the person's colour
 * around it, which marks the people who are in a session right now.
 */
@Component({
  selector: "openclaw-viewer-avatar",
  template: `
    @if (picture.shown()) {
      <img
        alt=""
        decoding="async"
        referrerpolicy="no-referrer"
        [attr.src]="picture.src()"
        (load)="picture.loaded()"
        (error)="picture.failed()"
      />
    }
    <span [class.viewer-avatar__fallback]="picture.shown()" [style.background]="color()">
      <span class="viewer-avatar__initials">{{ view().fallback.initials }}</span>
    </span>
  `,
  styleUrl: "./styles/viewer-avatar.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "viewer-avatar",
    "[class]": '"viewer-avatar--" + variant()',
    "[class.viewer-avatar--ring]": "ring()",
    "[class.is-pending]": 'picture.state() === "pending"',
    "[class.is-fallback]": 'picture.state() === "none" || picture.state() === "failed"',
    "[style.--viewer-avatar-color]": "color()",
    "[attr.data-avatar-state]": "picture.state()",
    "[attr.data-viewer-id]": "markAsViewer() ? user().id : null",
    "[attr.role]": 'decorative() ? null : "img"',
    "[attr.aria-label]": "decorative() ? null : label()",
    "[attr.aria-hidden]": 'decorative() ? "true" : null',
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ViewerAvatar {
  readonly user = input.required<FacepileUser>();
  readonly variant = input<ViewerAvatarVariant>("session");
  /** Who the picture belongs to, when it is not `user.identity`. */
  readonly identity = input<SessionParticipantIdentity>();
  /** Adds `data-viewer-id`, by which code finds the viewers of a session. */
  readonly markAsViewer = input(false, { transform: booleanAttribute });
  readonly ring = input(false, { transform: booleanAttribute });
  readonly decorative = input(false, { transform: booleanAttribute });

  protected readonly view = identityAvatarView(() => {
    const user = this.user();
    return {
      identity: this.identity() ?? user.identity,
      id: user.id,
      name: user.name,
      username: user.email,
      profileAvatarUrl: user.avatarUrl,
    };
  });
  protected readonly picture = avatarPicture(this.view);
  protected readonly color = computed(() => `hsl(${this.view().fallback.colorSeed % 360} 48% 42%)`);
  protected readonly label = computed(() => {
    const user = this.user();
    return this.variant() === "profile" ? (user.name ?? user.email ?? user.id) : viewerLabel(user);
  });
}
