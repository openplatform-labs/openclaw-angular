import { ChangeDetectionStrategy, Component, inject } from "@angular/core";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { PROFILE_SETTINGS_TARGET_IDS } from "@ui/pages/config/settings-targets.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSectionHelp } from "../../../shared/settings-kit/settings-section-help";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { ProfileIdentityStore } from "../state/identity.store";
import { ProfileErrorRow } from "./error-row";

/** What the work of the person says about them and about OpenClaw. */
@Component({
  selector: "app-profile-attribution",
  imports: [
    ProfileErrorRow,
    SettingsSection,
    SettingsSectionHelp,
    SettingsToggleRow,
    TranslatePipe,
  ],
  template: `
    @if (store.attribution(); as attribution) {
      <div [id]="targetId">
        <app-settings-section [heading]="'profilePage.identity.attribution' | t">
          <app-settings-section-help
            data-section-action
            id="settings-profile-attribution-help"
            [section]="'profilePage.identity.attribution' | t"
          >
            <p>
              <strong>{{ "profilePage.identity.gitCoauthor" | t }}</strong>
              {{ "profilePage.identity.gitCoauthorDescription" | t }}
            </p>
            <p>
              <strong>{{ "profilePage.identity.prAttribution" | t }}</strong>
              {{ "profilePage.identity.prAttributionDescription" | t }}
            </p>
          </app-settings-section-help>

          <app-settings-toggle-row
            setting="profile.gitCoauthor"
            [label]="'profilePage.identity.gitCoauthor' | t"
            [checked]="attribution.coauthor.checked"
            [disabled]="attribution.coauthor.disabled"
            [status]="attribution.coauthor.saving ? 'saving' : null"
            [accept]="setGitCoauthor"
          >
            <span data-row-description class="credit">
              <span>{{ attribution.coauthor.description }}</span>
              @if (attribution.coauthor.identity; as identity) {
                <code class="identity-account">{{ identity }}</code>
              }
            </span>
          </app-settings-toggle-row>
          <app-settings-toggle-row
            setting="profile.prAttribution"
            [label]="'profilePage.identity.prAttribution' | t"
            [checked]="attribution.pullRequests.checked"
            [disabled]="attribution.pullRequests.disabled"
            [accept]="setPullRequests"
          >
            <span data-row-description>
              {{ "profilePage.identity.prAttributionShort" | t }}
              <a
                class="identity-attribution-link"
                href="https://openclaw.ai"
                [target]="linkTarget"
                [rel]="linkRel"
                >{{ "profilePage.identity.prAttributionLink" | t }}</a
              >
            </span>
          </app-settings-toggle-row>
          <app-profile-error-row [message]="attribution.error" />
        </app-settings-section>
      </div>
    }
  `,
  styles: `
    .credit {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .identity-attribution-link {
      white-space: nowrap;
    }
  `,
  host: { "[style.display]": "store.attribution() ? 'block' : 'none'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AttributionSection {
  protected readonly store = inject(ProfileIdentityStore);
  protected readonly targetId = PROFILE_SETTINGS_TARGET_IDS.attribution;
  protected readonly linkTarget = EXTERNAL_LINK_TARGET;
  protected readonly linkRel = buildExternalLinkRel();

  // The store shows a change at once and takes it back when it fails, so the switch follows it.
  protected readonly setGitCoauthor = (enabled: boolean): boolean => {
    void this.store.setGitCoauthor(enabled);
    return false;
  };
  protected readonly setPullRequests = (enabled: boolean): boolean => {
    void this.store.setPullRequestAttribution(enabled);
    return false;
  };
}
