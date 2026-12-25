import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { SessionParticipant } from "@openclaw/gateway-protocol/schema/session-participant";
import { resolveAvatar } from "@ui/lib/identity-avatar.ts";
import { t } from "@ui/lib/reactive/i18n.ts";
import {
  sessionOwnerInitials,
  type SessionCreatedActor,
  type SessionOwnerOption,
} from "@ui/lib/session-owner.ts";
import { avatarGateway } from "./avatar-picture";
import { ParticipantAvatar } from "./participant-avatar";

export type SessionOwner = Pick<SessionOwnerOption, "id" | "label" | "avatarUrl" | "identity">;

/** The owner of a session in a list or menu that says the name next to it. */
@Component({
  selector: "openclaw-session-owner-avatar",
  imports: [ParticipantAvatar],
  template: `<openclaw-participant-avatar [user]="user()" decorative />`,
  styles: `
    :host {
      display: contents;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionOwnerAvatar {
  readonly owner = input.required<SessionOwner>();
  protected readonly user = computed(() => {
    const { id, label, avatarUrl, identity } = this.owner();
    return { id, name: label, avatarUrl, identity, watchedSessions: [] };
  });
}

function ownerHue(id: string): number {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) | 0;
  }
  return Math.abs(hash) % 360;
}

/**
 * Who created, owns or archived a session: a picture or initials, dimmed while the person is away.
 * In a row with `participantCount` a second disc behind it stands for those who take part.
 */
@Component({
  selector: "openclaw-session-owner-chip",
  imports: [NgTemplateOutlet, SessionOwnerAvatar],
  template: `
    @if (chip(); as chip) {
      @if (stacked()) {
        <span
          class="session-owner-stack"
          role="group"
          [class.session-owner-stack--overflow]="participantCount() > 1"
          [attr.aria-label]="stackLabel()"
        >
          <span class="session-owner-stack__back" aria-hidden="true">
            @if (partner(); as partner) {
              <openclaw-session-owner-avatar [owner]="partner" />
            } @else {
              <span class="session-owner-stack__overflow">
                <span class="session-owner-stack__count">+{{ participantCount() }}</span>
              </span>
            }
          </span>
          <ng-container [ngTemplateOutlet]="disc" />
        </span>
      } @else {
        <ng-container [ngTemplateOutlet]="disc" />
      }
      <ng-template #disc>
        <span
          class="session-owner-chip"
          role="img"
          [class]="'session-owner-chip--' + size()"
          [class.session-owner-chip--away]="viewingNow() === false"
          [class.session-owner-stack__front]="stacked()"
          [style.--owner-hue]="chip.hue"
          [attr.aria-label]="label()"
          [attr.title]="label()"
        >
          @if (chip.owner; as owner) {
            <openclaw-session-owner-avatar [owner]="owner" />
          } @else {
            <span class="session-owner-chip__initials">{{ chip.initials }}</span>
          }
        </span>
      </ng-template>
    }
  `,
  styleUrl: "./styles/session-owner-chip.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[attr.data-size]": "size()", "[attr.data-attribution]": "attribution()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionOwnerChip {
  readonly owner = input<SessionCreatedActor | null>();
  readonly size = input<"row" | "header">("row");
  readonly attribution = input<"created" | "owned" | "archived">("created");
  /** False when the owner is not looking at the session. Leave it out when that is unknown. */
  readonly viewingNow = input<boolean>();
  readonly participants = input<readonly SessionParticipant[]>([]);
  readonly participantCount = input(0, { transform: (value: number | undefined) => value ?? 0 });

  protected readonly chip = computed(() => {
    const owner = this.owner();
    const initials = owner ? sessionOwnerInitials(owner) : "";
    if (!owner?.id || !initials) {
      return null;
    }
    avatarGateway.read();
    const { id, identity, label, avatarUrl } = owner;
    const hasAvatar =
      identity?.type === "agent" ||
      identity?.type === "profile" ||
      resolveAvatar({ id, identity, name: label, profileAvatarUrl: avatarUrl }).kind === "profile";
    return {
      initials,
      hue: ownerHue(id),
      owner: hasAvatar ? { id, identity, label, avatarUrl } : null,
    };
  });
  protected readonly stacked = computed(() => this.size() === "row" && this.participantCount() > 0);
  protected readonly partner = computed(() => {
    const [participant] = this.participants();
    return participant && this.participantCount() === 1
      ? { ...participant, id: participant.identity.id }
      : null;
  });
  protected readonly label = computed(() => {
    const owner = this.owner();
    const attribution = this.attribution();
    const text = t(
      attribution === "archived"
        ? "sessionsView.archivedBy"
        : attribution === "owned"
          ? "sessionsView.ownedBy"
          : "sessionsView.createdBy",
      { name: owner?.label || owner?.id || "" },
    );
    return this.viewingNow() ? `${text} · ${t("sessionsView.viewingNow")}` : text;
  });
  protected readonly stackLabel = computed(() => {
    const partner = this.partner();
    const name = partner?.label || partner?.id;
    return `${this.label()} · ${
      name
        ? t("sessionsView.withParticipant", { name })
        : t("sessionsView.withMoreParticipants", { count: String(this.participantCount()) })
    }`;
  });
}
