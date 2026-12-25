import { ChangeDetectionStrategy, Component, computed } from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerSessionOrganizationSharedEnglish } from "@ui/i18n/locales/en-session-organization-shared.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { APPEARANCE_SETTINGS_TARGET_IDS } from "@ui/pages/config/route-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsButton } from "../../../shared/carbon/elements/button";
import { LocalToggleRow } from "../../../shared/settings-kit/local-toggle-row";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsGroup, SettingsSection } from "../../../shared/settings-kit/settings-section";
import { injectConfigProps } from "./config-props";
import { SessionObserver } from "./session-observer";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerSessionOrganizationSharedEnglish);
registerEnglishCatalog(registerSettingsEnglish);

/** What the sidebar shows about sessions. */
@Component({
  selector: "app-sidebar-preferences",
  imports: [
    CdsButton,
    LocalToggleRow,
    SessionObserver,
    SettingsGroup,
    SettingsRow,
    SettingsSection,
    TranslatePipe,
  ],
  template: `
    <app-settings-section [id]="id" [heading]="'configView.sidebarPrefs.title' | t">
      <app-local-toggle-row
        preference="sidebarLiveActivity"
        [label]="'configView.sidebarPrefs.liveActivity' | t"
        [description]="'configView.sidebarPrefs.liveActivityHint' | t"
      />
      <app-local-toggle-row
        preference="sessionDeleteConfirm"
        [label]="'configView.sidebarPrefs.deleteConfirm' | t"
        [description]="'configView.sidebarPrefs.deleteConfirmHint' | t"
      />
      <app-session-observer data-section-footer />
      @if (hidden().length > 0) {
        <div data-section-footer class="hidden-sections">
          <h3 class="settings-section__heading">
            {{ "chat.sidebar.hiddenSessionSections" | t }}
          </h3>
          <app-settings-group>
            @for (catalog of hidden(); track catalog.id) {
              <app-settings-row [setting]="catalog.setting" [label]="catalog.label">
                <cds-button
                  size="sm"
                  kind="tertiary"
                  [attr.aria-describedby]="catalog.setting + '-title'"
                  (click)="props().setSessionCatalogHidden(catalog.id, false)"
                  >{{ "chat.sidebar.showSessionSection" | t }}</cds-button
                >
              </app-settings-row>
            }
          </app-settings-group>
        </div>
      }
    </app-settings-section>
  `,
  host: {
    "[style.display]": "'block'",
    "(focusin)": "props().onAppearanceDataNeeded()",
  },
  styles: `
    .hidden-sections {
      display: grid;
      gap: var(--space-3);
      margin-block-start: var(--space-3);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SidebarPreferences {
  protected readonly props = injectConfigProps();
  protected readonly id = APPEARANCE_SETTINGS_TARGET_IDS.sidebar;
  protected readonly hidden = computed(() => {
    const { hiddenSessionCatalogIds, hiddenSessionCatalogLabels } = this.props();
    return [...hiddenSessionCatalogIds].toSorted().map((id) => ({
      id,
      setting: `appearance.hiddenSessionSections.${id}` as const,
      label: hiddenSessionCatalogLabels.value?.get(id) ?? id,
    }));
  });
}
