import { Directive, effect, ElementRef, inject, input } from "@angular/core";
import { drawArt, type Art } from "./art";

/**
 * Fills an element with one of the drawings in ./artwork:
 *
 *     <span class="identity-avatar__hat" [appArt]="AVATAR_HATS.crown"></span>
 *
 * The shapes come from code, never from data that a user or the gateway supplies.
 */
@Directive({ selector: "[appArt]" })
export class ArtDirective {
  readonly appArt = input.required<Art>();

  constructor() {
    const host = inject<ElementRef<Element>>(ElementRef).nativeElement;
    effect(() => host.replaceChildren(...drawArt(this.appArt())));
  }
}
