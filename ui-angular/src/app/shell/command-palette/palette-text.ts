import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { PaletteTextPart } from "./palette-highlight";

/** Draws the parts of `highlightMatch()` and `highlightSnippet()`. */
@Component({
  selector: "app-palette-text",
  template: `
    @for (part of parts(); track $index) {
      @switch (part.tag) {
        @case ("strong") {
          <strong><app-palette-text [parts]="part.parts" /></strong>
        }
        @case ("em") {
          <em><app-palette-text [parts]="part.parts" /></em>
        }
        @case ("s") {
          <s><app-palette-text [parts]="part.parts" /></s>
        }
        @case ("code") {
          <code><app-palette-text [parts]="part.parts" /></code>
        }
        @default {
          @if (part.match) {
            <mark>{{ part.text }}</mark>
          } @else {
            <ng-container>{{ part.text }}</ng-container>
          }
        }
      }
    }
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PaletteText {
  readonly parts = input.required<readonly PaletteTextPart[]>();
}
