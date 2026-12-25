import { ChangeDetectionStrategy, Component, computed, ElementRef, inject } from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../../shared/carbon/elements/button";
import { DocsLink } from "../../../../shared/settings-kit/links";
import { SettingsRow } from "../../../../shared/settings-kit/settings-row";
import { SettingsGroup, SettingsSection } from "../../../../shared/settings-kit/settings-section";
import { SettingsSelect } from "../../../../shared/settings-kit/settings-select";
import { SettingsSelectRow } from "../../../../shared/settings-kit/settings-select-row";
import { SettingsToggleRow } from "../../../../shared/settings-kit/settings-toggle-row";
import { Button } from "../../../../shared/ui/button";
import {
  CloudWorkerProfilesState,
  CRABBOX_PROVIDER_REFERENCE_URL,
} from "../../state/cloud-worker-profiles-state.service";
import { focusWhenDrawn } from "../focus";
import { MachineClassField } from "./machine-class-field";
import { ProfileTextRow } from "./profile-text-row";

const WARM_IMAGES = ["auto", "on", "off"] as const;

/** A new cloud device profile, or the settings of an existing one. */
@Component({
  selector: "app-cloud-profile-editor",
  imports: [
    Button,
    CdsButton,
    DocsLink,
    MachineClassField,
    ProfileTextRow,
    SettingsGroup,
    SettingsRow,
    SettingsSection,
    SettingsSelect,
    SettingsSelectRow,
    SettingsToggleRow,
    TranslatePipe,
  ],
  template: `
    @let draft = state.draft();
    <app-settings-section [heading]="title()">
      <app-cloud-profile-text-row field="id" />
      <app-cloud-profile-text-row
        field="backend"
        [placeholder]="'cloudWorkersPage.fields.backendPlaceholder' | t"
      >
        <app-docs-link [url]="providers">{{ "cloudWorkersPage.providerList" | t }}</app-docs-link>
      </app-cloud-profile-text-row>
      @if (state.showOperatingSystem()) {
        <app-settings-row
          stacked="narrow"
          setting="cloudWorkersPage.profile.operatingSystem"
          [label]="'cloudWorkersPage.fields.operatingSystem' | t"
          [description]="'cloudWorkersPage.fields.operatingSystemHelp' | t"
        >
          <app-settings-select
            [options]="state.operatingSystemOptions()"
            [value]="draft.target"
            [disabled]="state.operatingSystemDisabled()"
            (valueChange)="state.selectOperatingSystem($event)"
          />
        </app-settings-row>
      }
      <app-settings-row
        stacked="narrow"
        setting="cloudWorkersPage.profile.machineClass"
        [label]="'cloudWorkersPage.fields.machineClass' | t"
        [description]="'cloudWorkersPage.fields.machineClassHelp' | t"
      >
        <app-cloud-machine-class-field />
      </app-settings-row>
      <app-cloud-profile-text-row
        field="ttl"
        [placeholder]="'cloudWorkersPage.fields.ttlPlaceholder' | t"
      />
      <app-cloud-profile-text-row
        field="idleTimeout"
        [placeholder]="'cloudWorkersPage.fields.idleTimeoutPlaceholder' | t"
      />
      <app-settings-row
        stacked
        setting="cloudWorkersPage.profile.setup"
        [label]="'cloudWorkersPage.fields.setup' | t"
        [description]="'cloudWorkersPage.fields.setupHelp' | t"
      >
        <textarea
          #setup
          class="settings-input"
          rows="3"
          autocomplete="off"
          spellcheck="false"
          [attr.aria-label]="'cloudWorkersPage.fields.setup' | t"
          [attr.placeholder]="'cloudWorkersPage.fields.setupPlaceholder' | t"
          [value]="draft.setup"
          [disabled]="state.saving()"
          (input)="state.patchDraft({ setup: setup.value })"
        ></textarea>
      </app-settings-row>
      <app-settings-toggle-row
        setting="cloudWorkersPage.profile.desktop"
        [label]="'cloudWorkersPage.fields.desktop' | t"
        [description]="'cloudWorkersPage.fields.desktopHelp' | t"
        [checked]="draft.desktop"
        [disabled]="state.saving()"
        (checkedChange)="state.patchDraft({ desktop: $event })"
      />
      <app-cloud-profile-text-row
        field="binary"
        [placeholder]="'cloudWorkersPage.fields.binaryPlaceholder' | t"
      />
    </app-settings-section>
    <app-settings-section [heading]="'cloudWorkersPage.advanced' | t">
      <app-settings-select-row
        setting="cloudWorkersPage.profile.warmImage"
        [label]="'cloudWorkersPage.fields.warmImage' | t"
        [description]="'cloudWorkersPage.fields.warmImageHelp' | t"
        [options]="warmImages()"
        [value]="draft.warmImage"
        [disabled]="state.saving()"
        (valueChange)="state.patchDraft({ warmImage: $event })"
      />
      <app-cloud-profile-text-row field="setupEnv" />
      <app-cloud-profile-text-row field="readyWorkers" />
      <app-cloud-profile-text-row field="suspendAfter" />
    </app-settings-section>
    <app-settings-group>
      <app-settings-row
        info
        stacked="narrow"
        [label]="
          (state.saveError() ? 'cloudWorkersPage.errors.title' : 'cloudWorkersPage.fields.actions')
            | t
        "
        [description]="'cloudWorkersPage.fields.actionsHelp' | t"
        [error]="state.saveError()"
      >
        <button
          appButton
          type="button"
          [busy]="state.saving()"
          [disabled]="!state.saving() && !state.canManage()"
          (click)="state.saveProfile()"
        >
          {{ "common.save" | t }}
        </button>
        <cds-button
          size="sm"
          kind="tertiary"
          [disabled]="state.saving()"
          (click)="state.closeEditor()"
          >{{ "common.cancel" | t }}</cds-button
        >
      </app-settings-row>
    </app-settings-group>
  `,
  styleUrl: "../../../../shared/config-form/styles/field.css",
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--space-5);
      min-width: 0;
    }
  `,
  host: { role: "group", "[attr.aria-label]": "title()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProfileEditor {
  protected readonly state = inject(CloudWorkerProfilesState);
  protected readonly providers = CRABBOX_PROVIDER_REFERENCE_URL;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly title = computed(() =>
    t(`cloudWorkersPage.${this.state.editor()?.kind === "edit" ? "editProfile" : "addProfile"}`),
  );
  protected readonly warmImages = computed(() =>
    WARM_IMAGES.map((value) => ({ value, label: t(`cloudWorkersPage.warmImage.${value}`) })),
  );

  /** Puts the focus into the first field. */
  focusFirst(): void {
    void focusWhenDrawn(this.host.querySelector("cds-text-input"));
  }
}
