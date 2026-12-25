import {
  ChangeDetectionStrategy,
  Component,
  computed,
  type ElementRef,
  input,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import type { HumanMention } from "@ui/lib/chat/chat-types.ts";
import { detectTextDirection } from "@ui/lib/text-direction.ts";
import { PluginPromptMention } from "../../../../pages/plugins/detail/prompt-mention";
import { flag } from "../../../../shared/carbon/carbon-element";
import { createPluginPrompt, createPluginPromptOverlay } from "../plugin-prompt";

/**
 * Shows the name of a plugin over its id in a draft such as "@github open the last issue". It goes
 * into the slot behind the text field, whose text it covers:
 *
 *     <openclaw-composer-editor [editor]="editor">
 *       <app-composer-plugin-prompt composerPrompt [text]="..." [mentions]="..." [input]="..." />
 *     </openclaw-composer-editor>
 *
 * Port of ui/src/pages/chat/components/chat-composer-plugin-prompt{,-slot}.tsx.
 */
@Component({
  selector: "app-composer-plugin-prompt",
  imports: [PluginPromptMention],
  template: `
    @if (state.prompt(); as prompt) {
      <span
        #reference
        class="plugin-draft-reference"
        [attr.data-reference]="prompt.reference"
      ></span
      ><span #label class="plugin-draft-label"
        ><app-plugin-prompt-mention
          reference
          [pluginId]="prompt.id"
          [name]="prompt.name"
          [iconUrl]="prompt.iconUrl"
          (iconError)="state.iconFailed()" /></span
      ><span [textContent]="prompt.rest"></span>
    }
  `,
  styleUrl: "./styles/composer-plugin-prompt.css",
  // The styles also hide the text of the field beside it.
  encapsulation: ViewEncapsulation.None,
  host: {
    "aria-hidden": "true",
    "[class.agent-chat__composer-prediction]": "shown()",
    "[class.agent-chat__plugin-draft-overlay]": "shown()",
    "[style.display]": "shown() ? null : 'none'",
    "[attr.dir]": "direction()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerPluginPrompt {
  /** The text as the field shows it. */
  readonly text = input.required<string>();
  readonly mentions = input<readonly HumanMention[]>([]);
  /** While a dictation or a prediction shows other text there. */
  readonly disabled = input(false, { transform: flag });
  readonly input = input.required<HTMLTextAreaElement | null | undefined>();

  protected readonly state = createPluginPrompt({
    text: this.text,
    mentions: this.mentions,
    disabled: this.disabled,
  });
  protected readonly shown = computed(() => this.state.prompt() !== null);
  protected readonly direction = computed(() =>
    this.shown() ? detectTextDirection(this.text()) : null,
  );
  private readonly label = viewChild<ElementRef<HTMLElement>>("label");
  private readonly reference = viewChild<ElementRef<HTMLElement>>("reference");

  constructor() {
    createPluginPromptOverlay({
      prompt: this.state.prompt,
      elements: computed(() => {
        const input = this.input();
        const label = this.label()?.nativeElement;
        const reference = this.reference()?.nativeElement;
        return input && label && reference ? { input, label, reference } : undefined;
      }),
    });
  }
}
