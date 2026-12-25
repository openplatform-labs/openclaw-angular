import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { iconData } from "@ui/components/icon-data.ts";
import {
  personActivityLink,
  type PersonActivityRouting,
} from "@ui/components/person-activity-link.ts";
import type { SessionCreatedActor } from "@ui/lib/session-owner.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { PersonAvatarLink, PersonName } from "../../../shared/identity/person-link";
import { SessionOwnerChip } from "../../../shared/identity/session-owner-chip";
import { personName } from "./sharing-roster";

type Person = SessionCreatedActor & { readonly id: string };

/**
 * Avatar and name at the start of a row of the sharing menus. The owner is a link to what they did
 * last, when they have a profile.
 */
@Component({
  selector: "app-chat-session-sharing-person",
  imports: [IconDirective, PersonAvatarLink, PersonName, SessionOwnerChip],
  template: `
    @let who = person();
    <span class="chat-pane__sharing-member-icon" [attr.aria-hidden]="compact() ? 'true' : null">
      @if (who.type !== "human" && (owner() || !compact())) {
        <svg [appIcon]="bot"></svg>
      } @else if (owner()) {
        <openclaw-person-avatar-link [link]="link()">
          <openclaw-session-owner-chip
            size="header"
            attribution="owned"
            [owner]="who"
            [viewingNow]="ownerViewing()"
          />
        </openclaw-person-avatar-link>
      } @else {
        <openclaw-session-owner-chip size="header" [owner]="who" />
      }
    </span>
    @if (owner()) {
      <openclaw-person-name
        [class]="compact() ? 'session-menu__text' : 'chat-pane__sharing-member-label'"
        [label]="name()"
        [link]="link()"
      />
    } @else {
      <span
        class="chat-pane__sharing-member-label"
        [class.session-menu__text]="compact()"
        [class.oc-menu-item__label]="compact()"
        >{{ name() }}</span
      >
    }
  `,
  styleUrl: "./styles/sharing-person.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSessionSharingPerson {
  readonly person = input.required<Person>();
  readonly owner = input(false, { transform: booleanAttribute });
  /** In the sharing page of the session menu on a narrow pane. */
  readonly compact = input(false, { transform: booleanAttribute });
  readonly ownerViewing = input<boolean>();
  readonly activity = input<PersonActivityRouting>();

  protected readonly bot = iconData.bot;
  protected readonly name = computed(() => personName(this.person()));
  protected readonly link = computed(() => {
    const { identity, label } = this.person();
    return personActivityLink(
      identity?.type === "profile" ? identity.id : undefined,
      this.activity(),
      label,
    );
  });
}
