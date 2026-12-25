import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  Injector,
  untracked,
  viewChild,
} from "@angular/core";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../../shared/carbon/elements/button";
import { RetryAction } from "../../../../shared/settings-kit/links";
import { SettingsRow } from "../../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../../shared/settings-kit/settings-section";
import {
  SettingsEmpty,
  SettingsSkeleton,
  SettingsStatus,
} from "../../../../shared/settings-kit/settings-status";
import { InlineAlert } from "../../../../shared/ui/inline-alert";
import {
  CloudWorkerProfilesState,
  type ConfiguredCloudWorkerProfile,
} from "../../state/cloud-worker-profiles-state.service";
import { focusWhenDrawn } from "../focus";
import { ProfileEditor } from "./profile-editor";

const STATUS = {
  advertised: { kind: "ok", label: "cloudWorkersPage.advertised" },
  loading: { kind: "muted", label: "common.loading" },
  unavailable: { kind: "warn", label: "cloudWorkersPage.unavailable" },
} as const;

/** The cloud device profiles of the gateway, with the editor of one. */
@Component({
  selector: "app-cloud-profile-list",
  imports: [
    CdsButton,
    InlineAlert,
    ProfileEditor,
    RetryAction,
    SettingsEmpty,
    SettingsRow,
    SettingsSection,
    SettingsSkeleton,
    SettingsStatus,
    TranslatePipe,
  ],
  template: `
    <div class="messages">
      @if (state.managementNote(); as note) {
        <app-inline-alert tone="warning" role="note">{{ note }}</app-inline-alert>
      }
      @if (state.catalogError(); as error) {
        <app-inline-alert tone="warning" role="status">{{ error }}</app-inline-alert>
      }
      @if (!state.editor() && state.saveError(); as error) {
        <app-inline-alert tone="warning" role="alert">{{ error }}</app-inline-alert>
      }
      @if (state.saveNotice(); as notice) {
        <app-inline-alert tone="success" role="status">{{ notice }}</app-inline-alert>
      }
    </div>
    <app-settings-section
      [heading]="'cloudWorkersPage.environments.machines' | t"
      [count]="state.configLoaded() ? state.profiles().length : null"
    >
      @if (state.managementNote() === null) {
        <cds-button
          data-section-action
          size="sm"
          [disabled]="!state.canManage()"
          (click)="open($event)"
          >{{ "cloudWorkersPage.addProfile" | t }}</cds-button
        >
      }
      @if (state.configError(); as error) {
        <app-inline-alert data-section-notice tone="warning" role="alert">
          {{ error }}
          <app-retry-action
            data-alert-action
            [disabled]="!state.connected()"
            (retry)="state.retryConfig()"
          />
        </app-inline-alert>
      }
      @for (profile of state.profiles(); track profile.id) {
        <app-settings-row
          stacked="narrow"
          [setting]="rowId(profile)"
          [description]="state.profileDescription(profile)"
        >
          <code data-row-label>{{ profile.id }}</code>
          @let status = statuses[state.profileStatus(profile.id)];
          <app-settings-status [kind]="status.kind" [label]="status.label | t" />
          <cds-button
            size="sm"
            kind="tertiary"
            [disabled]="!state.canManage()"
            (click)="open($event, profile)"
            >{{ "cloudWorkersPage.editAction" | t
            }}<span class="sr-only">: {{ profile.id }}</span></cds-button
          >
          <cds-button
            size="sm"
            kind="danger-tertiary"
            [disabled]="!state.canManage()"
            (click)="state.deleteProfile(profile)"
            >{{ "common.delete" | t }}<span class="sr-only">: {{ profile.id }}</span></cds-button
          >
        </app-settings-row>
      } @empty {
        @if (state.configLoaded()) {
          <app-settings-empty [message]="'cloudWorkersPage.empty' | t" />
        } @else if (state.configLoading()) {
          <app-settings-skeleton [rows]="1" />
        }
      }
    </app-settings-section>
    @if (state.editor()) {
      <app-cloud-profile-editor />
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    .messages {
      display: grid;
      gap: var(--space-2);

      &:empty {
        display: none;
      }
    }

    app-settings-status {
      margin-inline-end: var(--space-1);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileList {
  protected readonly state = inject(CloudWorkerProfilesState);
  protected readonly statuses = STATUS;
  private readonly injector = inject(Injector);
  private readonly editor = viewChild(ProfileEditor);
  /** The button that opened the editor, for the focus when it closes. */
  private opener: HTMLElement | undefined;

  constructor() {
    effect(() => {
      if (this.state.editor() || !this.state.canManage() || !this.opener) {
        return;
      }
      const { opener } = this;
      this.opener = undefined;
      untracked(() =>
        this.afterRender(() => {
          // Only when the editor took the focus with it.
          if (opener.isConnected && document.activeElement === document.body) {
            void focusWhenDrawn(opener);
          }
        }),
      );
    });
  }

  protected rowId(profile: ConfiguredCloudWorkerProfile) {
    return `cloudWorkers.profiles.${profile.id}` as const;
  }

  protected open(event: Event, profile?: ConfiguredCloudWorkerProfile): void {
    const opened = profile ? this.state.editProfile(profile) : this.state.addProfile();
    if (opened) {
      this.opener = event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined;
      this.afterRender(() => this.editor()?.focusFirst());
    }
  }

  private afterRender(action: () => void): void {
    afterNextRender({ read: action }, { injector: this.injector });
  }
}
