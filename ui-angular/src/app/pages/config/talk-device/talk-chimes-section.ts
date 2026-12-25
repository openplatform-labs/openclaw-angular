import { ChangeDetectionStrategy, Component, inject, input } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { SettingsService } from "../../../core/settings/settings.service";
import { SettingsSection } from "../../../shared/settings-kit/settings-section";
import { SettingsToggleRow } from "../../../shared/settings-kit/settings-toggle-row";

registerEnglishCatalog(registerSettingsEnglish);

/** The sounds of a talk in this browser: start, end and reply. */
@Component({
  selector: "app-talk-chimes-section",
  imports: [SettingsSection, SettingsToggleRow, TranslatePipe],
  template: `
    @let chimes = settings.settings();
    <app-settings-section [heading]="'talkPage.chimesSection.title' | t">
      <app-settings-toggle-row
        setting="local.talkChimeStart"
        [label]="'talkPage.chimeStart' | t"
        [checked]="chimes.talkChimeStart === true"
        (checkedChange)="settings.patch({ talkChimeStart: $event })"
      />
      <app-settings-toggle-row
        setting="local.talkChimeEnd"
        [label]="'talkPage.chimeEnd' | t"
        [checked]="chimes.talkChimeEnd === true"
        (checkedChange)="settings.patch({ talkChimeEnd: $event })"
      />
      <app-settings-toggle-row
        setting="local.talkChimeReply"
        [label]="'talkPage.chimeReply' | t"
        [description]="splitMode() ? undefined : ('talkPage.chimeReplyLive' | t)"
        [checked]="splitMode() && chimes.talkChimeReply === true"
        [disabled]="!splitMode()"
        (checkedChange)="settings.patch({ talkChimeReply: $event })"
      />
    </app-settings-section>
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TalkChimesSection {
  /** True in the mode "stt-tts". The sound for a reply exists only there. */
  readonly splitMode = input.required<boolean>();

  protected readonly settings = inject(SettingsService);
}
