import { booleanAttribute, ChangeDetectionStrategy, Component, input, output } from "@angular/core";
import { registerSettingsEnglish } from "@ui/i18n/locales/en-settings.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { EmojiPicker } from "../select/emoji-picker";

registerEnglishCatalog(registerSettingsEnglish);

const FAVORITES = [..."🦞🚀✨🐬🦊🤖🌻🧠🎨📚🌍⚡🔥🌈🦉🐙🌙🎯💡🧪🎵💜🌟🐱"];

/** The button that puts an emoji into the name of an agent or makes it the agent's avatar. */
@Component({
  selector: "openclaw-agent-emoji-picker",
  imports: [EmojiPicker, TranslatePipe],
  template: `
    <openclaw-emoji-picker
      [value]="value()"
      [disabled]="disabled()"
      [favorites]="favorites"
      [label]="'agents.identity.chooseEmoji' | t"
      [searchLabel]="'agents.identity.searchEmoji' | t"
      [gridLabel]="'agents.identity.emoji' | t"
      [emptyLabel]="'agents.identity.noEmojiMatches' | t"
      (picked)="picked.emit($event)"
    />
  `,
  styles: `
    :host {
      display: block;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AgentEmojiPicker {
  readonly value = input<string | null>();
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly picked = output<string>();

  protected readonly favorites = FAVORITES;
}
