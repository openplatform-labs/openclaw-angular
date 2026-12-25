import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { SettingsDisclosure } from "../../../shared/settings-kit/settings-disclosure";
import { SettingsPage } from "../../../shared/settings-kit/settings-page";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsEmpty } from "../../../shared/settings-kit/settings-status";
import { ConfigEditorView } from "../editor/config-editor-view";
import { ConfigPageService } from "../shell/config-page.service";
import { TalkChimesSection, TalkDeviceSection } from "../talk-device";
import { TalkAgentSettings } from "./talk-agent-settings";
import { TalkLiveVoice } from "./talk-live-voice";
import { TalkModeSection } from "./talk-mode-section";
import { createTalkSettings, TALK_SETTINGS } from "./talk-settings";
import { TalkSplitVoice } from "./talk-split-voice";
import { TalkTranscription } from "./talk-transcription";

/** Spoken conversations: how they work, who answers, and with which voice. */
@Component({
  selector: "openclaw-talk-settings",
  imports: [
    ConfigEditorView,
    SettingsDisclosure,
    SettingsEmpty,
    SettingsPage,
    SettingsSection,
    TalkAgentSettings,
    TalkChimesSection,
    TalkDeviceSection,
    TalkLiveVoice,
    TalkModeSection,
    TalkSplitVoice,
    TalkTranscription,
    TranslatePipe,
  ],
  templateUrl: "./talk.section.html",
  styleUrl: "./talk.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'block'" },
  providers: [
    {
      provide: TALK_SETTINGS,
      useFactory: () =>
        createTalkSettings(inject(APPLICATION_CONTEXT), inject(ConfigPageService).state),
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkSection {
  protected readonly page = inject(ConfigPageService);
  protected readonly talk = inject(TALK_SETTINGS);
  protected readonly split = computed(() => this.talk.selection().mode === "stt-tts");
  protected readonly speechToText = computed(
    () => this.split() || this.talk.selection().mode === "transcription",
  );

  /** Brings what a line at the end of the page opened into view. */
  protected revealOpened(event: Event): void {
    const summary = event.target instanceof Element ? event.target.closest("summary") : null;
    const disclosure = summary?.parentElement;
    if (!(disclosure instanceof HTMLDetailsElement) || disclosure.open) return;
    requestAnimationFrame(() => {
      if (!disclosure.open || !disclosure.isConnected) return;
      summary?.nextElementSibling?.scrollIntoView({
        block: "nearest",
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth",
      });
    });
  }
}
