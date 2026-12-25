import { ChangeDetectionStrategy, Component, ElementRef, inject, input } from "@angular/core";

const INPUTS = ["sessionKey", "agentId", "workContext", "workContextAttachment"] as const;

/**
 * Test support only: takes the place of HomeSession for the tests of the panel around it. It has
 * its inputs on the element, where the tests of ui/src look for them.
 */
@Component({
  selector: "openclaw-home-session",
  template: "",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeSession {
  readonly sessionKey = input.required<string>();
  readonly agentId = input.required<string>();
  readonly homeDock = input<boolean>();
  readonly workContext = input<unknown>();
  readonly workContextAttachment = input<unknown>();
  readonly onClose = input<unknown>();

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    for (const name of INPUTS) {
      Object.defineProperty(host, name, { get: () => this[name]() });
    }
  }
}
