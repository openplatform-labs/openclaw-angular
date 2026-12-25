import type { ElementRef } from "@angular/core";

type CarbonField = HTMLElement & {
  readonly hasUpdated: boolean;
  readonly updateComplete: Promise<unknown>;
};

/** A new Carbon element has nothing to focus until it has drawn itself. */
export function focusCarbon(reference: ElementRef<CarbonField> | undefined): void {
  const element = reference?.nativeElement;
  if (!element) return;
  if (element.hasUpdated) element.focus();
  else void element.updateComplete.then(() => element.isConnected && element.focus());
}
