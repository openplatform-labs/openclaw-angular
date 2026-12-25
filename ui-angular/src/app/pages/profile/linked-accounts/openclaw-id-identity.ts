import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { RetryAction } from "../../../shared/settings-kit/links";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsStatus } from "../../../shared/settings-kit/settings-status";
import { ProfileErrorRow } from "../identity/error-row";
import { OpenClawIdStore } from "../state/openclaw-id.store";
import { followActionFocus } from "./action-focus";

/** The OpenClaw ID of the person. There is no row where the gateway does not use OpenClaw ID. */
@Component({
  selector: "app-openclaw-id-identity",
  imports: [CdsButton, ProfileErrorRow, RetryAction, SettingsRow, SettingsStatus, TranslatePipe],
  providers: [OpenClawIdStore],
  template: `
    @if (store.phase() !== "hidden") {
      <app-settings-row setting="profile.openclawId" [label]="'profilePage.openclawId.title' | t">
        <span data-row-description>
          @switch (store.phase()) {
            @case ("loading") {
              <app-settings-status kind="muted" [label]="'common.loading' | t" />
            }
            @case ("unavailable") {
              <app-settings-status
                kind="muted"
                [label]="'profilePage.openclawId.unavailable' | t"
              />
            }
            @case ("failed") {
              <app-settings-status
                kind="danger"
                [label]="'profilePage.openclawId.loadFailed' | t"
              />
            }
            @case ("ready") {
              @if (store.accounts().length > 0) {
                <span class="identity-emails">
                  @for (account of store.accounts(); track $index) {
                    <span class="identity-account">{{ account }}</span>
                  }
                </span>
              } @else {
                <app-settings-status
                  kind="muted"
                  [label]="'profilePage.openclawId.notLinked' | t"
                />
                {{ "profilePage.openclawId.notLinkedHelp" | t }}
              }
            }
          }
        </span>
        @if (store.phase() === "failed") {
          <app-retry-action (retry)="store.reload()" />
        } @else if (store.canUnlink()) {
          <cds-button
            size="sm"
            kind="tertiary"
            [disabled]="store.busy()"
            (click)="store.unlink()"
            >{{ "profilePage.openclawId.unlink" | t }}</cds-button
          >
        } @else if (store.canLink() || store.phase() === "loading") {
          <cds-button
            size="sm"
            kind="tertiary"
            [disabled]="store.busy() || !store.canLink()"
            (click)="store.link()"
            ><span aria-hidden="true">{{ "profilePage.openclawId.linkShort" | t }}</span
            ><span class="sr-only">{{ "profilePage.openclawId.link" | t }}</span></cds-button
          >
        }
      </app-settings-row>
      <app-profile-error-row [message]="store.error()" />
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OpenClawIdIdentity {
  protected readonly store = inject(OpenClawIdStore);

  constructor() {
    const { store } = this;
    followActionFocus(() => [store.busy(), store.phase(), store.accounts()]);
  }
}
