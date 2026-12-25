import { ChangeDetectionStrategy, Component, computed } from "@angular/core";
import {
  normalizeCatalogOpenTarget,
  normalizeChatFollowUpMode,
  normalizeChatMessageMaxWidth,
  normalizeChatSendShortcut,
} from "@ui/app/settings-contract.ts";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { APPEARANCE_SETTINGS_TARGET_IDS } from "@ui/pages/config/route-data.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { LocalToggleRow } from "../../../shared/settings-kit/local-toggle-row";
import { SettingsRow } from "../../../shared/settings-kit/settings-row";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import {
  SettingsSegmented,
  type SettingsSegmentedOption,
} from "../../../shared/settings-kit/settings-segmented";
import { SettingsSelect } from "../../../shared/settings-kit/settings-select";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";
import { injectConfigProps, type ConfigPageProps } from "./config-props";
import { serverUiPrefProvenanceHint } from "./scope-hint";
import { TextPreferenceRow } from "./text-preference-row";

registerEnglishCatalog(registerChatComposerEnglish);
registerEnglishCatalog(registerSettingsEnglish);

type SendShortcut = ConfigPageProps["chatSendShortcut"];
type CatalogTarget = ConfigPageProps["catalogOpenTarget"];
type FollowUp = "server" | NonNullable<ConfigPageProps["chatFollowUpMode"]>;
type GitHubTarget = "reader" | "github";

/** How the chat behaves for this person: sending, follow-ups, width, links. */
@Component({
  selector: "app-chat-preferences",
  imports: [
    LocalToggleRow,
    SettingsRow,
    SettingsSection,
    SettingsSegmented,
    SettingsSelect,
    SettingsToggleRow,
    TextPreferenceRow,
    TranslatePipe,
  ],
  template: `
    <app-settings-section [id]="id" [heading]="'configView.chatPrefs.title' | t">
      <app-settings-row
        setting="local.chatSendShortcut"
        stacked="narrow"
        [label]="'chat.sendShortcut' | t"
      >
        <span data-row-description
          >{{ "chat.sendShortcutHint" | t }}<br />{{ shortcutScope() }}</span
        >
        <app-settings-segmented
          [options]="shortcuts()"
          [value]="props().chatSendShortcut"
          (valueChange)="setShortcut($event)"
        />
      </app-settings-row>
      <app-settings-row setting="local.chatFollowUpMode" [label]="'chat.followUpMode' | t">
        <span data-row-description class="settings-follow-up-status"
          >{{ followUpScope() }}<br />
          @if (props().chatFollowUpMode) {
            {{ "chat.followUpModeOverriding" | t: { mode: serverMode() } }}
          }
          @if (props().chatFollowUpModeOverridden) {
            <button
              type="button"
              class="settings-row__desc-action"
              (click)="props().resetChatFollowUpMode()"
            >
              {{ "chat.followUpModeReset" | t }}
            </button>
          }
        </span>
        <app-settings-select
          data-settings-follow-up-mode
          [options]="followUps()"
          [value]="props().chatFollowUpMode ?? 'server'"
          (valueChange)="setFollowUp($event)"
        />
      </app-settings-row>
      <app-text-preference-row
        data-settings-chat-message-width
        setting="local.chatMessageMaxWidth"
        placeholder="48rem"
        [label]="'configView.chatPrefs.messageWidth' | t"
        [description]="'configView.chatPrefs.messageWidthHint' | t"
        [resetLabel]="'common.reset' | t"
        [invalidMessage]="'configView.chatPrefs.messageWidthInvalid' | t"
        [normalize]="normalizeWidth"
        [value]="props().chatMessageMaxWidth"
        (valueChange)="props().onAppearanceChange({ chatMessageMaxWidth: $event })"
      />
      <app-local-toggle-row
        preference="chatShowTaskProgress"
        [label]="'configView.chatPrefs.showTaskProgress' | t"
        [description]="'configView.chatPrefs.showTaskProgressHint' | t"
      />
      <app-local-toggle-row
        preference="chatCollapseTaskProgress"
        [label]="'configView.chatPrefs.collapseTaskProgress' | t"
        [description]="'configView.chatPrefs.collapseTaskProgressHint' | t"
        [disabled]="!props().chatShowTaskProgress"
      />
      <app-settings-row
        setting="local.catalogOpenTarget"
        stacked="narrow"
        [label]="'chat.catalogOpenTarget' | t"
      >
        <app-settings-segmented
          [options]="catalogTargets()"
          [value]="props().catalogOpenTarget"
          (valueChange)="setCatalogTarget($event)"
        />
      </app-settings-row>
      <app-settings-row
        setting="local.openGitHubLinksExternally"
        stacked="narrow"
        [label]="'configView.chatPrefs.githubLinks' | t"
      >
        <app-settings-segmented
          [options]="githubTargets()"
          [value]="props().openGitHubLinksExternally ? 'github' : 'reader'"
          (reselect)="setGitHubTarget($event)"
          (valueChange)="setGitHubTarget($event)"
        />
      </app-settings-row>
      <app-settings-toggle-row
        setting="local.openLinksExternally"
        [label]="'configView.chatPrefs.openLinksExternally' | t"
        [description]="'configView.chatPrefs.openLinksExternallyHint' | t"
        [checked]="props().openLinksExternally"
        (checkedChange)="props().onAppearanceChange({ openLinksExternally: $event })"
      />
    </app-settings-section>
  `,
  host: { "[style.display]": "'contents'" },
  styles: `
    /* The second line comes and goes with the choice. */
    .settings-follow-up-status {
      display: block;
      min-height: calc(2 * 1.45em);
    }

    .settings-row__desc-action {
      padding: 0;
      border: 0;
      background: none;
      color: var(--link);
      font: inherit;
      text-decoration: underline;
      text-underline-offset: 2px;
      cursor: var(--cursor-action);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatPreferences {
  protected readonly props = injectConfigProps();
  protected readonly id = APPEARANCE_SETTINGS_TARGET_IDS.chat;
  protected readonly normalizeWidth = normalizeChatMessageMaxWidth;

  protected readonly shortcutScope = computed(() =>
    serverUiPrefProvenanceHint(this.props().chatSendShortcutProvenance),
  );
  protected readonly followUpScope = computed(() =>
    serverUiPrefProvenanceHint(this.props().chatFollowUpModeProvenance),
  );
  protected readonly serverMode = computed(
    () => this.props().serverQueueMode ?? t("chat.followUpModeLoading"),
  );
  protected readonly shortcuts = computed((): SettingsSegmentedOption<SendShortcut>[] => [
    { value: "enter", label: t("chat.sendShortcutEnter"), testId: "send-shortcut-enter" },
    {
      value: "modifier-enter",
      label: t("chat.sendShortcutModifierEnter"),
      testId: "send-shortcut-modifier-enter",
    },
  ]);
  protected readonly followUps = computed((): { value: FollowUp; label: string }[] => [
    { value: "server", label: t("chat.followUpModeServer", { mode: this.serverMode() }) },
    { value: "steer", label: t("chat.followUpModeSteer") },
    { value: "queue", label: t("chat.followUpModeQueue") },
  ]);
  protected readonly catalogTargets = computed((): SettingsSegmentedOption<CatalogTarget>[] => [
    { value: "viewer", label: t("chat.catalogOpenTargetViewer") },
    { value: "terminal", label: t("chat.catalogOpenTargetTerminal") },
  ]);
  protected readonly githubTargets = computed((): SettingsSegmentedOption<GitHubTarget>[] => [
    { value: "reader", label: t("configView.chatPrefs.githubReader") },
    { value: "github", label: t("configView.chatPrefs.githubWebsite") },
  ]);

  protected setShortcut(value: SendShortcut): void {
    this.props().onAppearanceChange({ chatSendShortcut: normalizeChatSendShortcut(value) });
  }

  protected setFollowUp(value: FollowUp): void {
    this.props().onAppearanceChange({
      chatFollowUpMode: value === "server" ? undefined : normalizeChatFollowUpMode(value),
    });
  }

  protected setCatalogTarget(value: CatalogTarget): void {
    this.props().onAppearanceChange({ catalogOpenTarget: normalizeCatalogOpenTarget(value) });
  }

  /** Choosing the same value again stores it, so that it no longer follows the setting for all links. */
  protected setGitHubTarget(value: GitHubTarget): void {
    this.props().onAppearanceChange({ openGitHubLinksExternally: value === "github" });
  }
}
