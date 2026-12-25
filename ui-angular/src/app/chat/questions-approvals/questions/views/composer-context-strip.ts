import { ChangeDetectionStrategy, Component, ViewEncapsulation } from "@angular/core";

/**
 * Brings the look of `composer-context-strip`, the rows at the top of the composer that say what
 * the text belongs to: a goal, a reply or somebody who is invited.
 */
@Component({
  selector: "app-composer-context-strip-styles",
  template: "",
  styleUrl: "./styles/composer-context-strip.css",
  encapsulation: ViewEncapsulation.None,
  host: { style: "display: none" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ComposerContextStripStyles {}
