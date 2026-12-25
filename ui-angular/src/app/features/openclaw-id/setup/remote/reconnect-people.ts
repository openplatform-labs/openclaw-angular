import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { registerOpenClawIdDialogsEnglish } from "@ui/i18n/locales/en-openclaw-id-dialogs.ts";
import { registerOpenClawIdEnglish } from "@ui/i18n/locales/en-openclaw-id.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { CdsTextarea } from "../../../../shared/carbon/elements/textarea";
import { AutomationResetReviewPanel } from "../../../../shared/cards/automation-reset-review";
import { injectDialogState } from "../../../../shared/session-actions/views/dialogs/dialog-state";
import { SettingsSelect } from "../../../../shared/settings-kit/settings-select";
import { Button } from "../../../../shared/ui/button";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import { EnrollmentActions, EnrollmentReview } from "../../people/enrollment-review";
import { isBack, personKey, type Person } from "./invitations";
import { ReconnectPeopleState, type RoleChoice } from "./reconnect-people.state";
import { RemoteSetupState } from "./remote-setup.state";

registerEnglishCatalog(registerOpenClawIdDialogsEnglish);
registerEnglishCatalog(registerOpenClawIdEnglish);

const STATES = {
  waiting: "openclawId.remoteWaiting",
  paired: "openclawId.remotePaired",
  joined: "openclawId.remoteJoined",
  invited: "openclawId.remoteInvited",
  not_invited: "openclawId.remoteNotInvited",
} as const;

/** The list of who and what comes back after the upgrade, with the way for each of them. */
@Component({
  selector: "app-reconnect-people",
  imports: [
    AutomationResetReviewPanel,
    Button,
    CdsTextarea,
    EnrollmentActions,
    EnrollmentReview,
    InlineAlert,
    SettingsSelect,
    TranslatePipe,
  ],
  providers: [ReconnectPeopleState],
  template: `
    <div class="row">
      <strong class="address">{{ setup.link().hostname }}</strong>
      <button appButton type="button" kind="tertiary" (click)="state.copyAddress()">
        <span role="status">{{ state.copied() ?? ("openclawId.remoteCopy" | t) }}</span>
      </button>
    </div>
    <p>{{ "openclawId.remoteDeviceHelp" | t }}</p>
    <section class="approval">
      <app-enrollment-review
        [review]="state.review"
        [emptyMessage]="state.waitsInAccess() ? ('openclawId.remoteJoinPending' | t) : ''"
      />
      <div class="actions">
        <app-enrollment-actions [review]="state.review" (refreshed)="state.refresh()" />
      </div>
    </section>
    <ul aria-live="polite">
      @for (device of setup.people()?.ownerDevices; track $index) {
        <li class="row">
          <div class="who">
            <strong>{{ device.label }}</strong>
            <small>{{ "openclawId.remoteOwnerDevice" | t }}</small>
          </div>
          <span class="state" [class.complete]="device.state === 'reconnected'">{{
            (device.state === "reconnected"
              ? "openclawId.remoteReconnected"
              : "openclawId.remoteWaiting"
            ) | t
          }}</span>
        </li>
      }
      @for (row of rows(); track row.key) {
        <li class="row">
          <div class="who">
            <strong>{{ row.name }}</strong>
            <small>{{ row.detail }}</small>
          </div>
          @if (row.review; as search) {
            <button
              appButton
              type="button"
              [attr.aria-label]="reviewName(row.name)"
              [disabled]="setup.busy()"
              (click)="setup.review(search)"
            >
              {{ "openclawId.remoteReview" | t }}
            </button>
          } @else {
            <span class="state" [class.complete]="row.back">{{ row.state | t }}</span>
          }
          @if (row.share; as share) {
            <cds-textarea
              readonly
              [rows]="2"
              [label]="share.label"
              [value]="share.value"
              (focusin)="selectAll($event)"
            />
          } @else if (row.action; as action) {
            @if (row.choice; as choice) {
              <app-settings-select
                [label]="'openclawId.remoteRoleFor' | t: { name: row.name }"
                [options]="roles(choice)"
                [value]="choice.selected"
                [disabled]="setup.busy()"
                (valueChange)="state.chooseRole($event)"
              />
            }
            <button
              appButton
              type="button"
              kind="tertiary"
              [attr.aria-label]="action.name"
              [disabled]="setup.busy() || row.choice?.selected === ''"
              (click)="state.invite(row.person, row.key)"
            >
              {{ action.label }}
            </button>
          }
        </li>
      }
      @for (request of state.separateRequests(); track request.search) {
        <li class="row">
          <div class="who">
            <strong>{{ request.label }}</strong>
            <small
              >{{ "openclawId.remoteNode" | t }} · <code>{{ request.code }}</code></small
            >
          </div>
          <button
            appButton
            type="button"
            [attr.aria-label]="reviewName(request.label + ' · ' + request.code)"
            [disabled]="setup.busy()"
            (click)="setup.review(request.search)"
          >
            {{ "openclawId.remoteReview" | t }}
          </button>
        </li>
      }
    </ul>
    @if (state.failure(); as failure) {
      <app-inline-alert tone="danger">{{ failure | t }}</app-inline-alert>
    }
    <app-automation-reset-review />
  `,
  // The rows of ui/src/components/openclaw-id/remote-setup-dialog.css.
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
      overflow-wrap: anywhere;
    }

    .address {
      font-size: 1.13em;
    }

    .row {
      display: flex;
      flex-wrap: wrap;
      gap: 10px 18px;
      align-items: center;
      justify-content: space-between;
    }

    .approval {
      display: grid;
      gap: 12px;
      padding: 16px;
      border: 1px solid var(--border);
      border-radius: var(--radius-md);
      background: var(--bg-accent);
    }

    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      justify-content: flex-end;
    }

    ul {
      margin: 0;
      padding: 0;
      list-style: none;

      > .row {
        min-height: 53px;
        padding: 10px 0;
        border-bottom: 1px solid var(--border);
      }

      &:empty {
        display: none;
      }
    }

    .who {
      flex: 1 1 150px;
      min-width: 0;
    }

    small,
    .state {
      display: block;
      color: var(--muted);
      font-size: calc(13px * var(--control-ui-text-scale, 1));
    }

    code {
      font-family: var(--mono);
    }

    .complete {
      color: var(--ok);
      font-weight: 600;
    }

    cds-textarea {
      flex: 1 0 100%;
      min-width: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ReconnectPeople {
  protected readonly setup = injectDialogState(RemoteSetupState);
  protected readonly state = inject(ReconnectPeopleState);
  protected readonly rows = computed(() =>
    this.state.people().map((person, index) => this.#row(person, personKey(person, index))),
  );

  protected reviewName(name: string): string {
    return `${t("openclawId.remoteReview")} · ${name}`;
  }

  protected roles({ roles }: RoleChoice) {
    return [
      { value: "", label: t("openclawId.remoteChooseRole") },
      ...roles.map((name) => ({ value: name, label: name })),
    ];
  }

  protected selectAll(event: Event): void {
    const [field] = event.composedPath();
    if (field instanceof HTMLTextAreaElement) {
      field.select();
    }
  }

  #row(person: Person, key: string) {
    const member = "accountId" in person ? person : null;
    const name = member ? member.label : "name" in person ? person.name : "";
    const back = isBack(person);
    const invitation = back ? undefined : this.state.invitations().get(key);
    const picker = this.state.picker();
    const choice = member && picker?.accountId === member.accountId ? picker : null;
    const open =
      (person.state === "not_invited" || person.state === "waiting") && !invitation?.review;
    /** Tells the buttons of people with the same name apart. */
    const nameOf = (label: string) =>
      member && "duplicate" in member && member.duplicate ? `${label} · ${name}` : null;
    const shareLabel = t(member ? "openclawId.remoteShare" : "openclawId.remoteRun");
    const actionLabel = t(
      member?.role === null && !choice
        ? "openclawId.remoteChooseRole"
        : member
          ? "openclawId.remoteInvite"
          : "openclawId.remotePair",
    );
    return {
      key,
      person,
      name,
      back,
      choice,
      detail: member
        ? (member.role ?? t("openclawId.remoteUnassigned"))
        : t("openclawId.remoteNode"),
      state: STATES[person.state],
      review: invitation?.review,
      share:
        open && invitation?.value !== undefined
          ? { label: nameOf(shareLabel) ?? shareLabel, value: invitation.value }
          : null,
      action: open ? { label: actionLabel, name: nameOf(actionLabel) } : null,
    };
  }
}
