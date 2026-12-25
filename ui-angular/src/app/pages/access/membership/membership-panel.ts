import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import { DEFAULT_NODE_INVITE_LIFETIME_SECONDS } from "@openclaw/openclaw-id-protocol";
import { changeMembership, type Membership } from "@ui/lib/openclaw-id/membership.ts";
import { isNativeMembershipDashboard } from "@ui/lib/openclaw-id/signed-membership.ts";
import type { AccessParams } from "@ui/pages/access/access-location.ts";
import { roleText } from "@ui/pages/access/access-text.ts";
import { createMembershipInvite } from "@ui/pages/access/invites.ts";
import { buildNodeJoinCommands } from "@ui/pages/access/node-commands.ts";
import { peopleError } from "@ui/pages/access/people-error.ts";
import { roleName } from "@ui/pages/access/people-format.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { createTimeout } from "../../../core/adapters/timers";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { InlineAlert } from "../../../shared/ui/inline-alert";
import { ACCESS_HOST } from "../access-host.token";
import { type CreateNode, type DecideNode, NodeSection } from "../nodes/node-section";
import { InviteForm } from "../people/invite-form";
import { AccessDevices } from "../people/member-devices";
import { MemberRow } from "../people/member-row";
import { OperationErrorView } from "../people/operation-error";
import { type CreateInvite, type SandboxSetup, sessionTitleFrom } from "../people/people.state";
import { RecoveryUses } from "../people/recovery-uses";
import { ChangeRole } from "./change-role";
import { ClearKit } from "./clear-kit";
import { MembershipInvites } from "./membership-invites";
import { devicesOf, membersOf, nodesOf } from "./membership-model";
import { createMembershipActions } from "./membership.state";

/**
 * Access by membership: the Gateway keeps the list, and no owner key is needed in this browser. An
 * owner manages everybody, a member only their own devices and recovery kit.
 */
@Component({
  selector: "app-access-membership",
  imports: [
    AccessDevices,
    CdsButton,
    ChangeRole,
    ClearKit,
    InlineAlert,
    InviteForm,
    MemberRow,
    MembershipInvites,
    NodeSection,
    OperationErrorView,
    RecoveryUses,
    TranslatePipe,
  ],
  templateUrl: "./membership-panel.html",
  styleUrls: ["../styles/rows.css", "../styles/membership.css"],
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "ocid-access__group",
    role: "region",
    "[attr.aria-label]": "label()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MembershipPanel {
  readonly inventory = input.required<Membership>();
  readonly params = input<AccessParams>({});
  readonly sandboxSetup = input<SandboxSetup>();
  readonly refresh = input.required<() => Promise<void>>();

  protected readonly host = inject(ACCESS_HOST);
  protected readonly actions = createMembershipActions({
    inventory: this.inventory,
    refresh: () => this.refresh()(),
  });
  /** Moves on when an invitation ends. */
  private readonly now = signal(Date.now());

  protected readonly nativeDashboard = isNativeMembershipDashboard();
  protected readonly sessionTitle = sessionTitleFrom(this.host);
  protected readonly roleName = roleName;
  protected readonly label = computed(() => roleText("people"));
  protected readonly owner = computed(() => this.inventory().role === "owner");
  protected readonly blocked = computed(() =>
    this.actions.blocked()
      ? peopleError({ code: "missing_capability" }, "load", this.host.redact).message
      : null,
  );
  /** Open questions belong to one version of the list. */
  protected readonly version = computed(
    () => `${this.inventory().revision}:${this.inventory().digest}`,
  );
  protected readonly nowMs = computed(() => {
    this.inventory();
    return Math.max(this.now(), Date.now());
  });

  protected readonly members = computed(() => membersOf(this.inventory()));
  protected readonly shownMembers = computed(() => {
    const { member: selected } = this.params();
    return this.members().filter(
      (member) => !this.owner() || !selected || selected === member.accountId,
    );
  });
  protected readonly self = computed(() => (this.owner() ? undefined : this.members()[0]));
  protected readonly ownerDevices = computed(() =>
    devicesOf(this.inventory().ownerDevices ?? [], this.inventory().currentPeerKey),
  );
  protected readonly toolDeviceKeys = computed<ReadonlySet<string>>(
    () =>
      new Set(
        this.inventory().nodes.flatMap(({ parentPeerKey }) =>
          parentPeerKey ? [parentPeerKey] : [],
        ),
      ),
  );
  private readonly running = computed(() =>
    this.inventory().invites.filter((invite) => invite.expiresAtMs > this.now()),
  );
  protected readonly nodes = computed(() => nodesOf(this.inventory(), this.running()));
  /** A link to a member wins over a link to a request. */
  protected readonly request = computed(() =>
    this.params().member ? undefined : this.params().request,
  );
  protected readonly invites = computed(() => {
    const request = this.request();
    return this.running().filter(
      (invite) =>
        invite.kind === "member" &&
        (!request || (invite.pending && request === `member:${invite.inviteId}`)),
    );
  });
  protected readonly requestedNode = computed(() =>
    this.nodes().nodeInvites?.find(
      (invite) => invite.pending && this.request() === `node:${invite.inviteId}`,
    ),
  );
  protected readonly recoveryUses = computed(() => {
    const { member } = this.params();
    return (this.inventory().recoveryUses ?? []).filter(
      (use) => !member || member === use.accountId,
    );
  });

  constructor() {
    createTimeout(
      () => {
        this.now.set(Date.now());
        void this.refresh()();
      },
      () => {
        const now = this.now();
        const next = Math.min(
          ...this.inventory()
            .invites.map((invite) => invite.expiresAtMs)
            .filter((expires) => expires > now),
        );
        return Number.isFinite(next) ? Math.max(0, next - Date.now()) : undefined;
      },
    );
  }

  protected readonly invite: CreateInvite = (email, role, confirmedAdmin, profileId) =>
    this.actions.run((gateway, inventory) =>
      createMembershipInvite(
        gateway,
        inventory,
        email,
        role,
        confirmedAdmin,
        profileId ? { profileId } : undefined,
      ),
    );

  protected readonly createNode: CreateNode = (label) =>
    this.actions.run(async (gateway, inventory) => {
      const expiresAtMs = Date.now() + DEFAULT_NODE_INVITE_LIFETIME_SECONDS * 1000;
      const made = await changeMembership(gateway, inventory, {
        action: "inviteNode",
        label,
        expiresAtMs,
      });
      return {
        inviteId: made.inviteId,
        joinLink: made.url,
        expiresAt: expiresAtMs / 1000,
        commands: made.version
          ? buildNodeJoinCommands({
              joinLink: made.url,
              discoveryUrl: made.discoveryUrl ?? null,
              version: made.version,
            })
          : undefined,
      };
    });

  protected readonly decideNode: DecideNode = async (invite, approve) => {
    const { inviteId, pending } = invite;
    if (!approve) return this.actions.apply({ action: "deny", inviteId });
    return pending
      ? this.actions.apply({ action: "approve", inviteId, code: pending.verificationCode })
      : undefined;
  };
}
