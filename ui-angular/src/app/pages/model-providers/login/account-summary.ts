import { ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import password from "@carbon/icons/es/password/16.js";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { CdsTag } from "../../../shared/carbon/elements/tag";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import type { accountSummary } from "../state/provider-profiles";

/** The accounts that an agent already has at the provider, before another one is added. */
@Component({
  selector: "section[appAccountSummary]",
  imports: [Button, CdsTag, IconDirective, SettingsStatus, TranslatePipe],
  template: `
    <h3>{{ "modelProviders.login.accounts" | t }}</h3>
    @if (summary().accounts.length > 0) {
      <div role="list">
        @for (account of summary().accounts; track account.key) {
          <div class="account" role="listitem" [attr.data-profile-id]="account.profile.profileId">
            <span class="avatar" aria-hidden="true">
              @if (account.initials; as initials) {
                {{ initials }}
              } @else {
                <svg [appIcon]="keyIcon"></svg>
              }
            </span>
            <div class="copy">
              <div class="name">
                <strong>{{ account.identity }}</strong>
                @if (account.profile.planLabel; as plan) {
                  <cds-tag size="sm">{{ plan }}</cds-tag>
                }
              </div>
              @if (account.meta) {
                <span>{{ account.meta }}</span>
              }
            </div>
            @if (account.status; as status) {
              <app-settings-status
                [kind]="status.kind"
                [label]="status.label"
                [attr.title]="status.detail"
              />
            }
            @if (account.canUse) {
              <button
                appButton
                class="use"
                kind="tertiary"
                type="button"
                data-models-use-account
                [disabled]="disabled()"
                (click)="use.emit(account.profile.profileId)"
              >
                {{ "modelProviders.login.useAccount" | t }}
              </button>
            }
          </div>
        }
      </div>
    }
    @for (source of summary().keySources; track $index) {
      <p>{{ source }}</p>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--space-1);
      min-width: 0;
    }

    h3,
    p {
      margin: 0;
      font-size: var(--control-ui-text-sm);
      line-height: 1.45;
    }

    p {
      color: var(--muted);
    }

    .account {
      display: grid;
      grid-template-columns: 28px minmax(0, 1fr) max-content;
      gap: var(--space-3);
      align-items: center;
      padding-block: var(--space-2);
    }

    .avatar {
      display: grid;
      place-items: center;
      width: 28px;
      height: 28px;
      border: 1px solid var(--border);
      border-radius: var(--radius-sm);
      background: var(--bg-muted);
      color: var(--muted);
      font-size: 10px;
      font-weight: 700;
    }

    .copy {
      display: grid;
      gap: var(--space-1);
      min-width: 0;
      overflow-wrap: anywhere;

      strong {
        color: var(--text-strong);
        font-size: var(--control-ui-text-sm);
        font-weight: 500;
      }

      > span {
        color: var(--muted);
        font-size: var(--control-ui-text-xs);
      }
    }

    .name {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-1) var(--space-2);
      align-items: center;
    }

    cds-tag {
      margin: 0;
    }

    .use {
      grid-column: 2 / -1;
      justify-self: start;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AccountSummary {
  readonly summary = input.required<ReturnType<typeof accountSummary>>();
  readonly disabled = input.required<boolean>();
  readonly use = output<string>();

  protected readonly keyIcon = password;
}
