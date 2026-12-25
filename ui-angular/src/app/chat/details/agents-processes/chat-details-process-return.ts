import {
  Directive,
  effect,
  ElementRef,
  inject,
  InjectionToken,
  input,
  type Signal,
} from "@angular/core";

export type ProcessDetailsReturn = {
  readonly instanceId: string;
  /** Moves the focus unless it went somewhere else in the meantime. */
  readonly focus: (target: HTMLButtonElement) => void;
};

/** Set while the focus comes back from the page of a process to its row in the details. */
export const PROCESS_DETAILS_RETURN = new InjectionToken<Signal<ProcessDetailsReturn | undefined>>(
  "ProcessDetailsReturn",
);

/** On the button of a process. Source: RestoreProcessDetailsFocus. */
@Directive({ selector: "button[appRestoreProcessFocus]" })
export class RestoreProcessDetailsFocus {
  readonly instanceId = input.required<string>({ alias: "appRestoreProcessFocus" });
  readonly presented = input.required<boolean>({ alias: "restoreFocusPresented" });

  constructor() {
    const button = inject<ElementRef<HTMLButtonElement>>(ElementRef).nativeElement;
    const pending = inject(PROCESS_DETAILS_RETURN, { optional: true });
    if (pending) {
      effect(() => {
        const request = pending();
        if (this.presented() && request?.instanceId === this.instanceId()) {
          // The button may still be disabled in this render.
          queueMicrotask(() => {
            if (button.isConnected) {
              request.focus(button);
            }
          });
        }
      });
    }
  }
}
