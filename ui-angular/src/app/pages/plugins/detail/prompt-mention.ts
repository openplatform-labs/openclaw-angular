import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  ViewEncapsulation,
} from "@angular/core";
import { flag } from "../../../shared/carbon/carbon-element";
import { PluginArtTile, type RegisterPluginIcon } from "./art-tile";

/** Picture and name of a plugin inside a text. A `reference` keeps the width of its "@". */
@Component({
  selector: "app-plugin-prompt-mention",
  imports: [PluginArtTile],
  template: `<span class="plugin-prompt-mention__mark">
      @if (reference()) {
        <span class="plugin-prompt-mention__at">&#64;</span>
      }
      <app-plugin-art-tile
        name=""
        tileClass="plugin-prompt-mention__icon"
        [slug]="pluginId()"
        [iconUrl]="iconUrl()"
        [registerIcon]="registerIcon()"
        (iconError)="iconError.emit()" /></span
    ><span>{{ name() }}</span>`,
  styleUrl: "./styles/prompt-mention.css",
  encapsulation: ViewEncapsulation.None,
  host: {
    class: "plugin-prompt-mention",
    "[class.plugin-prompt-mention--reference]": "reference()",
  },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginPromptMention {
  readonly pluginId = input.required<string>();
  readonly name = input.required<string>();
  readonly iconUrl = input<string | null>();
  readonly registerIcon = input<RegisterPluginIcon>();
  readonly reference = input(false, { transform: flag });
  readonly iconError = output();
}
