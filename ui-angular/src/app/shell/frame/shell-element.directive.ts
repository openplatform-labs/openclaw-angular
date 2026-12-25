import { DestroyRef, Directive, ElementRef, inject, input, type OnInit } from "@angular/core";
import { ShellFrame } from "./shell-frame";
import type { ShellLayoutElements } from "./shell-elements";

/**
 * Tells the frame which element of the template is which part of the shell: `shellElement` (class
 * `shell`), `navDrawerElement`, `navBackdropElement`, `contentElement` and `toastElement`.
 */
@Directive({ selector: "[shellPart]" })
export class ShellPartElement implements OnInit {
  readonly shellPart = input.required<keyof ShellLayoutElements>();
  readonly #element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly #frame = inject(ShellFrame);
  readonly #destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.#destroyRef.onDestroy(this.#frame.mountElement(this.shellPart(), this.#element));
  }
}
