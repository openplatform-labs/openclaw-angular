import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { injectDialogState } from "../../../../shared/session-actions/views/dialogs/dialog-state";
import { Checkbox } from "../../../../shared/ui/checkbox";
import type { RemoteUpgrade } from "./remote-setup-types";
import { RemoteSetupState } from "./remote-setup.state";
import { UpgradeImpact } from "./upgrade-impact";

/** What an upgrade changes, and which members to invite back after it. */
@Component({
  selector: "app-upgrade-changes",
  imports: [Checkbox, TranslatePipe, UpgradeImpact],
  template: `
    <strong class="address">{{ upgrade().hostname }}</strong>
    <p>{{ "openclawId.remoteKeep" | t }}</p>
    <app-upgrade-impact [impact]="upgrade().impact" />
    @if (upgrade().impact.members > setup.eligible().length) {
      <p>{{ "openclawId.remoteAssignLater" | t }}</p>
    }
    @if (setup.members().length) {
      <section>
        <app-checkbox
          [checked]="
            setup.eligible().length > 0 && setup.selected().length === setup.eligible().length
          "
          [indeterminate]="
            setup.selected().length > 0 && setup.selected().length < setup.eligible().length
          "
          [disabled]="setup.busy() || !setup.eligible().length"
          (checkedChange)="setup.inviteAll($event)"
        >
          <strong>{{ "openclawId.remoteInviteAll" | t }}</strong>
        </app-checkbox>
        <p class="note">
          {{
            (setup.selected().length ? "openclawId.remoteGrant" : "openclawId.remoteNoGrant") | t
          }}
        </p>
        <ul>
          @for (member of setup.members(); track member.accountId) {
            <li>
              <app-checkbox
                [label]="
                  member.label + ' · ' + (member.role ?? ('openclawId.remoteUnassigned' | t))
                "
                [checked]="setup.isInvited(member.accountId)"
                [disabled]="setup.busy() || member.role === null"
                (checkedChange)="setup.invite(member.accountId, $event)"
              />
            </li>
          }
        </ul>
      </section>
    }
  `,
  // `.remote-setup__invites` in ui/src/components/openclaw-id/remote-setup-dialog.css.
  styles: `
    :host {
      display: grid;
      gap: 16px;
      min-width: 0;
    }

    p {
      margin: 0;
    }

    strong {
      color: var(--text-strong);
    }

    .address {
      font-size: 1.13em;
    }

    section {
      display: grid;
      gap: 12px;
      padding: 16px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--bg-accent);
    }

    .note {
      color: var(--muted);
      font-size: 0.92em;
    }

    ul {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 205px), 1fr));
      gap: 10px;
      margin: 0;
      padding: 12px 0 0;
      border-top: 1px solid var(--border);
      list-style: none;
    }

    li {
      min-width: 0;
      overflow-wrap: anywhere;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UpgradeChanges {
  readonly upgrade = input.required<RemoteUpgrade>();
  protected readonly setup = injectDialogState(RemoteSetupState);
}
