import { InjectionToken, type InputSignal, type Signal, type Type } from "@angular/core";
import type { MessageElementRef } from "./message-elements";
import type { TranscriptHeaderView, TranscriptRowView } from "./transcript-props";

/** What a row gives to the components inside it. */
export abstract class TranscriptRowContext {
  abstract readonly key: Signal<string>;
  /** Off for a row that is only kept. Its content must not poll, play or load meanwhile. */
  abstract readonly presented: Signal<boolean>;
  /** Registers the element of a message, which search, jumps and the position rail need. */
  abstract messageElementRef(messageKey: string): MessageElementRef;
  /** Runs before the transcript leaves the page. */
  abstract onDisconnect(release: () => void): () => void;
}

/** For content of a row that has to act while it is still on the page. */
export abstract class TranscriptRowRemoval {
  /**
   * Runs once, before the element of this row leaves the page. Angular destroys a component only
   * after its elements are gone, which is too late for a frame that has to go on in another row.
   */
  abstract onRemove(release: () => void): () => void;
}

/** Renders the content of one row. It can inject `TranscriptRowContext`. */
export type TranscriptRowContent = { readonly view: InputSignal<TranscriptRowView> };
/** Renders the row above the first message. */
export type TranscriptHeaderContent = { readonly view: InputSignal<TranscriptHeaderView> };

const missing = (what: string) => () => {
  throw new Error(`The transcript has no ${what}. Provide one with provideTranscriptViews().`);
};

export const TRANSCRIPT_ROW_CONTENT = new InjectionToken<Type<TranscriptRowContent>>(
  "transcript row content",
  { providedIn: "root", factory: missing("row view") },
);
export const TRANSCRIPT_HEADER_CONTENT = new InjectionToken<Type<TranscriptHeaderContent>>(
  "transcript header content",
  { providedIn: "root", factory: missing("header view") },
);

/** The two components that the pane or the chat route supplies to the transcript. */
export function provideTranscriptViews(views: {
  row: Type<TranscriptRowContent>;
  header: Type<TranscriptHeaderContent>;
}) {
  return [
    { provide: TRANSCRIPT_ROW_CONTENT, useValue: views.row },
    { provide: TRANSCRIPT_HEADER_CONTENT, useValue: views.header },
  ];
}
