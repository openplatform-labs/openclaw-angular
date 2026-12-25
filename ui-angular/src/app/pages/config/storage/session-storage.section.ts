import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  type ElementRef,
  inject,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { SESSION_STORAGE_SETTINGS_TARGET_ID } from "@ui/pages/config/settings-targets.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { LearnMoreLink } from "../../../shared/settings-kit/links";
import { SettingsDisclosure } from "../../../shared/settings-kit/settings-disclosure";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty, SettingsSkeleton } from "../../../shared/settings-kit/settings-status";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { Button } from "../../../shared/ui/button";
import { RefreshButton } from "../../../shared/ui/refresh-button";
import { ConfigEditorForm } from "../editor/config-editor-form";
import { ConfigPageService } from "../shell/config-page.service";
import { BackupsSettings } from "./backups-settings";
import { createSessionStorage, DEFAULT_ARCHIVE_DAYS } from "./session-storage-state";
import { StorageInventory } from "./storage-inventory";

/** Session storage and backups, in place of the generated form of `session`. */
@Component({
  selector: "openclaw-session-storage-settings",
  imports: [
    BackupsSettings,
    Button,
    ConfigEditorForm,
    LearnMoreLink,
    RefreshButton,
    SettingsDisclosure,
    SettingsEmpty,
    SettingsPage,
    SettingsRow,
    SettingsSection,
    SettingsSkeleton,
    SettingsToggleRow,
    StorageInventory,
    TranslatePipe,
  ],
  templateUrl: "./session-storage.section.html",
  styleUrl: "../../../shared/config-form/styles/field.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionStorageSection {
  protected readonly page = inject(ConfigPageService);
  protected readonly targetId = SESSION_STORAGE_SETTINGS_TARGET_ID;
  protected readonly docsUrl =
    "https://docs.openclaw.ai/gateway/config-agents/sessions#cold-storage";
  protected readonly defaultDays = String(DEFAULT_ARCHIVE_DAYS);
  protected readonly maxDays = Number.MAX_SAFE_INTEGER;
  protected readonly storage = createSessionStorage(inject(APPLICATION_CONTEXT), () =>
    this.page.state.mutationDisabled(),
  );
  private readonly daysField = viewChild.required<ElementRef<HTMLInputElement>>("daysField");

  constructor() {
    // Unfinished text stays in the field itself, because the browser hides what is not a number.
    afterRenderEffect({
      write: () => {
        const field = this.daysField().nativeElement;
        const days = this.storage.days();
        if (this.storage.daysDraft() === null && field.value !== days) field.value = days;
      },
    });
  }

  protected saveDays(): void {
    const field = this.daysField().nativeElement;
    this.storage.saveDays(() => (field.reportValidity() ? field.valueAsNumber : null));
  }
}
