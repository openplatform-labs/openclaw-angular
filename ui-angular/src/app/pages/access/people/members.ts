import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import type { AccessParams } from "@ui/pages/access/access-location.ts";
import type { PeopleOperationError } from "@ui/pages/access/people-error.ts";
import { countDevices, formatDay, roleName } from "@ui/pages/access/people-format.ts";
import type { Invite, Member, MemberDevice, OwnerDevice } from "@ui/pages/access/types.ts";
import { flag } from "../../../shared/carbon/carbon-element";
import { AccessAvatar } from "./access-avatar";
import { MemberRow } from "./member-row";
import { OperationErrorView } from "./operation-error";
import { MotionEnterDirective, MotionGroupDirective } from "./people-motion";
import type { RemovalNotice } from "./people.state";

/** Everybody who can open this claw, or the one member that a link names. */
@Component({
  selector: "app-access-members",
  imports: [
    AccessAvatar,
    MemberRow,
    MotionEnterDirective,
    MotionGroupDirective,
    OperationErrorView,
  ],
  templateUrl: "./members.html",
  styleUrl: "../styles/rows.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Members {
  readonly members = input.required<readonly Member[]>();
  readonly invites = input.required<readonly Invite[]>();
  readonly ownerDevices = input.required<readonly OwnerDevice[]>();
  readonly pageHref = input.required<(params?: AccessParams) => string>();
  readonly sessionTitle = input.required<(sessionKey: string) => string | undefined>();
  readonly nowMs = input.required<number>();
  readonly selectedMember = input<string>();
  readonly selectedDevice = input<string>();
  readonly error = input<PeopleOperationError | null>(null);
  readonly notice = input<RemovalNotice | null>(null);
  readonly readOnly = input(false, { transform: flag });
  readonly disabled = input(false, { transform: flag });
  readonly remove = output<Member>();
  readonly removeDevice = output<{ member: Member; device: MemberDevice }>();

  protected readonly formatDay = formatDay;
  protected readonly roleName = roleName;
  protected readonly ownDevices = computed(() => countDevices(this.ownerDevices().length));
  protected readonly shown = computed(() => {
    const selected = this.selectedMember();
    return this.members().flatMap((member, index) =>
      selected && member.accountId !== selected ? [] : { member, index },
    );
  });
  protected readonly open = computed(() =>
    this.selectedMember() ? [] : this.invites().filter((invite) => invite.status === "open"),
  );
  /** Why somebody did not join as the person that the invitation named. */
  protected readonly fallbacks = computed(() =>
    this.selectedMember()
      ? []
      : this.invites().flatMap(({ inviteId, label, status, existingProfile }) =>
          status === "approved" && existingProfile?.fallbackReason
            ? { inviteId, text: `${label}: ${existingProfile.fallbackReason}` }
            : [],
        ),
  );
  /** The error of a member who is not listed any more. */
  protected readonly departedError = computed(() => {
    const error = this.error();
    return error?.target.startsWith("member:") &&
      !this.members().some((member) => error.target === `member:${member.accountId}`)
      ? error
      : null;
  });
}
