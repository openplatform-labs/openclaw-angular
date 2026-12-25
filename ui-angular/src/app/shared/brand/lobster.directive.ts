import {
  booleanAttribute,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
} from "@angular/core";
import type { LobsterPetLook } from "@ui/components/lobster-pet-contract.ts";
import { LobsterFigure } from "./lobster-figure";
import { useLobsterStyles } from "./lobster-styles";

/**
 * Draws a lobster into an `<svg>`. The element around it gives the colours and the proportions:
 *
 *     <span
 *       class="lobster-pet"
 *       [class]="'lobster-pet--palette-' + look.palette.id"
 *       [style]="lobsterLookStyle(look)"
 *     >
 *       <svg [appLobster]="look" standalone></svg>
 *     </span>
 *
 * A change of a pose keeps the shapes that stay, so their animations go on.
 */
@Directive({
  selector: "svg[appLobster]",
  host: {
    class: "lobster-pet__svg",
    viewBox: "0 0 120 105",
    preserveAspectRatio: "xMidYMax meet",
    "aria-hidden": "true",
  },
})
export class LobsterDirective {
  readonly appLobster = input.required<LobsterPetLook>();
  readonly grumpy = input(false, { transform: booleanAttribute });
  /** An empty shell: no accessory, eyes closed. */
  readonly shell = input(false, { transform: booleanAttribute });
  readonly sleeping = input(false, { transform: booleanAttribute });
  /** For a lobster on its own, where nothing makes it blink. */
  readonly standalone = input(false, { transform: booleanAttribute });
  readonly bindle = input(false, { transform: booleanAttribute });
  readonly sailorCap = input(false, { transform: booleanAttribute });
  readonly reading = input(false, { transform: booleanAttribute });

  constructor() {
    useLobsterStyles();
    const svg = inject<ElementRef<SVGSVGElement>>(ElementRef).nativeElement;
    const figure = new LobsterFigure(svg);
    effect(() => {
      const look = this.appLobster();
      const options = {
        grumpy: this.grumpy(),
        shell: this.shell(),
        sleeping: this.sleeping(),
        standalone: this.standalone(),
        bindle: this.bindle(),
        sailorCap: this.sailorCap(),
        reading: this.reading(),
      };
      untracked(() => figure.update(look, options));
    });
  }
}
