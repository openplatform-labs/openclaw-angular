import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { getLocale } from "@ui/lib/reactive/i18n.ts";
import type { MembershipInvite, MembershipMutation } from "@ui/lib/openclaw-id/membership.ts";
import { roleText } from "@ui/pages/access/access-text.ts";
import { formatDay, roleName } from "@ui/pages/access/people-format.ts";
import type { ExistingProfile } from "@ui/pages/access/types.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { flag } from "../../../shared/carbon/carbon-element";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { memberTarget } from "./membership-model";

/** Invitations to people. A request shows the whole code to compare before it can be approved. */
@Component({
  selector: "app-access-membership-invites",
  imports: [CdsButton, TranslatePipe],
  template: `
    <h3>{{ "accessPage.invitations" | t }}</h3>
    <ul class="ocid-access__list">
      @for (row of rows(); track row.inviteId) {
        <li class="ocid-access__row">
          <div class="ocid-access__person">
            <strong>{{ row.label }}</strong>
            @if (row.joinsAs) {
              <p class="ocid-access__hint">{{ row.joinsAs }}</p>
            }
            <p class="ocid-access__hint">{{ row.expiry }}</p>
          </div>
          @if (row.pending) {
            @if (row.identity) {
              <div class="ocid-access__person ocid-access__compare">
                <p>{{ row.identity }}</p>
                <p class="ocid-access__hint">{{ "accessPage.compareMember" | t }}</p>
                <strong class="ocid-access__code" dir="ltr">{{ row.code }}</strong>
              </div>
            }
            <div class="ocid-access__actions">
              <cds-button
                size="sm"
                kind="tertiary"
                [disabled]="disabled()"
                (click)="change.emit({ action: 'deny', inviteId: row.inviteId })"
                >{{ "accessPage.deny" | t }}</cds-button
              >
              <cds-button
                size="sm"
                [disabled]="disabled() || !row.code || !row.identity"
                (click)="change.emit({ action: 'approve', inviteId: row.inviteId, code: row.code })"
                >{{ "accessPage.approveMatching" | t }}</cds-button
              >
            </div>
          } @else {
            <cds-button
              size="sm"
              kind="tertiary"
              [disabled]="disabled()"
              (click)="change.emit({ action: 'revokeInvite', inviteId: row.inviteId })"
              >{{ "accessPage.revokeInvite" | t }}</cds-button
            >
          }
        </li>
      }
    </ul>
  `,
  styleUrls: ["../styles/rows.css", "../styles/membership.css"],
  encapsulation: ViewEncapsulation.None,
  host: { class: "ocid-access__section" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MembershipInvites {
  readonly invites = input.required<readonly MembershipInvite[]>();
  readonly profiles = input<readonly ExistingProfile[]>([]);
  readonly disabled = input(false, { transform: flag });
  readonly change = output<MembershipMutation>();

  protected readonly rows = computed(() => {
    getLocale();
    return this.invites().map(({ inviteId, label, profileId, role, expiresAtMs, pending }) => {
      const target = pending && memberTarget(pending);
      return {
        inviteId,
        label,
        joinsAs:
          profileId &&
          roleText("joinAs", {
            name:
              this.profiles().find((profile) => profile.id === profileId)?.displayName || profileId,
          }),
        expiry: roleText("inviteExpiry", {
          role: roleName(role ?? ""),
          date: formatDay(expiresAtMs / 1000),
        }),
        pending: pending !== undefined,
        code: pending?.code ?? "",
        identity:
          target &&
          roleText("requestIdentity", { account: target.accountId, device: target.label }),
      };
    });
  });
}
