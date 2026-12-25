import { inject, signal, type Signal } from "@angular/core";
import { TranscriptRowContext } from "../../transcript/engine/transcript-row-context";

const always = signal(true).asReadonly();

/** Off in a transcript row that is only kept. True outside the transcript. */
export function injectPresented(): Signal<boolean> {
  return inject(TranscriptRowContext, { optional: true })?.presented ?? always;
}
