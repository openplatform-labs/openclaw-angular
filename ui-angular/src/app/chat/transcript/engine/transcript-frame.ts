import type { Signal } from "@angular/core";
import type { ApplicationContext } from "@ui/app/context.ts";
import type { TranscriptMessageElements } from "./message-elements";
import type { TranscriptHeaderView, TranscriptRowView } from "./transcript-props";

/** The place and state of one row. The engine finds rows by these values: apply all of them. */
export type TranscriptRowLayout = {
  readonly index: number;
  /** The height the engine expects. Not for a streaming row, which grows on its own. */
  readonly size: number;
  /** On screen or next to it. A row that is not active is out of the flow, inert and hidden. */
  readonly active: boolean;
  /** Not active yet, but rendered ahead so that scrolling to it shows no empty space. */
  readonly preparing: boolean;
  readonly streaming: boolean;
  readonly compactActivity: boolean;
  /** Height of the empty space before the row that stands for rows that are not rendered. */
  readonly gap: number;
  readonly style: TranscriptRowStyle;
};

export type TranscriptRowStyle = {
  readonly minHeight: string;
  readonly height: string | null;
  readonly position: string | null;
  readonly top: string | null;
  readonly bottom: string | null;
  readonly marginTop: string | null;
  readonly opacity: string | null;
  readonly clip: string | null;
  readonly contentVisibility: string | null;
};

/** One rendered row. The object stays the same for as long as the row does: track it by `key`. */
export type TranscriptRowModel = {
  readonly key: string;
  readonly layout: Signal<TranscriptRowLayout>;
  /** Changes only when something the row shows has changed. */
  readonly view: Signal<TranscriptRowView | undefined>;
  /** Off for a row that is only kept. Its content must not poll, play or load meanwhile. */
  readonly presented: Signal<boolean>;
  /** Call it with the element when the row is mounted, and without one when it is removed. */
  readonly elementRef: (element?: Element) => void;
};

/** What the transcript shows now. A view renders it inside the element the engine made. */
export type TranscriptFrame = {
  readonly headerHeight: Signal<number>;
  readonly header: Signal<TranscriptHeaderView | undefined>;
  /** Distance from the header to the first row in the flow. */
  readonly blockTop: Signal<number>;
  readonly rows: Signal<readonly TranscriptRowModel[]>;
  readonly presented: Signal<boolean>;
  readonly applicationContext: Signal<ApplicationContext | undefined>;
  readonly messageElements: TranscriptMessageElements;
  /** The element around all rows, which the engine measures. */
  columnRef(element?: HTMLDivElement): void;
  /** Runs before the transcript leaves the page: stop media that would play on. */
  onDisconnect(release: () => void): () => void;
  /** Runs once, before the element of the row with this key leaves the page. */
  onRemove(key: string, release: () => void): () => void;
};
