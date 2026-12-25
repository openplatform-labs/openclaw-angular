import { signal, type Signal } from "@angular/core";
import { formatUiError } from "@ui/lib/format-error.ts";

/** One attempt of the person to do something, and why it failed. */
export type DesktopOutcome = {
  readonly result: Promise<void>;
  readonly failure: Signal<string | null>;
};

export function createOutcome(result: Promise<void>): DesktopOutcome {
  const failure = signal<string | null>(null);
  result.catch((error: unknown) => failure.set(formatUiError(error)));
  return { result, failure: failure.asReadonly() };
}
