import { ChangeDetectionStrategy, Component, computed, inject } from "@angular/core";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { PROFILE_SETTINGS_TARGET_IDS } from "@ui/pages/config/settings-targets.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { CdsTextInput } from "../../../shared/carbon/elements/text-input";
import { ViewerAvatar, type FacepileUser } from "../../../shared/identity/viewer-avatar";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsSectionHelp } from "../../../shared/settings-kit/settings-section-help";
import {
  SettingsEmpty,
  SettingsSkeleton,
  SettingsStatus,
} from "../../../shared/settings-kit/settings-status";
import { Button } from "../../../shared/ui/button";
import { ChannelAccounts } from "../linked-accounts/channel-accounts";
import { DiscordIdentity } from "../linked-accounts/discord-identity";
import { OpenClawIdIdentity } from "../linked-accounts/openclaw-id-identity";
import { ProfileIdentityStore } from "../state/identity.store";
import { ProfileErrorRow } from "./error-row";

/** Name, picture and the accounts by which the gateway knows the signed-in person. */
@Component({
  selector: "app-profile-identity",
  imports: [
    Button,
    CdsTextInput,
    ChannelAccounts,
    DiscordIdentity,
    OpenClawIdIdentity,
    ProfileErrorRow,
    SettingsEmpty,
    SettingsRow,
    SettingsSection,
    SettingsSectionHelp,
    SettingsSkeleton,
    SettingsStatus,
    TranslatePipe,
    ViewerAvatar,
  ],
  templateUrl: "./identity-section.html",
  host: { "[style.display]": "'block'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IdentitySection {
  protected readonly store = inject(ProfileIdentityStore);
  protected readonly targetId = PROFILE_SETTINGS_TARGET_IDS.identity;
  protected readonly linkTarget = EXTERNAL_LINK_TARGET;
  protected readonly linkRel = buildExternalLinkRel();
  protected readonly profile = computed(() =>
    this.store.identityPhase() === "profile" ? this.store.profile() : null,
  );
  protected readonly person = computed((): FacepileUser | null => {
    const profile = this.profile();
    const avatar = this.store.avatar();
    return profile && avatar
      ? {
          id: profile.id,
          name: avatar.name,
          email: profile.emails[0],
          avatarUrl: avatar.url ?? undefined,
          watchedSessions: [],
        }
      : null;
  });

  protected upload(input: HTMLInputElement): void {
    const file = input.files?.[0];
    // The same file can be chosen again after a failure.
    input.value = "";
    if (file) void this.store.uploadAvatar(file);
  }

  protected save(event: Event): void {
    event.preventDefault();
    if (this.store.canSaveName()) void this.store.saveDisplayName();
  }

  /** Enter in a Carbon field does not submit the form. In an input method it picks a word. */
  protected saveOnEnter(event: Event): void {
    if (event instanceof KeyboardEvent && !event.isComposing && event.keyCode !== 229) {
      this.save(event);
    }
  }
}
