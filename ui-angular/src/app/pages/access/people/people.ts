import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  ViewEncapsulation,
} from "@angular/core";
import type { AccessParams } from "@ui/pages/access/access-location.ts";
import { peopleError, type PeopleOperationError } from "@ui/pages/access/people-error.ts";
import { roleName } from "@ui/pages/access/people-format.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { ACCESS_HOST, accessConnection } from "../access-host.token";
import { MembershipPanel } from "../membership/membership-panel";
import { NodeSection } from "../nodes/node-section";
import { InviteForm } from "./invite-form";
import { Members } from "./members";
import { OperationErrorView } from "./operation-error";
import { PendingRequests } from "./pending-requests";
import { PeopleMotion } from "./people-motion";
import { PeopleState, sessionTitleFrom } from "./people.state";
import { RecoveryUses } from "./recovery-uses";

/**
 * Remote access: the people and nodes that reach this claw through OpenClaw ID. Without an owner
 * key in this browser everything is read-only. Port of ui/src/pages/access/people-page.tsx.
 */
@Component({
  selector: "app-access-people",
  imports: [
    InlineAlert,
    InviteForm,
    Members,
    MembershipPanel,
    NodeSection,
    OperationErrorView,
    PendingRequests,
    RecoveryUses,
    TranslatePipe,
  ],
  templateUrl: "./people.html",
  styleUrls: ["../styles/layout.css", "../styles/motion.css"],
  encapsulation: ViewEncapsulation.None,
  providers: [PeopleMotion, PeopleState],
  host: { class: "ocid-access", role: "region", "aria-label": "Remote access" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class People {
  readonly params = input<AccessParams>({});

  protected readonly host = inject(ACCESS_HOST);
  protected readonly state = inject(PeopleState);
  private readonly connection = accessConnection(this.host);

  protected readonly sessionTitle = sessionTitleFrom(this.host);
  /** An owner uses this browser with the key of one of their devices. */
  protected readonly owns = computed(() => Boolean(this.state.ownDevicePub()));
  protected readonly canManage = computed(
    () => this.owns() && this.connection().canAdmin && !this.state.busy(),
  );
  /** Why an owner cannot change anything here. */
  protected readonly blocked = computed(() =>
    this.owns() && this.connection().connected && !this.connection().canAdmin
      ? peopleError({ code: "missing_capability" }, "load", this.host.redact).message
      : null,
  );
  protected readonly canPatch = computed(() => {
    this.connection();
    return this.host.config.canPatch;
  });

  /** A link to a member wins over a link to a request. */
  protected readonly request = computed(() =>
    this.params().member ? undefined : this.params().request,
  );
  protected readonly pendingMembers = computed(() =>
    (this.state.link()?.invites ?? []).filter(
      (invite) =>
        invite.status === "pending" &&
        (!this.request() || this.request() === `member:${invite.inviteId}`),
    ),
  );
  protected readonly requestedNode = computed(() =>
    this.request() && this.owns()
      ? this.state
          .link()
          ?.nodeInvites?.find(
            (invite) => invite.status === "pending" && this.request() === `node:${invite.inviteId}`,
          )
      : undefined,
  );
  protected readonly recoveryUses = computed(() => {
    const { member } = this.params();
    return (this.state.link()?.recoveryUses ?? []).filter(
      (use) => !member || use.accountId === member,
    );
  });
  protected readonly ownRole = computed(() => {
    const connection = this.state.status()?.connection;
    return connection?.kind === "member" ? roleName(connection.role) : null;
  });
  /** At most one key: another node to review gets a new section, and with it a closed dialog. */
  protected readonly nodeSections = computed(() => {
    const requested = this.requestedNode()?.inviteId;
    return this.owns() && !this.params().member && (!this.request() || requested)
      ? [requested ?? ""]
      : [];
  });
  /** At most one key: another claw or another person gets a new panel. */
  protected readonly inventories = computed(() => {
    const inventory = this.state.status()?.inventory;
    if (!inventory) return [];
    const { clawId, generation, role, accountId } = inventory;
    return [{ key: JSON.stringify([clawId, generation, role, accountId]), inventory }];
  });

  protected errorOf(target: PeopleOperationError["target"]): PeopleOperationError | null {
    const error = this.state.error();
    return error?.target === target ? error : null;
  }
}
